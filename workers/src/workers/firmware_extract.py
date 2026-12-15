"""Heuristic firmware range extraction from free text (SPEC002 / RF9).

Only well-delimited versions with two decimals count (13.60, 4.03): tool versions such as
v2.15 or 1.2.3 are ignored. Every signal needs a firmware cue
(fw, firmware, PS5, console) nearby, and an explicit range (4.03-13.60) wins over the rest.
If signals contradict each other or there is none, returns None (NULL/NULL range).
"""

import re
from dataclasses import dataclass
from decimal import Decimal

from workers.firmware import InvalidFirmwareError, parse

PLAUSIBLE_MIN = Decimal("1.00")
PLAUSIBLE_MAX = Decimal("30.00")

_V = r"(?<![\w.])(\d{1,2}\.\d{2})(?![\d.]*\d)"
_FW = r"(?:fw|firmwares?|ofw|sys(?:tem)?\s*software)"

_RANGE = re.compile(rf"{_V}\s*(?:-|–|—|~|to|through|thru)\s*(?:{_FW}\s*)?v?{_V}", re.I)
_UPPER = [
    re.compile(rf"(?:up\s*to|upto|until|<=|≤|max(?:imum)?)\s*(?:{_FW}\s*)?v?{_V}", re.I),
    re.compile(rf"{_V}\s*(?:and|or|&)\s*(?:below|lower|earlier|under|older)", re.I),
]
_LOWER = [
    re.compile(rf"{_V}\s*\+", re.I),
    re.compile(rf"{_V}\s*(?:and|or|&)\s*(?:above|higher|later|newer|up)\b", re.I),
    re.compile(rf"(?:>=|≥|min(?:imum)?)\s*(?:{_FW}\s*)?v?{_V}", re.I),
]
# Every signal needs a firmware cue in or right before the match: release notes are full of
# tool versions with two decimals ("PS5SX2 2.10", "until 2.50", "(2.01 to 2.03)").
_CUE = re.compile(rf"(?:{_FW}|\bps5\b|\bconsoles?\b)", re.I)
_CUE_WINDOW = 40
_SINGLE = re.compile(rf"{_FW}\s*[:=]?\s*v?{_V}", re.I)


@dataclass(frozen=True)
class FirmwareRange:
    min: Decimal | None
    max: Decimal | None


def _version(raw: str) -> Decimal | None:
    try:
        value = parse(raw)
    except InvalidFirmwareError:
        return None
    return value if PLAUSIBLE_MIN <= value <= PLAUSIBLE_MAX else None


def _consume(pattern: re.Pattern, text: str) -> tuple[list[re.Match], str]:
    """Find matches and blank them out so lower-priority patterns do not reuse them."""
    matches = list(pattern.finditer(text))
    for m in matches:
        text = text[: m.start()] + " " * (m.end() - m.start()) + text[m.end() :]
    return matches, text


def _has_cue(text: str, m: re.Match) -> bool:
    return bool(_CUE.search(text[max(0, m.start() - _CUE_WINDOW) : m.end()]))


def extract_firmware_range(text: str | None) -> FirmwareRange | None:
    if not text:
        return None

    lows: list[Decimal] = []
    highs: list[Decimal] = []
    open_low = open_high = False

    ranges, rest = _consume(_RANGE, text)
    for m in ranges:
        if not _has_cue(text, m):
            continue
        a, b = _version(m.group(1)), _version(m.group(2))
        if a is not None and b is not None:
            if a > b:
                return None  # malformed range: do not guess
            lows.append(a)
            highs.append(b)

    # An explicit range is the strongest signal: when present, it alone decides.
    if lows:
        return FirmwareRange(min(lows), max(highs))

    for pattern in _UPPER:
        matches, rest = _consume(pattern, rest)
        for m in matches:
            if not _has_cue(text, m):
                continue
            if (v := _version(m.group(1))) is not None:
                highs.append(v)
                open_low = True

    for pattern in _LOWER:
        matches, rest = _consume(pattern, rest)
        for m in matches:
            if not _has_cue(text, m):
                continue
            if (v := _version(m.group(1))) is not None:
                lows.append(v)
                open_high = True

    singles, rest = _consume(_SINGLE, rest)
    for m in singles:
        if (v := _version(m.group(1))) is not None:
            lows.append(v)
            highs.append(v)

    if not lows and not highs:
        return None
    if open_low and open_high:
        return None  # "up to X" and "Y+" at the same time: contradictory

    fmin = None if open_low or not lows else min(lows)
    fmax = None if open_high or not highs else max(highs)
    if fmin is not None and fmax is not None and fmin > fmax:
        return None
    return FirmwareRange(fmin, fmax)
