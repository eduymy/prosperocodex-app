"""Heuristic firmware range extraction from free text (SPEC002 / RF9).

Only well-delimited versions with two decimals count (13.60, 4.03): tool versions such as
v2.15 or 1.2.3 are ignored. Every signal needs a firmware cue
(fw, firmware, PS5, console) nearby, and an explicit range (4.03-13.60) wins over the rest.
If signals contradict each other or there is none, returns None (NULL/NULL range).
Markdown emphasis and code marks are ignored, and a list after a firmware cue ("firmware
14.42, 14.40 and 14.00") counts every version in it (SPEC023 / RF4).
A shields.io badge carries its text in the URL: it is read when the badge itself has a cue.
Versions right after another platform ("PS4 firmware 14.05") are ignored (SPEC005 / RF14).
"""

import re
from dataclasses import dataclass
from decimal import Decimal
from html import unescape
from urllib.parse import parse_qs, unquote

from workers.firmware import InvalidFirmwareError, parse
from workers.platform import DEFAULT_OTHER_PLATFORM_TERMS, DEFAULT_PS5_TERMS, term_pattern

# Bump it whenever a change here can give a different result for an already stored text:
# github-sync analyses again the documents with an older version (SPEC023 / RF4).
FIRMWARE_RULES_VERSION = 2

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
_ANY_VERSION = re.compile(_V)
# A list of versions right after the cue. An item followed by a letter or by an open bound
# ("and below", "+") is left out, and so is a "v2.15" after the first one (a tool version).
_ITEM_END = (
    r"(?![a-z])(?!\s*\+)"
    r"(?!\s*,?\s*(?:and|or|&)\s*(?:below|lower|earlier|under|older|above|higher|later|newer|up)\b)"
)
# What may follow the second and later items: the end of the line, punctuation, another version or
# one of these words. Anything else ("2.15 released", "12.50 MB", "2.10 of PS5SX2") says the
# number is something else, and a short list is better than a range that is too wide.
_ITEM_FOLLOW = (
    r"(?=[ \t\r]*(?:$|\n|[.,;:()\[\]|!?/\"'<>&]"
    r"|(?:and|or|y|o)[ \t]+\d{1,2}\.\d{2}"
    r"|(?:compatibility|compatible|supported|support|consoles?|only|on)\b))"
)
_GAP = r"[ \t]*(?:\n[ \t]*)?"  # a wrapped line, never a blank one
_SEPARATOR = rf"{_GAP}(?:,(?:{_GAP}(?:and|or|y|o)\b)?|/|\b(?:and|or|y|o)\b){_GAP}"
_LIST = re.compile(
    rf"{_FW}\s*(?:versions?\s*)?[:=]?\s*v?{_V}{_ITEM_END}(?:{_SEPARATOR}{_V}{_ITEM_END}{_ITEM_FOLLOW})+",
    re.I,
)
# A list marker at the start of a line: it is not the dash of a range nor the "+" of "and later".
_MD_BULLET = re.compile(r"^[ \t]*[-*+](?=[ \t])", re.M)
# Markdown marks. Underscores only when they wrap a span: "PS5-1.00_to_13.60" stays as is.
_MD_MARKS = re.compile(r"[*`]+")
_MD_UNDERSCORES = re.compile(r"(?<!\w)(_{1,3})(?=[^\s_])([^\n]*?[^\s_])\1(?!\w)")
# shields.io badges: ".../badge/<label>-<message>-<color>" and ".../static/v1?label=&message=".
_BADGE = re.compile(
    r"https?://(?:img\.)?shields\.io/(?:badge/(?P<path>[^\s)\"'<>?]+)(?:\?[^\s)\"'<>]*)?"
    r"|static/v1/?\?(?P<query>[^\s)\"'<>]+))",
    re.I,
)
_BADGE_LIST = re.compile(r"(?<=\d)\s*[|•·]\s*(?=\d)")  # "9.00 | 11.60"
_PLATFORM_WINDOW = 20  # "PS4 system software 14.05"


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


def _badge_text(m: re.Match) -> str:
    """The text a badge shows, or the URL as it was if the badge has no firmware cue."""
    if m["path"]:
        # In the path "--" is a dash, "__" an underscore and "_" a space; "-" splits the fields.
        path = unquote(re.sub(r"\.(?:svg|png)$", "", m["path"], flags=re.I))
        fields = [f.replace("\0", "-") for f in path.replace("--", "\0").split("-")]
        shown = fields[:-1] if len(fields) > 1 else fields  # the last one is the color
        shown = [re.sub("_+", lambda u: "_" * (len(u[0]) // 2) or " ", f) for f in shown]
    else:
        query = parse_qs(unescape(m["query"]))
        shown = [query[k][0] for k in ("label", "message") if k in query]
    text = _BADGE_LIST.sub(", ", ": ".join(f.strip() for f in shown if f.strip()))
    if not _CUE.search(text):
        return m[0]
    # Isolated: its cue must not reach the next badge ("PS5" followed by "python 3.12+").
    return f" | {text} | {' ' * _CUE_WINDOW}"


def _strip_markdown(text: str) -> str:
    text = _MD_BULLET.sub("|", text)  # "|" stops every pattern from crossing into the item
    return _MD_UNDERSCORES.sub(r"\2", _MD_MARKS.sub("", text))


def _mask_other_platforms(
    text: str, other_terms: tuple[str, ...], ps5_terms: tuple[str, ...]
) -> str:
    """Blank out versions preceded (within a few characters) by another platform's name,
    unless PS5 is named in between ("PS4 14.05" is masked, "PS4/PS5 14.42" is not)."""
    other, ps5 = term_pattern(other_terms), term_pattern(ps5_terms)
    if other is None:
        return text
    masked = text
    for m in _ANY_VERSION.finditer(text):
        window = text[max(0, m.start() - _PLATFORM_WINDOW) : m.start()]
        hits = list(other.finditer(window))
        if not hits:
            continue
        after = window[hits[-1].end() :]
        if ps5 is not None and ps5.search(after):
            continue
        masked = masked[: m.start()] + " " * (m.end() - m.start()) + masked[m.end() :]
    return masked


def extract_firmware_range(
    text: str | None,
    other_platform_terms: tuple[str, ...] = DEFAULT_OTHER_PLATFORM_TERMS,
    ps5_terms: tuple[str, ...] = DEFAULT_PS5_TERMS,
) -> FirmwareRange | None:
    if not text:
        return None
    text = _mask_other_platforms(
        _strip_markdown(_BADGE.sub(_badge_text, text)),
        tuple(other_platform_terms),
        tuple(ps5_terms),
    )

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

    # After the open bounds, so a list never swallows the version they belong to.
    version_lists, rest = _consume(_LIST, rest)
    for m in version_lists:
        for raw in _ANY_VERSION.findall(m.group(0)):
            if (v := _version(raw)) is not None:
                lows.append(v)
                highs.append(v)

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


def has_firmware_hint(text: str | None) -> bool:
    """True if the text has a firmware cue (fw, firmware, PS5, console) and a version with two
    decimals: the cheap filter before asking an LLM (SPEC007 / RF8)."""
    return bool(text) and bool(_CUE.search(text)) and bool(_ANY_VERSION.search(text))
