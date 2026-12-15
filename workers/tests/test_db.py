"""Tests against a real Postgres (local Supabase). Run with: pytest -m db (CA6, CA8)."""

from decimal import Decimal

import psycopg
import pytest
from conftest import load_cases, range_id

from workers.cli import main
from workers.jobs import healthcheck

pytestmark = pytest.mark.db
CASES = load_cases()


def _dec(value):
    return None if value is None else Decimal(value)


def _last_run(url: str, job: str):
    with psycopg.connect(url) as conn:
        return conn.execute(
            "select status, error, finished_at from public.ingestion_runs "
            "where job = %s order by started_at desc limit 1",
            (job,),
        ).fetchone()


@pytest.mark.parametrize("case", CASES["in_range"], ids=range_id)
def test_sql_is_valid_for_firmware(database_url, case):
    with psycopg.connect(database_url) as conn:
        (result,) = conn.execute(
            "select public.is_valid_for_firmware(%s::numeric, %s::numeric, %s::numeric)",
            (Decimal(case["fw"]), _dec(case["min"]), _dec(case["max"])),
        ).fetchone()
    assert result is case["expected"]


def test_healthcheck_success(database_url, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", database_url)
    assert main(["healthcheck"]) == 0
    status, error, finished_at = _last_run(database_url, "healthcheck")
    assert status == "success"
    assert error is None
    assert finished_at is not None


def test_healthcheck_failing_check_records_error(database_url, monkeypatch):
    def broken(_conn):
        raise healthcheck.HealthcheckError(f"boom {database_url}")

    monkeypatch.setenv("DATABASE_URL", database_url)
    monkeypatch.setattr(healthcheck, "CHECKS", [broken])
    assert main(["healthcheck"]) == 1
    status, error, _ = _last_run(database_url, "healthcheck")
    assert status == "error"
    assert "HealthcheckError: boom" in error
    assert database_url not in error
