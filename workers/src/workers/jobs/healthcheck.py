"""healthcheck job (SPEC001 / RF8): verifies DB connectivity and pgvector."""

import psycopg


class HealthcheckError(RuntimeError):
    pass


def check_pgvector(conn: psycopg.Connection) -> None:
    row = conn.execute("select 1 from pg_extension where extname = 'vector'").fetchone()
    if row is None:
        raise HealthcheckError("pgvector extension is not installed")


CHECKS = [check_pgvector]


def run(conn: psycopg.Connection, stats: dict, settings: object = None) -> None:
    for check in CHECKS:
        check(conn)
        stats["items_seen"] += 1
