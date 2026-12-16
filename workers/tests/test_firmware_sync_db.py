"""firmware-sync against local Postgres (SPEC004 / RF3, CA2). Rolled back after each test."""

from dataclasses import replace
from datetime import date
from decimal import Decimal

import psycopg
import pytest

from workers.firmware_matrix.config import parse_matrix
from workers.firmware_matrix.sync import run_firmware_sync

pytestmark = pytest.mark.db

MATRIX = parse_matrix(
    {
        "settings": {"stale_after_days": 30},
        "latest_firmware": {
            "version": "14.42",
            "source_url": "https://example.org/latest",
            "verified_at": "2026-12-16",
        },
        "entries": [
            {
                "id": "test-exploit",
                "name": "Test Exploit",
                "kind": "exploit",
                "firmware_min": "7.00",
                "firmware_max": "13.60",
                "state": "works",
                "source_url": "https://example.org/a",
                "verified_at": "2026-12-16",
            },
            {
                "id": "test-hen",
                "name": "Test HEN",
                "kind": "hen",
                "firmware_min": "10.00",
                "state": "partial",
                "source_url": "https://example.org/b",
                "verified_at": "2026-12-01",
                "notes": "Beta",
            },
        ],
    },
    frozenset(),
    date(2026, 12, 16),
)


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:  # autocommit off: everything is rolled back
        c.execute("delete from public.firmware_compat")
        c.execute("delete from public.firmware_info")
        yield c
        c.rollback()


def snapshot(conn):
    compat = conn.execute(
        "select id, name, kind, firmware_min, firmware_max, state, notes, updated_at "
        "from public.firmware_compat order by id"
    ).fetchall()
    info = conn.execute(
        "select latest_firmware, latest_source_url, stale_after_days, updated_at "
        "from public.firmware_info"
    ).fetchall()
    return compat, info


def sync(conn, matrix):
    stats = {"items_seen": 0, "items_upserted": 0}
    run_firmware_sync(conn, matrix, stats)
    return stats


def test_first_sync_loads_matrix(conn):
    stats = sync(conn, MATRIX)
    compat, info = snapshot(conn)
    assert [(r[0], r[3], r[4], r[5]) for r in compat] == [
        ("test-exploit", Decimal("7.00"), Decimal("13.60"), "works"),
        ("test-hen", Decimal("10.00"), None, "partial"),
    ]
    assert info[0][:3] == (Decimal("14.42"), "https://example.org/latest", 30)
    assert stats == {"items_seen": 2, "items_upserted": 3}


def test_second_sync_is_a_no_op(conn):
    sync(conn, MATRIX)
    before = snapshot(conn)
    stats = sync(conn, MATRIX)
    assert snapshot(conn) == before  # updated_at untouched too
    assert stats["items_upserted"] == 0


def test_changes_and_removals_are_mirrored(conn):
    sync(conn, MATRIX)
    exploit = replace(MATRIX.entries[0], state="patched")
    stats = sync(conn, replace(MATRIX, entries=(exploit,), stale_after_days=14))
    compat, info = snapshot(conn)
    assert [(r[0], r[5]) for r in compat] == [("test-exploit", "patched")]
    assert info[0][2] == 14
    assert stats["items_upserted"] == 2
