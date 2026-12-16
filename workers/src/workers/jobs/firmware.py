"""Job entry point for SPEC004 (firmware-sync)."""

import psycopg

from workers.config import Settings
from workers.firmware_matrix.config import load_matrix
from workers.firmware_matrix.sync import run_firmware_sync


def tracked_repos(conn: psycopg.Connection) -> frozenset[str]:
    """Lower-case names tracked in github_repos (edited from the admin panel, SPEC006)."""
    rows = conn.execute("select lower(full_name) from public.github_repos where tracked")
    return frozenset(r[0] for r in rows.fetchall())


def sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    run_firmware_sync(conn, load_matrix(tracked_repos=tracked_repos(conn)), stats)
