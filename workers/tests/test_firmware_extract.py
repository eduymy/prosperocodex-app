import json
from decimal import Decimal
from pathlib import Path

import pytest

from workers.firmware_extract import FirmwareRange, extract_firmware_range

CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "firmware_extraction.json").read_text(encoding="utf-8")
)["cases"]


def _expected(result):
    if result is None:
        return None
    dec = lambda v: None if v is None else Decimal(v)  # noqa: E731
    return FirmwareRange(dec(result["min"]), dec(result["max"]))


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_extraction(case):
    assert extract_firmware_range(case["text"]) == _expected(case["result"])


def test_none_text():
    assert extract_firmware_range(None) is None
