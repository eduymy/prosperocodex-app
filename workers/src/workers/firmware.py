"""PS5 firmware versions: parse, format and range checks (SPEC001 / RF2).

A version is a Decimal with two decimals (13.60). A range is (min, max) where
None as max means "and later" and (None, None) means "not firmware specific".
"""

import re
from decimal import Decimal

_PATTERN = re.compile(r"^[vV]?(\d{1,2})(?:\.(\d{1,2}))?$")
_CENT = Decimal("0.01")


class InvalidFirmwareError(ValueError):
    """Raised when a string is not a valid firmware version."""


def parse(value: str) -> Decimal:
    """Parse '13.60', '13.6', 'v13.60' or '14' into Decimal('13.60') / Decimal('14.00')."""
    match = _PATTERN.match(value.strip()) if isinstance(value, str) else None
    if not match:
        raise InvalidFirmwareError(f"invalid firmware version: {value!r}")
    major, minor = match.group(1), match.group(2) or "0"
    return Decimal(f"{major}.{minor.ljust(2, '0')}").quantize(_CENT)


def format(version: Decimal) -> str:
    """Format a version with exactly two decimals: Decimal('13.6') -> '13.60'."""
    return str(Decimal(version).quantize(_CENT))


def in_range(fw: Decimal, fmin: Decimal | None, fmax: Decimal | None) -> bool:
    """Same semantics as SQL public.is_valid_for_firmware."""
    return (fmin is None or fw >= fmin) and (fmax is None or fw <= fmax)
