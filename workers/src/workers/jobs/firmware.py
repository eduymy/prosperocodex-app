"""Job entry point for SPEC004 (firmware-sync)."""

import psycopg

from workers.config import Settings
from workers.firmware_matrix.config import load_matrix
from workers.firmware_matrix.sync import run_firmware_sync


def sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    run_firmware_sync(conn, load_matrix(), stats)
