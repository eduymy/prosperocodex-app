"""index job chunking phase against local Postgres with a fake LLM (SPEC007 T6, SPEC009 T12).

Each test runs in a transaction that is rolled back; documents are cleared inside it first so
the tests do not depend on local data.
"""

import hashlib
import json

import psycopg
import pytest
from index_fakes import FakeLLM, insert_doc

from workers import db
from workers.index.run import IndexFailedError, run_index

pytestmark = pytest.mark.db


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:
        c.execute("delete from public.documents")  # cascades to chunks
        c.execute("delete from public.alerts")  # no sentences to write (SPEC035)
        yield c
        c.rollback()


def run(conn, llm=None):
    stats = {"items_seen": 0, "items_upserted": 0}
    llm = llm or FakeLLM()
    counters = run_index(conn, llm, stats)
    return counters, stats, llm


def chunk_rows(conn):
    return conn.execute(
        "select c.id, d.external_id, c.ordinal, c.embedding is not null, c.embedding_model "
        "from public.chunks c join public.documents d on d.id = c.document_id "
        "order by d.external_id, c.ordinal"
    ).fetchall()


def seed(conn, n=3):
    for i in range(n):
        insert_doc(conn, f"v{i}", f"Video {i} about the exploit {i}")


def change_content(conn, external_id, content):
    conn.execute(
        "update public.documents set content = %s, content_hash = %s where external_id = %s",
        (content, hashlib.sha256(content.encode()).hexdigest(), external_id),
    )


def store_old_embeddings(conn):
    """Vectors as the previous version of the job left them."""
    vector = "[" + ",".join(["0"] * 767 + ["1"]) + "]"
    conn.execute(
        "update public.chunks set embedding = %s::extensions.vector, embedding_model = 'old'",
        (vector,),
    )


def test_first_run_chunks_without_embeddings(conn):
    seed(conn)
    counters, stats, _ = run(conn)
    rows = chunk_rows(conn)
    assert len(rows) == 3
    assert all(not r[3] and r[4] is None for r in rows)
    assert counters["docs_chunked"] == 3 and counters["chunks_created"] == 3
    assert stats == {"items_seen": 3, "items_upserted": 3}
    assert conn.execute(
        "select count(*) from public.documents "
        "where chunked_hash is distinct from content_hash || ':400:60'"
    ).fetchone() == (0,)


def test_chunk_without_embedding_is_found_by_the_search(conn):
    insert_doc(conn, "find", "Notes about the zorblaxian loader")
    run(conn)
    search = "select source_url, vector_rank from public.search_sources('zorblaxian')"
    assert conn.execute(search).fetchall() == [("https://example.com/find", None)]
    # A changed text is searchable again after the next run.
    change_content(conn, "find", "Notes about the quuxalite loader")
    run(conn)
    assert conn.execute("select source_url from public.search_sources('quuxalite')").fetchall() == [
        ("https://example.com/find",)
    ]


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
    counters, stats, _ = run(conn)
    assert chunk_rows(conn) == before  # same ids: nothing deleted or recreated
    assert counters["docs_pending"] == 0 and counters["docs_chunked"] == 0
    assert stats == {"items_seen": 0, "items_upserted": 0}


def test_changed_document_loses_its_old_embedding_and_the_others_keep_it(conn):
    seed(conn)
    run(conn)
    store_old_embeddings(conn)
    before = {r[1]: r[0] for r in chunk_rows(conn)}
    change_content(conn, "v1", "Completely new text")
    counters, _, _ = run(conn)
    after = {r[1]: r for r in chunk_rows(conn)}
    assert counters["docs_chunked"] == 1
    assert after["v1"][0] != before["v1"] and after["v1"][3:] == (False, None)
    for kept in ("v0", "v2"):
        assert after[kept][0] == before[kept] and after[kept][3:] == (True, "old")


def test_chunk_settings_change_rechunks_everything(conn):
    seed(conn)
    run(conn)
    conn.execute("update public.search_settings set chunk_max_tokens = 300")
    counters, _, _ = run(conn)
    assert counters["docs_chunked"] == 3
    counters, _, _ = run(conn)
    assert counters["docs_chunked"] == 0


def test_deprecated_documents_are_not_chunked(conn):
    insert_doc(conn, "old", "Old video", status="deprecated")
    insert_doc(conn, "new", "New video")
    run(conn)
    assert [r[1] for r in chunk_rows(conn)] == ["new"]


def test_empty_document_gets_no_chunks_but_is_marked(conn):
    insert_doc(conn, "empty", "   ")
    counters, _, _ = run(conn)
    assert chunk_rows(conn) == []
    assert counters["docs_chunked"] == 1
    run(conn)
    assert conn.execute(
        "select chunked_hash = content_hash || ':400:60' from public.documents"
    ).fetchone() == (True,)


def test_banned_urls_never_reach_chunks(conn):
    insert_doc(
        conn, "legal", "Tool at https://github.com/x/y and files at https://nopaystation.com/p"
    )
    run(conn)
    content = conn.execute("select content from public.chunks").fetchone()[0]
    assert "github.com/x/y" in content and "nopaystation" not in content


def test_run_is_recorded_in_ingestion_runs(conn):
    seed(conn)
    with db.tracked_run(conn, "index-test", lambda t: t) as stats:
        run_index(conn, FakeLLM(), stats)
    row = conn.execute(
        "select status, items_seen, items_upserted from public.ingestion_runs "
        "where job = 'index-test' order by started_at desc limit 1"
    ).fetchone()
    assert row == ("success", 3, 3)


def test_failed_run_is_recorded_as_error_without_losing_chunks(conn):
    insert_doc(conn, "fwx", "The exploit works on PS5 firmware 4.03 only.")
    with (
        pytest.raises(IndexFailedError),
        db.tracked_run(conn, "index-test", lambda t: t) as stats,
    ):
        run_index(conn, FakeLLM(fail=True), stats)
    row = conn.execute(
        "select status, error from public.ingestion_runs where job = 'index-test' "
        "order by started_at desc limit 1"
    ).fetchone()
    assert row[0] == "error" and "LLM firmware" in row[1]
    assert len(chunk_rows(conn)) == 1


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
    counters, stats, _ = run(conn)
    assert chunk_rows(conn) == before and counters["docs_chunked"] == 0
    assert stats == {"items_seen": 0, "items_upserted": 0}
