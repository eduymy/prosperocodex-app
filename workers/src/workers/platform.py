"""PS5-only scope (SPEC005 / RF14, D15).

Information about other platforms can be wrong or incompatible with PS5, so a title that
names another platform and not PS5 is out of scope. A title naming PS5 (even together with
another platform, "PS4/PS5") or naming no platform at all is in scope.
"""

import re
from collections.abc import Iterable
from functools import lru_cache

# Defaults; the configurable lists live in alert_settings (editable from the admin panel).
DEFAULT_PS5_TERMS = ("ps5", "playstation 5", "prospero")
DEFAULT_OTHER_PLATFORM_TERMS = ("ps4", "ps3", "ps vita", "vita", "psp", "switch", "xbox")


@lru_cache(maxsize=32)
def _pattern(terms: tuple[str, ...]) -> re.Pattern | None:
    parts = [r"\s*".join(map(re.escape, t.lower().split())) for t in terms if t.strip()]
    if not parts:
        return None
    # Whole word, but separators like "/" or "-" count as boundaries ("PS4/PS5").
    return re.compile(rf"(?<![a-z0-9])(?:{'|'.join(parts)})(?![a-z0-9])", re.IGNORECASE)


def term_pattern(terms: Iterable[str]) -> re.Pattern | None:
    return _pattern(tuple(terms))


def mentions(text: str | None, terms: Iterable[str]) -> bool:
    pattern = term_pattern(terms)
    return bool(pattern and pattern.search(text or ""))


def is_out_of_scope(
    text: str | None,
    ps5_terms: Iterable[str] = DEFAULT_PS5_TERMS,
    other_terms: Iterable[str] = DEFAULT_OTHER_PLATFORM_TERMS,
) -> bool:
    """True if `text` names another platform and does not name PS5."""
    return mentions(text, other_terms) and not mentions(text, ps5_terms)
