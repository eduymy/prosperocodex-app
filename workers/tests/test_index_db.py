"""index job phases 1 and 2 against local Postgres with fake providers (SPEC007 T6).

Each test runs in a transaction that is rolled back; documents are cleared inside it first so
the tests do not depend on local data.
"""

import hashlib
import json

import psycopg
import pytest
from index_fakes import FakeEmbeddings, FakeLLM, insert_doc

from workers import db
from workers.index import indexer
from workers.index.run import IndexFailedError, run_index

pytestmark = pytest.mark.db


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:
        c.execute("delete from public.documents")  # cascades to chunks
        yield c
        c.rollback()


def run(conn, emb=None, llm=None):
    stats = {"items_seen": 0, "items_upserted": 0}
    emb = emb or FakeEmbeddings()
    counters = run_index(conn, emb, llm or FakeLLM(), stats)
    return counters, stats, emb


def chunk_rows(conn):
    return conn.execute(
        "select c.id, d.external_id, c.ordinal, c.embedding is not null, c.embedding_model "
        "from public.chunks c join public.documents d on d.id = c.document_id "
        "order by d.external_id, c.ordinal"
    ).fetchall()


def seed(conn, n=3):
    for i in range(n):
        insert_doc(conn, f"v{i}", f"Video {i} about the exploit {i}")


def test_first_run_chunks_and_embeds(conn):
    seed(conn)
    counters, stats, emb = run(conn)
    rows = chunk_rows(conn)
    assert len(rows) == 3
    assert all(r[3] and r[4] == "gemini-embedding-001" for r in rows)
    assert counters["docs_chunked"] == 3 and counters["chunks_embedded"] == 3
    assert emb.calls == 1
    assert stats["items_upserted"] == 6
    assert conn.execute(
        "select count(*) from public.documents "
        "where chunked_hash is distinct from content_hash || ':400:60'"
    ).fetchone() == (0,)


def test_chunks_inherit_freshness_and_firmware_range(conn):
    insert_doc(conn, "fw", "Works on FW 4.03-5.50", fw=("4.03", "5.50"), src="heuristic")
    run(conn)
    row = conn.execute(
        "select firmware_min, firmware_max, published_at, status from public.chunks"
    ).fetchone()
    assert (str(row[0]), str(row[1])) == ("4.03", "5.50") and row[2] is not None
    assert row[3] == "active"


def test_second_run_changes_nothing(conn):
    seed(conn)
    run(conn)
    before = chunk_rows(conn)
    counters, stats, emb = run(conn)
    assert chunk_rows(conn) == before  # same ids: nothing deleted or recreated
    assert emb.calls == 0 and emb.embedded == []
    assert counters["docs_chunked"] == 0 and counters["chunks_embedded"] == 0
    assert stats == {"items_seen": 0, "items_upserted": 0}


def test_changed_document_is_the_only_one_reindexed(conn):
    seed(conn)
    run(conn)
    before = {r[1]: r[0] for r in chunk_rows(conn)}
    new = "Completely new text"
    conn.execute(
        "update public.documents set content = %s, content_hash = %s where external_id = 'v1'",
        (new, hashlib.sha256(new.encode()).hexdigest()),
    )
    counters, _, emb = run(conn)
    after = {r[1]: r[0] for r in chunk_rows(conn)}
    assert after["v0"] == before["v0"] and after["v2"] == before["v2"]
    assert after["v1"] != before["v1"]
    assert counters["docs_chunked"] == 1 and len(emb.embedded) == 1
    assert "Completely new text" in emb.embedded[0]


def test_chunk_settings_change_rechunks_everything(conn):
    seed(conn)
    run(conn)
    conn.execute("update public.search_settings set chunk_max_tokens = 300")
    counters, _, emb = run(conn)
    assert counters["docs_chunked"] == 3 and len(emb.embedded) == 3
    _, _, emb2 = run(conn)
    assert emb2.calls == 0


def test_model_change_reembeds_everything(conn):
    seed(conn)
    run(conn)
    conn.execute("update public.embedding_index set model = 'other-model'")
    counters, _, emb = run(conn, FakeEmbeddings(model="other-model"))
    assert counters["chunks_embedded"] == 3 and counters["docs_chunked"] == 0
    assert {r[4] for r in chunk_rows(conn)} == {"other-model"}


def test_provider_mismatch_embeds_nothing(conn):
    seed(conn)
    for emb in (FakeEmbeddings(model="other-model"), FakeEmbeddings(dimension=1536)):
        with pytest.raises(indexer.IndexConfigError, match="does not match"):
            run(conn, emb)
        assert emb.calls == 0
    assert all(not r[3] for r in chunk_rows(conn))


def test_call_budget_is_respected(conn, monkeypatch):
    monkeypatch.setattr(indexer, "BATCH_SIZE", 2)
    conn.execute("update public.search_settings set index_max_calls_per_run = 2")
    seed(conn, 7)
    counters, _, emb = run(conn)
    assert emb.calls == 2 and counters["chunks_embedded"] == 4
    assert sum(r[3] for r in chunk_rows(conn)) == 4
    # The next run continues where the previous one stopped.
    _, _, emb2 = run(conn)
    assert len(emb2.embedded) == 3 and emb2.calls == 2


def test_failed_batch_keeps_the_previous_ones(conn, monkeypatch):
    monkeypatch.setattr(indexer, "BATCH_SIZE", 2)
    seed(conn, 6)
    counters, _, emb = run(conn, FakeEmbeddings(fail_calls={2}))
    assert emb.calls == 3
    assert counters["chunks_embedded"] == 4 and counters["embed_failed"] == 2
    assert sum(r[3] for r in chunk_rows(conn)) == 4
    # A retry only embeds what is missing.
    _, _, emb2 = run(conn)
    assert len(emb2.embedded) == 2


def test_every_batch_failing_fails_the_job_without_losing_chunks(conn):
    seed(conn)
    with pytest.raises(IndexFailedError):
        run(conn, FakeEmbeddings(fail_calls={1}))
    assert len(chunk_rows(conn)) == 3  # chunking was kept


def test_deprecated_documents_are_not_chunked(conn):
    insert_doc(conn, "old", "Old video", status="deprecated")
    insert_doc(conn, "new", "New video")
    run(conn)
    assert [r[1] for r in chunk_rows(conn)] == ["new"]


def test_empty_document_gets_no_chunks_but_is_marked(conn):
    insert_doc(conn, "empty", "   ")
    counters, _, emb = run(conn)
    assert chunk_rows(conn) == [] and emb.calls == 0
    assert counters["docs_chunked"] == 1
    run(conn)
    assert conn.execute(
        "select chunked_hash = content_hash || ':400:60' from public.documents"
    ).fetchone() == (True,)


def test_banned_urls_never_reach_chunks_or_embeddings(conn):
    insert_doc(
        conn, "legal", "Tool at https://github.com/x/y and files at https://nopaystation.com/p"
    )
    _, _, emb = run(conn)
    assert "nopaystation" not in emb.embedded[0]


def test_run_is_recorded_in_ingestion_runs(conn):
    seed(conn)
    stats_holder = {}
    with db.tracked_run(conn, "index-test", lambda t: t) as stats:
        run_index(conn, FakeEmbeddings(), FakeLLM(), stats)
        stats_holder.update(stats)
    row = conn.execute(
        "select status, items_seen, items_upserted from public.ingestion_runs "
        "where job = 'index-test' order by started_at desc limit 1"
    ).fetchone()
    assert row == ("success", 6, 6)


def test_failed_run_is_recorded_as_error(conn):
    seed(conn)
    with (
        pytest.raises(IndexFailedError),
        db.tracked_run(conn, "index-test", lambda t: t) as stats,
    ):
        run_index(conn, FakeEmbeddings(fail_calls={1}), FakeLLM(), stats)
    row = conn.execute(
        "select status, error from public.ingestion_runs where job = 'index-test' "
        "order by started_at desc limit 1"
    ).fetchone()
    assert row[0] == "error" and "embedding batch" in row[1]


def test_batches_respect_token_budget():
    rows = [(i, "x", 3000) for i in range(5)] + [(9, "big", 20_000)]
    batches = indexer.make_batches(rows, size=100, max_tokens=8000)
    assert [len(b) for b in batches] == [2, 2, 1, 1]


def test_rate_limited_batch_stops_the_phase(conn, monkeypatch):
    from workers.ai.base import AIError

    monkeypatch.setattr(indexer, "BATCH_SIZE", 2)
    seed(conn, 6)
    emb = FakeEmbeddings()
    original = emb.embed_documents

    def limited(texts):
        if emb.calls >= 1:
            emb.calls += 1
            raise AIError("HTTP 429", rate_limited=True)
        return original(texts)

    emb.embed_documents = limited
    counters, _, _ = run(conn, emb)
    assert counters["chunks_embedded"] == 2 and emb.calls == 2  # stopped after the 429


def test_quota_exhausted_on_the_first_batch_is_not_a_failure(conn):
    from workers.ai.base import AIError

    seed(conn)
    emb = FakeEmbeddings()

    def limited(texts):
        emb.calls += 1
        raise AIError("HTTP 429", rate_limited=True)

    emb.embed_documents = limited
    counters, _, _ = run(conn, emb)  # no IndexFailedError
    assert counters["chunks_embedded"] == 0 and counters["embed_rate_limited"] == 1


def test_transcript_document_is_chunked_from_raw_with_start_seconds(conn):
    doc_id = insert_doc(conn, "tr1", "plain concatenated text", kind="youtube_transcript")
    raw = {
        "segments": [
            {"start": 0, "end": 30, "text": "intro words about the exploit"},
            {"start": 30, "end": 60, "text": "more words on the loader"},
            {"start": 75, "end": 120, "text": "second chapter content here"},
        ],
        "chapters": [{"start": 0, "title": "Intro"}, {"start": 70, "title": "Loader"}],
    }
    conn.execute(
        "update public.documents set raw = %s::jsonb where id = %s", (json.dumps(raw), doc_id)
    )
    counters, _, _ = run(conn)
    rows = conn.execute(
        "select ordinal, start_seconds, content from public.chunks "
        "where document_id = %s order by ordinal",
        (doc_id,),
    ).fetchall()
    assert [r[1] for r in rows] == [0, 75]
    assert rows[0][2].startswith("Title tr1 — Intro\n\n") and "loader" in rows[0][2]
    assert rows[1][2].startswith("Title tr1 — Loader\n\n")
    assert counters["docs_chunked"] == 1

    before = chunk_rows(conn)
    counters, stats, emb = run(conn)
    assert chunk_rows(conn) == before and counters["docs_chunked"] == 0
    assert emb.calls == 0 and stats == {"items_seen": 0, "items_upserted": 0}
