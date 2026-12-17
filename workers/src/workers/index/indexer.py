"""Search index phases 1 and 2 (SPEC007 / RF1, RF2, RF3): chunking and embeddings.

Phase 1 re-chunks documents whose `chunked_hash` differs from the chunking key
(`content_hash:chunk_max_tokens:chunk_overlap_tokens`, see `chunking_key`), so a change of the
content or of the chunking settings in the panel re-chunks the document; each document is
replaced in its own transaction, so a failure never leaves a document half chunked.
Phase 2 embeds chunks without a vector or with a vector of another model, in batches of
at most `BATCH_SIZE` chunks and `BATCH_MAX_TOKENS` tokens, saving each batch when it finishes
and stopping at the per-run call budget. Batches are paced to `TOKENS_PER_MINUTE` (the free
tier of Gemini limits tokens per minute) and the phase stops at the first rate-limited batch:
what is missing is embedded by the next run.
Freshness fields of the chunks are inherited from the document by the DB triggers.
"""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass

import psycopg

from workers.ai.base import AIError, EmbeddingProvider
from workers.index.chunking import chunk_document
from workers.redact import redact

log = logging.getLogger("workers.index")

BATCH_SIZE = 100
BATCH_MAX_TOKENS = 8_000
TOKENS_PER_MINUTE = 25_000  # below the free tier limit of gemini-embedding-001


class IndexConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class IndexSettings:
    chunk_max_tokens: int
    chunk_overlap_tokens: int
    index_max_calls_per_run: int
    llm_firmware_max_calls_per_run: int


def load_index_settings(conn: psycopg.Connection) -> IndexSettings:
    row = conn.execute(
        "select chunk_max_tokens, chunk_overlap_tokens, index_max_calls_per_run, "
        "llm_firmware_max_calls_per_run from public.search_settings where id = 1"
    ).fetchone()
    if row is None:
        raise IndexConfigError("search_settings is empty: apply the migrations (SPEC007)")
    return IndexSettings(*row)


def vector_literal(vector: list[float]) -> str:
    return "[" + ",".join(repr(float(v)) for v in vector) + "]"


def chunking_key(settings: IndexSettings) -> str:
    """SQL expression of the key stored in `documents.chunked_hash` (parameters: max, overlap)."""
    return "content_hash || ':' || %s::text || ':' || %s::text"


def chunk_pending_documents(
    conn: psycopg.Connection, settings: IndexSettings, counters: dict[str, int]
) -> None:
    docs = conn.execute(
        """
        select id, source_kind::text, external_id, title, coalesce(content, '')
          from public.documents
         where status <> 'deprecated' and chunked_hash is distinct from """
        + chunking_key(settings)
        + """
         order by id
        """,
        (settings.chunk_max_tokens, settings.chunk_overlap_tokens),
    ).fetchall()
    counters["docs_pending"] += len(docs)
    for doc_id, kind, external_id, title, content in docs:
        chunks = chunk_document(
            kind, external_id, title, content,
            settings.chunk_max_tokens, settings.chunk_overlap_tokens,
        )  # fmt: skip
        with conn.transaction():
            conn.execute("delete from public.chunks where document_id = %s", (doc_id,))
            for chunk in chunks:
                conn.execute(
                    "insert into public.chunks (document_id, ordinal, content, token_count) "
                    "values (%s, %s, %s, %s)",
                    (doc_id, chunk.ordinal, chunk.content, chunk.token_count),
                )
            conn.execute(
                "update public.documents set chunked_hash = " + chunking_key(settings) + " "
                "where id = %s",
                (settings.chunk_max_tokens, settings.chunk_overlap_tokens, doc_id),
            )
        counters["docs_chunked"] += 1
        counters["chunks_created"] += len(chunks)


def check_provider(conn: psycopg.Connection, provider: EmbeddingProvider) -> str:
    row = conn.execute(
        "select model, dimension from public.embedding_index where id = 1"
    ).fetchone()
    if row is None:
        raise IndexConfigError("embedding_index is empty: apply the migrations (SPEC007)")
    model, dimension = row
    if provider.model != model or provider.dimension != dimension:
        raise IndexConfigError(
            f"provider {provider.model}/{provider.dimension} does not match embedding_index "
            f"{model}/{dimension}: nothing was embedded (update embedding_index to reindex)"
        )
    return model


def make_batches(rows: list[tuple], size: int, max_tokens: int) -> list[list[tuple]]:
    """Groups `(id, content, token_count)` rows: at most `size` rows and `max_tokens` tokens
    (a single bigger chunk still gets its own batch)."""
    batches: list[list[tuple]] = []
    current: list[tuple] = []
    tokens = 0
    for row in rows:
        count = row[2] or 0
        if current and (len(current) >= size or tokens + count > max_tokens):
            batches.append(current)
            current, tokens = [], 0
        current.append(row)
        tokens += count
    if current:
        batches.append(current)
    return batches


def embed_pending_chunks(
    conn: psycopg.Connection,
    provider: EmbeddingProvider,
    settings: IndexSettings,
    counters: dict[str, int],
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    model = check_provider(conn, provider)
    limit = settings.index_max_calls_per_run * BATCH_SIZE
    rows = conn.execute(
        """
        select id, content, token_count from public.chunks
         where status <> 'deprecated'
           and (embedding is null or embedding_model is distinct from %s)
         order by created_at, document_id, ordinal
         limit %s
        """,
        (model, limit),
    ).fetchall()
    counters["chunks_pending"] += len(rows)
    start_calls = provider.calls
    batches = make_batches(rows, BATCH_SIZE, BATCH_MAX_TOKENS)
    for n, batch in enumerate(batches):
        if provider.calls - start_calls >= settings.index_max_calls_per_run:
            log.info("embedding call budget reached (%d)", settings.index_max_calls_per_run)
            break
        if n:  # pace to the tokens-per-minute quota (the previous batch's tokens)
            sleep(60.0 * sum(r[2] or 0 for r in batches[n - 1]) / TOKENS_PER_MINUTE)
        try:
            vectors = provider.embed_documents([content for _, content, _ in batch])
            if len(vectors) != len(batch):
                raise AIError("provider returned a different number of vectors")
        except AIError as exc:
            log.warning("embedding batch failed: %s", redact(str(exc)))
            counters["embed_failed"] += len(batch)
            if getattr(exc, "rate_limited", False):
                counters["embed_rate_limited"] += 1
                log.info("embedding quota reached: the next run continues")
                break
            continue
        with conn.transaction():
            for (chunk_id, _, _), vector in zip(batch, vectors, strict=True):
                conn.execute(
                    "update public.chunks set embedding = %s::extensions.vector, "
                    "embedding_model = %s where id = %s",
                    (vector_literal(vector), model, chunk_id),
                )
        counters["chunks_embedded"] += len(batch)
    counters["embed_calls"] = provider.calls - start_calls
