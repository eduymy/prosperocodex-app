import json
import os
from pathlib import Path

import pytest

CASES_PATH = Path(__file__).resolve().parents[2] / "shared" / "firmware_cases.json"


def load_cases() -> dict:
    return json.loads(CASES_PATH.read_text(encoding="utf-8"))


def range_id(case: dict) -> str:
    return f"{case['fw']}[{case['min']},{case['max']}]"


@pytest.fixture
def database_url() -> str:
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[2] / ".env")
    url = os.environ.get("DATABASE_URL", "").strip()
    if not url:
        pytest.skip("DATABASE_URL not set")
    return url
