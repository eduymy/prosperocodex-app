"""Keyword classification of titles and texts into alert types (SPEC005 / RF8, D2, D14).

Matching ignores case and accents and needs whole words or phrases. `{fw}` in a keyword stands
for a firmware version ("{fw} released" matches "14.42 Released"). When several types match,
the one with the highest weight wins.
"""

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal
from functools import lru_cache

_FW = r"\d{1,2}\.\d{2}"
_APOSTROPHES = str.maketrans({"’": "'", "‘": "'", "`": "'"})


@dataclass(frozen=True)
class TypeRule:
    type: str
    weight: Decimal
    keywords: tuple[str, ...]
    enabled: bool = True


def normalize(text: str | None) -> str:
    """Lower case, without accents, with straight apostrophes and single spaces."""
    decomposed = unicodedata.normalize("NFKD", (text or "").translate(_APOSTROPHES))
    stripped = "".join(c for c in decomposed if not unicodedata.combining(c))
    return " ".join(stripped.lower().split())


@lru_cache(maxsize=512)
def _keyword_pattern(keyword: str) -> re.Pattern:
    words = normalize(keyword).split()
    parts = [_FW if w == "{fw}" else re.escape(w).replace(r"\{fw\}", _FW) for w in words]
    return re.compile(rf"(?<![a-z0-9]){r'\s+'.join(parts)}(?![a-z0-9])")


def matches(text: str | None, rules: Iterable[TypeRule]) -> dict[str, list[str]]:
    """Return {type: [matched keywords]} for enabled rules."""
    norm = normalize(text)
    found: dict[str, list[str]] = {}
    for rule in rules:
        if not rule.enabled:
            continue
        hits = [k for k in rule.keywords if _keyword_pattern(k).search(norm)]
        if hits:
            found[rule.type] = hits
    return found


def best_type(candidates: Iterable[str], rules: Iterable[TypeRule]) -> str | None:
    """Highest-weight enabled type among `candidates` (ties: order of `rules`)."""
    ordered = [r for r in rules if r.enabled]
    wanted = set(candidates)
    best: TypeRule | None = None
    for rule in ordered:
        if rule.type in wanted and (best is None or rule.weight > best.weight):
            best = rule
    return best.type if best else None


def classify(text: str | None, rules: Iterable[TypeRule]) -> str | None:
    rules = tuple(rules)
    return best_type(matches(text, rules), rules)
