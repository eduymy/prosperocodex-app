"""LLM firmware estimation (SPEC007 T7 / CA11) with a fake LLM, plus the upserts that must
let the heuristic win and never touch manual ranges."""

import hashlib
from collections import Counter
from datetime import timedelta
from decimal import Decimal

import psycopg
import pytest
from index_fakes import NOW, FakeLLM, insert_doc

from workers.alerts.store import upsert_document
from workers.index import firmware_llm
from workers.index.firmware_llm import infer_pending_firmware, validate_answer
from workers.index.run import IndexFailedError, run_index

pytestmark = pytest.mark.db

TEXT = "This exploit is stable.\nWorks on PS5 firmware 7.61 and below, tested on a console."
ANSWER = {"firmware_min": None, "firmware_max": "7.61", "evidence": "works on ps5 firmware 7.61"}


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:
        c.execute("delete from public.documents")
        c.execute("delete from public.alerts")  # no sentences to write (SPEC035)
        yield c
        c.rollback()


def run(conn, llm):
    stats = {"items_seen": 0, "items_upserted": 0}
    return run_index(conn, llm, stats), stats


def doc(conn, external_id):
    return conn.execute(
        "select firmware_min, firmware_max, firmware_source, "
        "coalesce(llm_checked_hash = content_hash, false) "
        "from public.documents where external_id = %s",
        (external_id,),
    ).fetchone()


# ---- validation (pure) ------------------------------------------------------------------------


@pytest.mark.parametrize(
    "answer",
    [
        None,
        "text",
        {"firmware_min": None, "firmware_max": None, "evidence": ""},
        {"firmware_min": "7.61", "firmware_max": None, "evidence": "not in the text"},
        {"firmware_min": "7.61", "firmware_max": None, "evidence": ""},
        {"firmware_min": "99.00", "firmware_max": None, "evidence": "PS5 firmware 7.61"},
        {"firmware_min": "0.50", "firmware_max": None, "evidence": "PS5 firmware 7.61"},
        {"firmware_min": "9.00", "firmware_max": "7.61", "evidence": "PS5 firmware 7.61"},
        {"firmware_min": "abc", "firmware_max": None, "evidence": "PS5 firmware 7.61"},
        {"firmware_min": 7.61, "firmware_max": None, "evidence": "PS5 firmware 7.61"},
    ],
)
def test_untrustworthy_answers_are_discarded(answer):
    assert validate_answer(answer, TEXT) is None


def test_valid_answer_ignores_case_and_whitespace_and_normalizes():
    answer = {"firmware_min": "4.3", "firmware_max": "v7.61", "evidence": "WORKS on  PS5\nfirmware"}
    assert validate_answer(answer, TEXT) == (Decimal("4.30"), Decimal("7.61"))
    open_ended = {"firmware_min": "7.61", "firmware_max": None, "evidence": "7.61 and below"}
    assert validate_answer(open_ended, TEXT) == (Decimal("7.61"), None)


# ---- daily limit (SPEC030 / RNF2) --------------------------------------------------------------


def test_the_daily_limit_spreads_many_documents_over_several_days(conn, monkeypatch):
    monkeypatch.setattr(firmware_llm, "MAX_CALLS_PER_DAY", 3)
    conn.execute("delete from public.ai_daily_usage where kind = %s", (firmware_llm.USAGE_KIND,))
    conn.execute("update public.search_settings set llm_firmware_max_calls_per_run = 2")
    for i in range(6):
        insert_doc(conn, f"d{i}", f"{TEXT} {i}")
    llm = FakeLLM({"firmware 7.61": ANSWER})

    done = []
    for hours in (0, 1, 2, 24):
        counters = run_index(
            conn, llm, {"items_seen": 0, "items_upserted": 0}, now=NOW + timedelta(hours=hours)
        )
        done.append(counters["llm_calls"])
    assert done == [2, 1, 0, 2]


# ---- phase 3 ----------------------------------------------------------------------------------


def test_valid_answer_is_saved_as_llm_and_propagated_to_chunks(conn):
    insert_doc(conn, "a", TEXT)
    llm = FakeLLM({"firmware 7.61": ANSWER})
    counters, _ = run(conn, llm)
    assert doc(conn, "a") == (None, Decimal("7.61"), "llm", True)
    assert counters["llm_set"] == 1
    # phase 1 ran first: the chunk picks the range up through the trigger
    assert conn.execute("select firmware_min, firmware_max from public.chunks").fetchone() == (
        None,
        Decimal("7.61"),
    )
    prompt = llm.prompts[0]
    assert "PS5" in prompt and "PS4" in prompt and "null" in prompt and TEXT in prompt


def test_null_or_invalid_answer_only_marks_the_hash(conn):
    insert_doc(conn, "nullans", TEXT)
    insert_doc(conn, "noevidence", TEXT + " more")
    llm = FakeLLM(
        {
            "more": {"firmware_min": "7.61", "firmware_max": None, "evidence": "made up"},
        }
    )
    counters, _ = run(conn, llm)
    assert doc(conn, "nullans") == (None, None, None, True)
    assert doc(conn, "noevidence") == (None, None, None, True)
    assert counters["llm_discarded"] == 2 and counters["llm_set"] == 0


def test_same_hash_is_not_asked_twice_and_changed_content_is(conn):
    insert_doc(conn, "a", TEXT)
    llm = FakeLLM()
    run(conn, llm)
    run(conn, llm)
    assert llm.calls == 1
    new = TEXT + " Updated notes."
    conn.execute(
        "update public.documents set content = %s, content_hash = %s",
        (new, hashlib.sha256(new.encode()).hexdigest()),
    )
    run(conn, llm)
    assert llm.calls == 2


def test_only_null_null_without_source_of_github_or_youtube_are_asked(conn):
    insert_doc(conn, "manual", TEXT, fw=("1.00", "2.00"), src="manual")
    insert_doc(conn, "heur", TEXT, fw=("4.03", "5.50"), src="heuristic")
    insert_doc(conn, "marked", TEXT, src="manual")  # source set even without a range
    insert_doc(conn, "other-kind", TEXT, kind="manual")
    insert_doc(conn, "nohint", "A video about homebrew themes with version 2.5")
    insert_doc(conn, "noversion", "PS5 firmware news with no numbers")
    insert_doc(conn, "yes", TEXT, kind="github")
    llm = FakeLLM({"firmware 7.61": ANSWER})
    run(conn, llm)
    assert llm.calls == 1
    assert doc(conn, "yes")[2] == "llm"
    assert doc(conn, "manual")[:3] == (Decimal("1.00"), Decimal("2.00"), "manual")
    assert doc(conn, "heur")[:3] == (Decimal("4.03"), Decimal("5.50"), "heuristic")


def test_call_budget(conn):
    conn.execute("update public.search_settings set llm_firmware_max_calls_per_run = 2")
    for i in range(5):
        insert_doc(conn, f"d{i}", TEXT + f" {i}")
    llm = FakeLLM()
    run(conn, llm)
    assert llm.calls == 2
    run(conn, llm)  # continues with the remaining ones
    assert llm.calls == 4


def test_llm_failure_is_retried_next_time(conn):
    insert_doc(conn, "a", TEXT)
    insert_doc(conn, "b", TEXT + " b")
    llm = FakeLLM({"firmware 7.61": ANSWER}, fail=True)
    with pytest.raises(IndexFailedError):
        run(conn, llm)
    assert doc(conn, "a")[3] is False
    llm.fail = False
    run(conn, llm)
    assert doc(conn, "a")[3] is True


def test_failed_documents_go_behind_the_others(conn):
    insert_doc(conn, "bad", TEXT)
    llm = FakeLLM(fail=True)
    with pytest.raises(IndexFailedError):
        run(conn, llm)
    insert_doc(conn, "good", TEXT + " good")
    conn.execute(
        "update public.documents set published_at = now() - interval '1 year' "
        "where external_id like '%%good'"
    )
    llm = FakeLLM()
    counters = Counter()
    infer_pending_firmware(conn, llm, 1, counters)
    assert doc(conn, "good")[3] is True
    assert doc(conn, "bad")[3] is False


def test_llm_ranges_do_not_become_firmware_signals(conn):
    run_signals = "select count(*) from public.firmware_signals"
    before = conn.execute(run_signals).fetchone()[0]
    insert_doc(conn, "rel", TEXT, kind="github", src="llm", fw=("99.00", None))
    assert conn.execute(run_signals).fetchone()[0] == before


# ---- upserts: the heuristic wins, manual is never touched ------------------------------------


def upsert(conn, content, ext="u1"):
    return upsert_document(
        conn,
        source_kind="youtube",
        external_id=ext,
        source_url="https://example.com/x",
        title="t",
        author=None,
        content=content,
        published_at=NOW,
        raw={},
        now=NOW,
        other_platform_terms=(),
        ps5_terms=("ps5",),
    )


def set_source(conn, source, fw=(None, None)):
    conn.execute(
        "update public.documents set firmware_source = %s, firmware_min = %s, firmware_max = %s "
        "where external_id = 'u1'",
        (source, *fw),
    )


def test_upsert_heuristic_replaces_llm_range(conn):
    upsert(conn, "Nothing here")
    set_source(conn, "llm", (None, "7.61"))
    upsert(conn, "Now PS5 FW 4.03-5.50 is supported")
    assert doc(conn, "u1")[:3] == (Decimal("4.03"), Decimal("5.50"), "heuristic")


def test_upsert_drops_stale_llm_range_when_heuristic_finds_nothing(conn):
    upsert(conn, "Nothing here")
    set_source(conn, "llm", (None, "7.61"))
    upsert(conn, "A rewritten description without versions")
    assert doc(conn, "u1")[:3] == (None, None, None)
    assert doc(conn, "u1")[3] is False  # llm_checked_hash no longer matches: asked again


def test_upsert_never_touches_manual(conn):
    upsert(conn, "Nothing here")
    set_source(conn, "manual", ("1.00", "2.00"))
    upsert(conn, "Now PS5 FW 4.03-5.50 is supported")
    assert doc(conn, "u1")[:3] == (Decimal("1.00"), Decimal("2.00"), "manual")


def test_upsert_keeps_llm_range_when_content_is_unchanged(conn):
    upsert(conn, "Nothing here")
    set_source(conn, "llm", (None, "7.61"))
    assert upsert(conn, "Nothing here") is False
    assert doc(conn, "u1")[:3] == (None, Decimal("7.61"), "llm")
