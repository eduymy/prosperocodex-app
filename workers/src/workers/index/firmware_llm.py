"""Phase 3 of the index job (SPEC007 / RF8, D8): firmware range estimated by an LLM.

Only for GitHub and YouTube documents the heuristic left as NULL/NULL with no `firmware_source`
and that show a firmware hint. The answer is validated (two decimals, plausible range, min <= max)
and must quote a literal piece of the text; anything else is discarded. A valid range is saved
with `firmware_source = 'llm'` (never shown as verified: the firmware_signals view ignores it).
"""

import logging
import re
from datetime import UTC, datetime
from decimal import Decimal

import psycopg

from workers.ai.base import AIError, LLMProvider
from workers.firmware import InvalidFirmwareError, parse
from workers.firmware_extract import PLAUSIBLE_MAX, PLAUSIBLE_MIN, has_firmware_hint
from workers.index.transcripts import pacific_day
from workers.redact import redact

log = logging.getLogger("workers.index")

MAX_PROMPT_CHARS = 12000
# SPEC030 / RNF2: `index` runs about 28 times a day, so a limit per run alone would let a few
# hundred new documents spend the free quota (shared with the transcripts) in one day.
MAX_CALLS_PER_DAY = 100
USAGE_KIND = "firmware_llm_calls"

SCHEMA = {
    "type": "object",
    "properties": {
        "firmware_min": {"type": "string", "nullable": True},
        "firmware_max": {"type": "string", "nullable": True},
        "evidence": {"type": "string"},
    },
    "required": ["firmware_min", "firmware_max", "evidence"],
}

PROMPT = """You extract the PlayStation 5 system firmware range a document applies to.

Rules:
- Answer only about PS5 firmware (system software, e.g. 4.03, 7.61, 13.60). Ignore PS4 and \
other platforms, and ignore version numbers of tools, payloads or the project itself.
- firmware_min is the lowest PS5 firmware the document says it works on; firmware_max the \
highest. Use "NN.NN" with two decimals. Use null for an open end ("or later" -> firmware_max \
null) and null for both when the document does not clearly state a PS5 firmware range. \
null/null is a valid and common answer: never guess.
- evidence must be a short sentence or phrase copied literally from the document that \
supports the range (empty string when both are null).

Title: {title}

Document:
{content}
"""


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().casefold()


def _version(value: object) -> Decimal | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if not isinstance(value, str):
        raise InvalidFirmwareError(f"not a string: {value!r}")
    version = parse(value)
    if not PLAUSIBLE_MIN <= version <= PLAUSIBLE_MAX:
        raise InvalidFirmwareError(f"implausible firmware: {value!r}")
    return version


def validate_answer(answer: object, content: str) -> tuple[Decimal | None, Decimal | None] | None:
    """The (min, max) range to store, or None when the answer is null/null or not trustworthy."""
    if not isinstance(answer, dict):
        return None
    try:
        fmin = _version(answer.get("firmware_min"))
        fmax = _version(answer.get("firmware_max"))
    except InvalidFirmwareError:
        return None
    if fmin is None and fmax is None:
        return None
    if fmin is not None and fmax is not None and fmin > fmax:
        return None
    evidence = answer.get("evidence")
    if not isinstance(evidence, str) or not _squash(evidence):
        return None
    if _squash(evidence) not in _squash(content):
        return None
    return fmin, fmax


def infer_pending_firmware(
    conn: psycopg.Connection,
    llm: LLMProvider,
    max_calls: int,
    counters: dict[str, int],
    *,
    now: datetime | None = None,
) -> None:
    day = pacific_day(now or datetime.now(UTC))  # the day of the provider's quota
    used = conn.execute(
        "select amount from public.ai_daily_usage where day = %s and kind = %s", (day, USAGE_KIND)
    ).fetchone()
    max_calls = max(0, min(max_calls, MAX_CALLS_PER_DAY - (used[0] if used else 0)))
    rows = conn.execute(
        """
        select id, title, coalesce(content, '') from public.documents
         where source_kind in ('github', 'youtube', 'youtube_transcript')
           and firmware_min is null and firmware_max is null and firmware_source is null
           and llm_checked_hash is distinct from content_hash
         -- News first; the ones whose request failed, behind the rest.
         order by llm_failed_at nulls first, published_at desc nulls last, id
        """
    ).fetchall()
    candidates = [r for r in rows if has_firmware_hint(r[2])]
    counters["llm_pending"] += len(candidates)
    start_calls = llm.calls
    for doc_id, title, content in candidates:
        if llm.calls - start_calls >= max_calls:
            log.info("LLM firmware call budget reached (%d)", max_calls)
            break
        prompt = PROMPT.format(title=title, content=content[:MAX_PROMPT_CHARS])
        try:
            answer = llm.generate_json(prompt, SCHEMA)
        except AIError as exc:
            log.warning("LLM firmware request failed: %s", redact(str(exc)))
            counters["llm_failed"] += 1
            if exc.rate_limited:
                counters["llm_rate_limited"] += 1
                log.info("LLM quota reached: the next run continues")
                break
            conn.execute(
                "update public.documents set llm_failed_at = now() where id = %s", (doc_id,)
            )
            continue
        rng = validate_answer(answer, content)
        if rng is None:
            conn.execute(
                "update public.documents set llm_checked_hash = content_hash where id = %s",
                (doc_id,),
            )
            counters["llm_discarded"] += 1
            continue
        conn.execute(
            "update public.documents set firmware_min = %s, firmware_max = %s, "
            "firmware_source = 'llm', llm_checked_hash = content_hash where id = %s",
            (rng[0], rng[1], doc_id),
        )
        counters["llm_set"] += 1
    counters["llm_calls"] = llm.calls - start_calls
    if counters["llm_calls"]:
        conn.execute(
            "insert into public.ai_daily_usage (day, kind, amount) values (%s, %s, %s) "
            "on conflict (day, kind) do update set amount = public.ai_daily_usage.amount + "
            "excluded.amount",
            (day, USAGE_KIND, counters["llm_calls"]),
        )
