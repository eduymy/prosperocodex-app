"""Keyword classification of titles and texts into alert types (SPEC005 / RF8, D2, D14).

Matching ignores case and accents and needs whole words or phrases. `{fw}` in a keyword or a
phrase stands for a firmware version ("{fw} released" matches "14.42 Released").

When several types match (SPEC033 / RF2, D9): `warning` always wins; otherwise the types with a
matching phrase compete and, if there is none, every candidate; among them the lowest `priority`
wins, then the highest weight, then the identifier. Weight alone never decides between two types
with different priority. Rules without priority (database not migrated yet) keep the previous
behaviour: highest weight, then identifier.
"""

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal
from functools import lru_cache

_FW = r"\d{1,2}\.\d{2}"
_WARNING = "warning"
_APOSTROPHES = str.maketrans({"’": "'", "‘": "'", "`": "'"})


@dataclass(frozen=True)
class TypeRule:
    type: str
    weight: Decimal
    keywords: tuple[str, ...]
    enabled: bool = True
    priority: int | None = None
    phrases: tuple[str, ...] = ()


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


def _hits(norm: str, terms: Iterable[str]) -> list[str]:
    return [t for t in terms if t.strip() and _keyword_pattern(t).search(norm)]


def matches(text: str | None, rules: Iterable[TypeRule]) -> dict[str, list[str]]:
    """Return {type: [matched keywords and phrases]} for enabled rules."""
    norm = normalize(text)
    found: dict[str, list[str]] = {}
    for rule in rules:
        if not rule.enabled:
            continue
        hits = _hits(norm, rule.keywords + rule.phrases)
        if hits:
            found[rule.type] = hits
    return found


def best_type(
    candidates: Iterable[str], rules: Iterable[TypeRule], title: str | None = None
) -> str | None:
    """The enabled type of `candidates` that wins; `title` is where the phrases are looked for."""
    wanted_types = set(candidates)
    wanted = [r for r in rules if r.enabled and r.type in wanted_types]
    if not wanted:
        return None
    if any(r.priority is not None for r in wanted):
        if any(r.type == _WARNING for r in wanted):
            return _WARNING
        norm = normalize(title)
        wanted = [r for r in wanted if _hits(norm, r.phrases)] or wanted
    return min(wanted, key=lambda r: (r.priority is None, r.priority or 0, -r.weight, r.type)).type


def classify(text: str | None, rules: Iterable[TypeRule]) -> str | None:
    rules = tuple(rules)
    return best_type(matches(text, rules), rules, text)
