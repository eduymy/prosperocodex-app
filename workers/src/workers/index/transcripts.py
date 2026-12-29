"""Index phase 0 (SPEC008 / RF2, RF3, RF5): transcripts of the curated YouTube videos.

For every `youtube` document with a known duration, ask Gemini (through `TranscriptProvider`)
for timestamped segments and store them as a `youtube_transcript` document that the chunking
phase then splits (`raw.segments` / `raw.chapters`, in seconds). Idempotent by `source_hash`
(the content hash of the video document), limited per day in minutes (Pacific day, like the
Google quota) and per video length, one video at a time with a pause proportional to the tokens.

A transcript that fails validation is never stored as good data: the attempt is recorded in
`video_transcripts` (status, reason, attempts) and retried on a later run, up to
`transcript_max_attempts`, at least `RETRY_WAIT` after the previous one (the index runs after
every ingest, so without it a short provider outage would use up every attempt). A 429 stops the
phase without counting an attempt.
"""

import logging
import math
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import psycopg
from psycopg.types.json import Jsonb

from workers.ai.base import AIError, TranscriptProvider
from workers.alerts.store import content_hash
from workers.index.transcript_validate import Segment, validate_transcript
from workers.legal import strip_banned_urls
from workers.redact import redact

log = logging.getLogger("workers.index")

TRANSCRIPT_TOKENS_PER_MINUTE = 200_000  # prudent: well below the free tier limit of Flash-Lite
PACIFIC = ZoneInfo("America/Los_Angeles")
USAGE_KIND_MINUTES = "transcript_minutes"
USAGE_KIND_EMBEDDINGS = "transcript_embeddings"
LIVE_STATES = ("live", "upcoming")
RETRY_WAIT = timedelta(hours=6)  # between attempts on the same video text (database clock)


@dataclass(frozen=True)
class TranscriptSettings:
    enabled: bool
    max_minutes_per_day: int
    max_video_minutes: int
    max_attempts: int


def load_transcript_settings(conn: psycopg.Connection) -> TranscriptSettings:
    row = conn.execute(
        "select transcripts_enabled, transcript_max_minutes_per_day, "
        "transcript_max_video_minutes, transcript_max_attempts "
        "from public.search_settings where id = 1"
    ).fetchone()
    if row is None:
        raise RuntimeError("search_settings is empty: apply the migrations (SPEC007)")
    return TranscriptSettings(*row)


# ---- chapters ---------------------------------------------------------------------------------

_CHAPTER = re.compile(
    r"^\s*[-•*▶►]?\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?=[\s\-–—:|.)])[\s\-–—:|.)]*(\S.*?)\s*$"
)
MAX_CHAPTER_TITLE = 100


def extract_chapters(description: str) -> list[tuple[int, str]]:
    """Chapters as YouTube defines them: lines `0:00 Title` / `00:00 - Title`, the first at 0:00,
    at least two, in ascending order. Anything else is not a chapter list and gives `[]`."""
    found: list[tuple[int, str]] = []
    for line in description.splitlines():
        m = _CHAPTER.match(line)
        if not m:
            continue
        hours, minutes, seconds, title = m.groups()
        if int(seconds) > 59 or (hours is not None and int(minutes) > 59):
            continue
        start = int(hours or 0) * 3600 + int(minutes) * 60 + int(seconds)
        title = strip_banned_urls(title)[0].strip()[:MAX_CHAPTER_TITLE].strip()
        if title:
            found.append((start, title))
    if len(found) < 2 or found[0][0] != 0:
        return []
    if any(b[0] <= a[0] for a, b in zip(found, found[1:], strict=False)):
        return []
    return found


# ---- helpers ----------------------------------------------------------------------------------


def pacific_day(now: datetime):
    return now.astimezone(PACIFIC).date()


def minutes_of(duration_seconds: int) -> int:
    return max(1, math.ceil(duration_seconds / 60))


def skip_reason(
    duration_seconds: int, live_state: str | None, settings: TranscriptSettings
) -> str | None:
    """Why a video is never transcribed (`too_long`, `live`), or None. A video longer than the
    whole daily allowance could never fit, so it is `too_long` as well."""
    if live_state in LIVE_STATES:
        return "live"
    limit = min(settings.max_video_minutes, settings.max_minutes_per_day)
    if minutes_of(duration_seconds) > limit:
        return "too_long"
    return None


def _save_state(
    conn: psycopg.Connection,
    video_id: str,
    *,
    status: str,
    source_hash: str,
    attempts: int,
    reason: str | None = None,
    document_id=None,
    duration_seconds: int | None = None,
    model: str | None = None,
    language: str | None = None,
    segments: int | None = None,
    transcribed_at: datetime | None = None,
) -> None:
    conn.execute(
        """
        insert into public.video_transcripts
          (video_id, document_id, status, reason, duration_seconds, model, language, segments,
           attempts, source_hash, transcribed_at, updated_at)
        values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, now())
        on conflict (video_id) do update set
          document_id = coalesce(excluded.document_id, public.video_transcripts.document_id),
          status = excluded.status,
          reason = excluded.reason,
          duration_seconds = coalesce(excluded.duration_seconds,
                                      public.video_transcripts.duration_seconds),
          model = coalesce(excluded.model, public.video_transcripts.model),
          language = coalesce(excluded.language, public.video_transcripts.language),
          segments = coalesce(excluded.segments, public.video_transcripts.segments),
          attempts = excluded.attempts,
          source_hash = excluded.source_hash,
          transcribed_at = coalesce(excluded.transcribed_at,
                                    public.video_transcripts.transcribed_at),
          updated_at = now()
        """,
        (
            video_id,
            document_id,
            status,
            reason,
            duration_seconds,
            model,
            language,
            segments,
            attempts,
            source_hash,
            transcribed_at,
        ),
    )


def add_usage(conn: psycopg.Connection, day, amount: int, kind: str = USAGE_KIND_MINUTES) -> None:
    conn.execute(
        "insert into public.ai_daily_usage (day, kind, amount) values (%s, %s, %s) "
        "on conflict (day, kind) do update set amount = public.ai_daily_usage.amount + "
        "excluded.amount",
        (day, kind, amount),
    )


def clean_segments(segments: list[Segment]) -> list[Segment]:
    """Legal and secrets filter of the stored text (rule 5): banned URLs out, then `redact`.
    A segment left without text is dropped."""
    cleaned: list[Segment] = []
    for s in segments:
        text = redact(strip_banned_urls(s.text)[0]).strip()
        if text:
            cleaned.append(Segment(s.start_seconds, s.end_seconds, text))
    return cleaned


def _store_transcript(
    conn: psycopg.Connection,
    *,
    video_id: str,
    source_url: str,
    title: str,
    author: str | None,
    published_at: datetime,
    channel_id: str | None,
    status: str,
    firmware: tuple,
    segments: list[Segment],
    chapters: list[tuple[int, str]],
    language: str,
    model: str,
    now: datetime,
):
    content = "\n".join(s.text for s in segments)
    raw = {
        "videoId": video_id,
        "channelId": channel_id,
        "segments": [
            {"start": s.start_seconds, "end": s.end_seconds, "text": s.text} for s in segments
        ],
        "chapters": [{"start": start, "title": name} for start, name in chapters],
        "language": language,
        "model": model,
    }
    fmin, fmax, fsource = firmware
    # The trigger copies status and firmware from the video only on UPDATEs of the video, so the
    # first copy is made here. On a re-transcription a range the video does not have (for
    # example one the LLM estimated for the transcript) is kept.
    return conn.execute(
        """
        insert into public.documents
          (source_kind, external_id, source_url, title, author, content, content_hash,
           published_at, last_verified_at, firmware_min, firmware_max, firmware_source,
           status, raw)
        values ('youtube_transcript', %(vid)s, %(url)s, %(title)s, %(author)s, %(content)s,
                %(hash)s, %(published)s, %(now)s, %(fmin)s, %(fmax)s, %(fsource)s, %(status)s,
                %(raw)s)
        on conflict (source_kind, external_id) do update set
          source_url = excluded.source_url, title = excluded.title, author = excluded.author,
          content = excluded.content, content_hash = excluded.content_hash,
          published_at = excluded.published_at, last_verified_at = excluded.last_verified_at,
          status = excluded.status, raw = excluded.raw,
          firmware_min = case when excluded.firmware_source is not null
                              then excluded.firmware_min
                              else public.documents.firmware_min end,
          firmware_max = case when excluded.firmware_source is not null
                              then excluded.firmware_max
                              else public.documents.firmware_max end,
          firmware_source = case when excluded.firmware_source is not null
                                 then excluded.firmware_source
                                 else public.documents.firmware_source end
        returning id
        """,
        {
            "vid": video_id,
            "url": source_url,
            "title": title,
            "author": author,
            "content": content,
            "hash": content_hash(content),
            "published": published_at,
            "now": now,
            "fmin": fmin,
            "fmax": fmax,
            "fsource": fsource,
            "status": status,
            "raw": Jsonb(raw),
        },
    ).fetchone()[0]


# ---- the phase --------------------------------------------------------------------------------


def transcribe_pending_videos(
    conn: psycopg.Connection,
    provider: TranscriptProvider,
    settings: TranscriptSettings,
    counters: dict[str, int],
    *,
    sleep: Callable[[float], None] = time.sleep,
    now: datetime | None = None,
    tokens_per_minute: int = TRANSCRIPT_TOKENS_PER_MINUTE,
) -> None:
    now = now or datetime.now(UTC)
    day = pacific_day(now)
    rows = conn.execute(
        """
        select d.external_id, d.source_url, d.title, d.author, d.published_at,
               coalesce(d.content, ''), d.content_hash, d.status::text, d.firmware_min,
               d.firmware_max, d.firmware_source, d.raw,
               t.status, t.reason, t.source_hash, t.attempts
          from public.documents d
          left join public.video_transcripts t on t.video_id = d.external_id
         where d.source_kind = 'youtube' and d.status <> 'deprecated'
           and (d.raw ->> 'durationSeconds') is not null
           and (t.status = 'done' and t.source_hash = d.content_hash) is not true
           and (t.status = 'failed' and t.source_hash = d.content_hash
               and t.attempts >= %s) is not true
           and (t.status = 'failed' and t.source_hash = d.content_hash
               and t.updated_at > now() - %s) is not true
         order by d.published_at desc, d.external_id
        """,
        (settings.max_attempts, RETRY_WAIT),
    ).fetchall()

    spent = (
        conn.execute(
            "select amount from public.ai_daily_usage where day = %s and kind = %s",
            (day, USAGE_KIND_MINUTES),
        ).fetchone()
        or (0,)
    )[0]
    start_calls = provider.calls
    previous_tokens = 0

    work: list[tuple] = []
    for row in rows:
        raw = row[11] or {}
        reason = skip_reason(int(raw["durationSeconds"]), raw.get("liveBroadcastContent"), settings)
        t_status, t_reason, t_hash = row[12], row[13], row[14]
        if reason and t_status == "skipped" and t_hash == row[6] and t_reason == reason:
            continue  # already skipped for the same reason
        work.append((*row, reason))
    counters["tr_pending"] += len(work)

    for (
        video_id, source_url, title, author, published_at, content, source_hash, status,
        fmin, fmax, fsource, raw, _t_status, _t_reason, t_hash, t_attempts, reason,
    ) in work:  # fmt: skip
        raw = raw or {}
        duration = int(raw["durationSeconds"])
        attempts = (t_attempts or 0) if t_hash == source_hash else 0

        if reason:
            _save_state(
                conn,
                video_id,
                status="skipped",
                reason=reason,
                source_hash=source_hash,
                attempts=attempts,
                duration_seconds=duration,
            )
            counters["tr_skipped"] += 1
            continue

        minutes = minutes_of(duration)
        if minutes > settings.max_minutes_per_day - spent:
            counters["tr_capped"] += 1
            log.info("transcript minutes cap reached (%d/day)", settings.max_minutes_per_day)
            break

        if previous_tokens:  # pace to the tokens-per-minute quota (previous video's tokens)
            sleep(60.0 * previous_tokens / tokens_per_minute)
            previous_tokens = 0

        chapters = extract_chapters(content.partition("\n\n")[2])
        try:
            result = provider.transcribe(source_url, duration, chapters or None)
        except AIError as exc:
            log.warning("transcription of %s failed: %s", video_id, redact(str(exc)))
            if getattr(exc, "rate_limited", False):
                counters["tr_rate_limited"] += 1
                log.info("transcription quota reached: the next run continues")
                break
            counters["tr_failed"] += 1
            counters["tr_provider_errors"] += 1
            _save_state(
                conn,
                video_id,
                status="failed",
                reason="provider_error",
                source_hash=source_hash,
                attempts=attempts + 1,
                duration_seconds=duration,
            )
            continue

        # The quota is consumed even if the answer is unusable.
        add_usage(conn, day, minutes)
        spent += minutes
        counters["tr_minutes"] += minutes
        previous_tokens = result.input_tokens + result.output_tokens

        validated = validate_transcript(result, duration)
        segments = clean_segments(validated) if isinstance(validated, list) else []
        if isinstance(validated, str) or not segments:
            failure = validated if isinstance(validated, str) else "empty"
            log.warning("transcript of %s rejected: %s", video_id, failure)
            counters["tr_failed"] += 1
            _save_state(
                conn,
                video_id,
                status="failed",
                reason=failure,
                source_hash=source_hash,
                attempts=attempts + 1,
                duration_seconds=duration,
                model=result.model,
            )
            continue

        with conn.transaction():
            document_id = _store_transcript(
                conn,
                video_id=video_id,
                source_url=source_url,
                title=title or video_id,
                author=author,
                published_at=published_at,
                channel_id=raw.get("channelId"),
                status=status,
                firmware=(fmin, fmax, fsource),
                segments=segments,
                chapters=chapters,
                language=result.language,
                model=result.model,
                now=now,
            )
            _save_state(
                conn,
                video_id,
                status="done",
                source_hash=source_hash,
                attempts=0,
                document_id=document_id,
                duration_seconds=duration,
                model=result.model,
                language=result.language,
                segments=len(segments),
                transcribed_at=now,
            )
        counters["tr_done"] += 1

    counters["tr_calls"] += provider.calls - start_calls
