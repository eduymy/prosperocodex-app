"""Search index phase 1 (SPEC007 / RF1, RF2): chunking.

It re-chunks documents whose `chunked_hash` differs from the chunking key
(`content_hash:chunk_max_tokens:chunk_overlap_tokens`, see `chunking_key`), so a change of the
content or of the chunking settings in the panel re-chunks the document; each document is
replaced in its own transaction, so a failure never leaves a document half chunked.
Chunks are stored without embedding: the search works on words only (SPEC009 / D7). The column
and the vectors computed before stay in the database, and a re-chunked document loses its own.
Freshness fields of the chunks are inherited from the document by the DB triggers.
"""

from dataclasses import dataclass

import psycopg

from workers.index.chunking import chunk_document, chunk_transcript


class IndexConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class IndexSettings:
    chunk_max_tokens: int
    chunk_overlap_tokens: int
    llm_firmware_max_calls_per_run: int


def load_index_settings(conn: psycopg.Connection) -> IndexSettings:
    row = conn.execute(
        "select chunk_max_tokens, chunk_overlap_tokens, llm_firmware_max_calls_per_run "
        "from public.search_settings where id = 1"
    ).fetchone()
    if row is None:
        raise IndexConfigError("search_settings is empty: apply the migrations (SPEC007)")
    return IndexSettings(*row)


def chunking_key(settings: IndexSettings) -> str:
    """SQL expression of the key stored in `documents.chunked_hash` (parameters: max, overlap)."""
    return "content_hash || ':' || %s::text || ':' || %s::text"


def transcript_parts(
    raw: dict | None,
) -> tuple[list[tuple[int, int, str]], list[tuple[int, str]]]:
    """Segments and chapters of a `youtube_transcript` document, from its `raw` (SPEC008 RF3):
    `segments: [{start, end, text}]` and `chapters: [{start, title}]`, both in seconds."""
    raw = raw or {}
    segments = [(int(s["start"]), int(s["end"]), str(s["text"])) for s in raw.get("segments") or []]
    chapters = [(int(c["start"]), str(c["title"])) for c in raw.get("chapters") or []]
    return segments, chapters


def chunk_pending_documents(
    conn: psycopg.Connection, settings: IndexSettings, counters: dict[str, int]
) -> None:
    docs = conn.execute(
        """
        select id, source_kind::text, external_id, title, coalesce(content, ''),
               case when source_kind::text = 'youtube_transcript' then raw end
          from public.documents
         where status <> 'deprecated' and chunked_hash is distinct from """
        + chunking_key(settings)
        + """
         order by id
        """,
        (settings.chunk_max_tokens, settings.chunk_overlap_tokens),
    ).fetchall()
    counters["docs_pending"] += len(docs)
    for doc_id, kind, external_id, title, content, raw in docs:
        if kind == "youtube_transcript":
            segments, chapters = transcript_parts(raw)
            chunks = chunk_transcript(title, segments, chapters, settings.chunk_max_tokens)
        else:
            chunks = chunk_document(
                kind, external_id, title, content,
                settings.chunk_max_tokens, settings.chunk_overlap_tokens,
            )  # fmt: skip
        with conn.transaction():
            conn.execute("delete from public.chunks where document_id = %s", (doc_id,))
            for chunk in chunks:
                conn.execute(
                    "insert into public.chunks "
                    "(document_id, ordinal, content, token_count, start_seconds) "
                    "values (%s, %s, %s, %s, %s)",
                    (doc_id, chunk.ordinal, chunk.content, chunk.token_count, chunk.start_seconds),
                )
            conn.execute(
                "update public.documents set chunked_hash = " + chunking_key(settings) + " "
                "where id = %s",
                (settings.chunk_max_tokens, settings.chunk_overlap_tokens, doc_id),
            )
        counters["docs_chunked"] += 1
        counters["chunks_created"] += len(chunks)
