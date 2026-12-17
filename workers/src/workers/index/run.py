"""The `index` job: chunking, embeddings and LLM firmware estimation (SPEC007)."""

import logging

import psycopg

from workers.ai.base import EmbeddingProvider, LLMProvider
from workers.index.firmware_llm import infer_pending_firmware
from workers.index.indexer import (
    chunk_pending_documents,
    embed_pending_chunks,
    load_index_settings,
)

log = logging.getLogger("workers.index")

COUNTERS = (
    "docs_pending",
    "docs_chunked",
    "chunks_created",
    "chunks_pending",
    "chunks_embedded",
    "embed_failed",
    "embed_rate_limited",
    "embed_calls",
    "llm_pending",
    "llm_set",
    "llm_discarded",
    "llm_failed",
    "llm_rate_limited",
    "llm_calls",
)


class IndexFailedError(RuntimeError):
    pass


def run_index(
    conn: psycopg.Connection,
    embeddings: EmbeddingProvider,
    llm: LLMProvider,
    stats: dict,
) -> dict[str, int]:
    settings = load_index_settings(conn)
    counters = dict.fromkeys(COUNTERS, 0)
    try:
        chunk_pending_documents(conn, settings, counters)
        embed_pending_chunks(conn, embeddings, settings, counters)
        infer_pending_firmware(conn, llm, settings.llm_firmware_max_calls_per_run, counters)
    finally:
        # Recorded even if a phase raises, so ingestion_runs shows what was done.
        stats["items_seen"] = (
            counters["docs_pending"] + counters["chunks_pending"] + counters["llm_pending"]
        )
        stats["items_upserted"] = (
            counters["chunks_created"] + counters["chunks_embedded"] + counters["llm_set"]
        )
        log.info("index: %s", counters)

    # Partial failures do not fail the job, but a phase where everything failed does. Running out
    # of the free quota (429) is not a failure: the phase stops and the next run continues.
    if (
        counters["embed_failed"]
        and not counters["chunks_embedded"]
        and not counters["embed_rate_limited"]
    ):
        raise IndexFailedError("every embedding batch failed")
    if (
        counters["llm_failed"]
        and not (counters["llm_set"] + counters["llm_discarded"])
        and not counters["llm_rate_limited"]
    ):
        raise IndexFailedError("every LLM firmware request failed")
    return counters
