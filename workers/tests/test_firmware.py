from decimal import Decimal

import pytest
from conftest import load_cases, range_id

from workers import firmware

CASES = load_cases()


def _dec(value: str | None) -> Decimal | None:
    return None if value is None else Decimal(value)


@pytest.mark.parametrize("case", CASES["parse"], ids=lambda c: c["input"])
def test_parse(case):
    assert firmware.format(firmware.parse(case["input"])) == case["expected"]


@pytest.mark.parametrize("value", CASES["invalid"])
def test_parse_rejects_invalid(value):
    with pytest.raises(firmware.InvalidFirmwareError):
        firmware.parse(value)


def test_parse_rejects_non_strings():
    with pytest.raises(firmware.InvalidFirmwareError):
        firmware.parse(None)  # type: ignore[arg-type]


@pytest.mark.parametrize("case", CASES["in_range"], ids=range_id)
def test_in_range(case):
    result = firmware.in_range(firmware.parse(case["fw"]), _dec(case["min"]), _dec(case["max"]))
    assert result is case["expected"]
