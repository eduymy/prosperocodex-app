"""Database access helpers shared by all jobs."""

from collections.abc import Callable
from contextlib import contextmanager
from typing import Any

import psycopg


def connect(database_url: str) -> psycopg.Connection:
    return psycopg.connect(database_url, autocommit=True, connect_timeout=10)


def start_run(conn: psycopg.Connection, job: str) -> str:
    row = conn.execute(
        "insert into public.ingestion_runs (job) values (%s) returning id", (job,)
    ).fetchone()
    return str(row[0])


def finish_run(
    conn: psycopg.Connection,
    run_id: str,
    *,
    status: str,
    items_seen: int = 0,
    items_upserted: int = 0,
    error: str | None = None,
) -> None:
    conn.execute(
        """
        update public.ingestion_runs
           set finished_at = now(), status = %s, items_seen = %s,
               items_upserted = %s, error = %s
         where id = %s
        """,
        (status, items_seen, items_upserted, error, run_id),
    )


@contextmanager
def tracked_run(conn: psycopg.Connection, job: str, redactor: Callable[[str], str]):
    """Record a job execution in ingestion_runs. The body may update the yielded stats dict."""
    run_id = start_run(conn, job)
    stats: dict[str, Any] = {"items_seen": 0, "items_upserted": 0}
    try:
        yield stats
    except Exception as exc:
        finish_run(
            conn, run_id, status="error", error=redactor(f"{type(exc).__name__}: {exc}"), **stats
        )
        raise
    finish_run(conn, run_id, status="success", **stats)
