"""The `index` job: transcripts, chunking, LLM firmware estimation and alert sentences
(SPEC007, SPEC008, SPEC035)."""

import logging
import time
from collections.abc import Callable
from datetime import datetime

import psycopg

from workers.ai.base import LLMProvider, TranscriptProvider
from workers.index.firmware_llm import infer_pending_firmware
from workers.index.indexer import chunk_pending_documents, load_index_settings
from workers.index.summaries import write_pending_summaries
from workers.index.transcripts import load_transcript_settings, transcribe_pending_videos

log = logging.getLogger("workers.index")

COUNTERS = (
    "tr_pending",
    "tr_done",
    "tr_skipped",
    "tr_failed",
    "tr_provider_errors",
    "tr_rate_limited",
    "tr_capped",
    "tr_minutes",
    "tr_calls",
    "docs_pending",
    "docs_chunked",
    "chunks_created",
    "llm_pending",
    "llm_set",
    "llm_discarded",
    "llm_failed",
    "llm_rate_limited",
    "llm_calls",
    "sum_pending",
    "sum_set",
    "sum_discarded",
    "sum_failed",
    "sum_rate_limited",
    "sum_calls",
)


class IndexFailedError(RuntimeError):
    pass


def run_index(
    conn: psycopg.Connection,
    llm: LLMProvider,
    stats: dict,
    transcripts: TranscriptProvider | None = None,
    *,
    transcript_sleep: Callable[[float], None] = time.sleep,
    now: datetime | None = None,
) -> dict[str, int]:
    settings = load_index_settings(conn)
    counters = dict.fromkeys(COUNTERS, 0)
    try:
        # Phase 0 (SPEC008): transcripts come first, so the chunking phase below splits them in
        # the same run.
        transcript_settings = load_transcript_settings(conn)
        if transcripts is None:
            log.info("transcripts: no provider (GEMINI_API_KEY missing), phase skipped")
        elif not transcript_settings.enabled:
            log.info("transcripts: disabled in search_settings, phase skipped")
        else:
            transcribe_pending_videos(
                conn, transcripts, transcript_settings, counters, sleep=transcript_sleep, now=now
            )
        chunk_pending_documents(conn, settings, counters)
        infer_pending_firmware(
            conn, llm, settings.llm_firmware_max_calls_per_run, counters, now=now
        )
        # Last (SPEC035): it uses the transcripts of this run, and its failure undoes nothing.
        write_pending_summaries(conn, llm, counters, sleep=transcript_sleep, now=now)
    finally:
        # Recorded even if a phase raises, so ingestion_runs shows what was done.
        stats["items_seen"] = (
            counters["tr_pending"]
            + counters["docs_pending"]
            + counters["llm_pending"]
            + counters["sum_pending"]
        )
        stats["items_upserted"] = (
            counters["tr_done"]
            + counters["chunks_created"]
            + counters["llm_set"]
            + counters["sum_set"]
        )
        log.info("index: %s", counters)

    # Partial failures do not fail the job, but a phase where everything failed does. Running out
    # of the free quota (429) is not a failure: the phase stops and the next run continues.
    if (
        counters["llm_failed"]
        and not (counters["llm_set"] + counters["llm_discarded"])
        and not counters["llm_rate_limited"]
    ):
        raise IndexFailedError("every LLM firmware request failed")
    if (
        counters["tr_provider_errors"]
        and not counters["tr_done"]
        and not counters["tr_rate_limited"]
    ):
        raise IndexFailedError("every transcription request failed")
    # A single subject the model keeps refusing is not a failed job (it is retried every 6 h).
    if (
        counters["sum_failed"] >= 3
        and not (counters["sum_set"] + counters["sum_discarded"])
        and not counters["sum_rate_limited"]
    ):
        raise IndexFailedError("every summary request failed")
    return counters
