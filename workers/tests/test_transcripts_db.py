"""index transcription phase against local Postgres with a fake provider (SPEC008 / T7).

Each test runs in a transaction that is rolled back; documents and usage are cleared inside it
first so the tests do not depend on local data.
"""

import hashlib
from datetime import UTC, datetime

import psycopg
import pytest
from index_fakes import FakeEmbeddings, FakeLLM, FakeTranscripts, good_transcript, insert_doc
from psycopg.types.json import Jsonb

from workers.index.run import IndexFailedError, run_index
from workers.index.transcripts import extract_chapters, minutes_of

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)  # 04:00 of 2026-12-20 in Los Angeles
URL = "https://example.com/{}"


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:
        c.execute("delete from public.documents")  # cascades to chunks and transcripts
        c.execute("delete from public.video_transcripts")
        c.execute("delete from public.ai_daily_usage")
        yield c
        c.rollback()


def video(conn, vid, duration=300, *, live="none", content=None, channel="UC-test", **kw):
    doc_id = insert_doc(conn, vid, content or f"Video {vid}\n\nA PS5 video", **kw)
    raw = {"videoId": vid, "channelId": channel, "liveBroadcastContent": live}
    if duration is not None:
        raw["durationSeconds"] = duration
    conn.execute("update public.documents set raw = %s where id = %s", (Jsonb(raw), doc_id))
    return doc_id


def run(conn, tr, *, now=NOW, sleeps=None, fails=False, emb=None):
    stats = {"items_seen": 0, "items_upserted": 0}
    sleeps = sleeps if sleeps is not None else []
    emb = emb or FakeEmbeddings()
    args = (conn, emb, FakeLLM(), stats, tr)
    if fails:
        with pytest.raises(IndexFailedError):
            run_index(*args, transcript_sleep=sleeps.append, now=now)
        return None
    return run_index(*args, transcript_sleep=sleeps.append, now=now)


def state(conn, vid):
    return conn.execute(
        "select status, reason, attempts, segments, document_id is not null "
        "from public.video_transcripts where video_id = %s",
        (vid,),
    ).fetchone()


def minutes_spent(conn):
    return conn.execute(
        "select coalesce(sum(amount), 0) from public.ai_daily_usage "
        "where kind = 'transcript_minutes'"
    ).fetchone()[0]


def settings(conn, **cols):
    sets = ", ".join(f"{k} = %s" for k in cols)
    conn.execute(f"update public.search_settings set {sets}", tuple(cols.values()))


def age_attempts(conn, hours=6, minutes=1):
    """Move the last attempts back in time, as if the retry wait had passed."""
    conn.execute(
        "update public.video_transcripts "
        "set updated_at = now() - make_interval(hours => %s, mins => %s)",
        (hours, minutes),
    )


# ---- chapters (pure) --------------------------------------------------------------------------


def test_chapters_follow_the_youtube_rules():
    text = "Intro text\n0:00 Intro\n01:30 - Exploit setup\n1:02:03 Payloads\nnot a chapter 5:00"
    assert extract_chapters(text) == [(0, "Intro"), (90, "Exploit setup"), (3723, "Payloads")]


@pytest.mark.parametrize(
    "text",
    [
        "0:00 Only one",
        "0:10 Intro\n1:00 Second",  # first is not 0:00
        "0:00 A\n2:00 B\n1:00 C",  # not ascending
        "No timestamps here",
        "",
    ],
)
def test_not_a_chapter_list(text):
    assert extract_chapters(text) == []


def test_chapter_titles_lose_banned_links():
    out = extract_chapters("0:00 Start\n1:00 Get it https://mega.nz/file/abc now")
    assert "mega.nz" not in out[1][1]


def test_minutes_round_up():
    assert (minutes_of(1), minutes_of(60), minutes_of(61), minutes_of(468)) == (1, 1, 2, 8)


# ---- the happy path (RF2, RF3) ----------------------------------------------------------------


def test_transcript_document_is_created_and_chunked_in_the_same_run(conn):
    content = "Title\n\nIntro\n0:00 Intro\n2:00 Payloads\nhttps://mega.nz/file/x"
    doc_id = video(conn, "v1", 300, content=content, fw=("4.03", "5.50"), src="heuristic")
    conn.execute(
        "update public.documents set status = 'warning', author = 'Chan' where id = %s", (doc_id,)
    )
    tr = FakeTranscripts()
    counters = run(conn, tr)

    assert counters["tr_done"] == 1 and counters["tr_calls"] == 1 and counters["tr_minutes"] == 5
    assert tr.requests == [(URL.format("v1"), 300, [(0, "Intro"), (120, "Payloads")])]
    d = conn.execute(
        "select source_url, title, author, published_at, last_verified_at, firmware_min, "
        "firmware_max, firmware_source, status::text, content, content_hash, raw "
        "from public.documents where source_kind = 'youtube_transcript' and external_id = 'v1'"
    ).fetchone()
    assert d[0] == URL.format("v1") and d[1] == "Title v1" and d[2] == "Chan"
    assert d[3] == datetime(2026, 12, 20, tzinfo=UTC) and d[4] == NOW
    assert (str(d[5]), str(d[6]), d[7], d[8]) == ("4.03", "5.50", "heuristic", "warning")
    assert d[10] == hashlib.sha256(d[9].encode()).hexdigest()
    raw = d[11]
    assert raw["videoId"] == "v1" and raw["channelId"] == "UC-test"
    assert raw["language"] == "en" and raw["model"] == "fake-transcripts"
    assert raw["chapters"] == [{"start": 0, "title": "Intro"}, {"start": 120, "title": "Payloads"}]
    assert len(raw["segments"]) == 10 and raw["segments"][1]["start"] == 30
    assert d[9] == "\n".join(s["text"] for s in raw["segments"])

    assert state(conn, "v1") == ("done", None, 0, 10, True)
    assert minutes_spent(conn) == 5
    # chunked and embedded in the same run, with the start of each chunk, status and firmware
    rows = conn.execute(
        "select c.start_seconds, c.status::text, c.firmware_min, c.embedding is not null "
        "from public.chunks c join public.documents d on d.id = c.document_id "
        "where d.source_kind = 'youtube_transcript' order by c.ordinal"
    ).fetchall()
    assert rows and rows[0][0] == 0 and all(r[3] for r in rows)
    assert all(r[1] == "warning" and str(r[2]) == "4.03" for r in rows)
    assert {r[0] for r in rows} <= set(range(0, 300, 30))


def test_pacing_between_videos_is_proportional_to_the_tokens(conn):
    for i in range(3):
        video(conn, f"v{i}", 120)
    sleeps: list[float] = []
    run(conn, FakeTranscripts(tokens=3000), sleeps=sleeps)  # 4500 tokens per video
    assert sleeps == [pytest.approx(60 * 4500 / 200_000)] * 2  # between videos, not after the last


def test_most_recent_videos_go_first(conn):
    video(conn, "old", 60)
    video(conn, "new", 60)
    conn.execute(
        "update public.documents set published_at = '2026-12-01' where external_id = 'old'"
    )
    tr = FakeTranscripts()
    run(conn, tr)
    assert [r[0].rsplit("/", 1)[-1] for r in tr.requests] == ["new", "old"]


def test_banned_urls_are_removed_from_the_transcript(conn):
    video(conn, "v1", 60)
    text = "download it here https://mega.nz/file/abc and read https://github.com/a/b " + "x " * 30
    run(conn, FakeTranscripts({"v1": good_transcript(60, text=text)}))
    stored = conn.execute(
        "select content, raw::text from public.documents where source_kind = 'youtube_transcript'"
    ).fetchone()
    assert "mega.nz" not in stored[0] and "mega.nz" not in stored[1]
    assert "github.com/a/b" in stored[0]
    assert all("mega.nz" not in c[0] for c in conn.execute("select content from public.chunks"))


# ---- idempotence (CA2) ------------------------------------------------------------------------


def test_second_run_calls_nothing_and_a_new_hash_transcribes_again(conn):
    video(conn, "v1", 120)
    tr = FakeTranscripts()
    run(conn, tr)
    before = conn.execute(
        "select id, updated_at from public.documents where source_kind = 'youtube_transcript'"
    ).fetchone()
    counters = run(conn, tr)
    assert tr.calls == 1 and counters["tr_pending"] == 0 and counters["tr_calls"] == 0
    assert (
        conn.execute(
            "select id, updated_at from public.documents where source_kind = 'youtube_transcript'"
        ).fetchone()
        == before
    )

    new = "Video v1\n\nNow with chapters\n0:00 A\n1:00 B"
    conn.execute(
        "update public.documents set content = %s, content_hash = %s "
        "where source_kind = 'youtube' and external_id = 'v1'",
        (new, hashlib.sha256(new.encode()).hexdigest()),
    )
    counters = run(conn, tr)
    assert tr.calls == 2 and counters["tr_done"] == 1
    assert tr.requests[1][2] == [(0, "A"), (60, "B")]
    assert conn.execute(
        "select count(*) from public.documents where source_kind = 'youtube_transcript'"
    ).fetchone() == (1,)  # updated, not duplicated
    assert minutes_spent(conn) == 4


def test_deprecated_and_unknown_duration_videos_are_not_candidates(conn):
    video(conn, "gone", 60, status="deprecated")
    video(conn, "nodur", None)
    tr = FakeTranscripts()
    counters = run(conn, tr)
    assert tr.calls == 0 and counters["tr_pending"] == 0


# ---- skips (RF2) ------------------------------------------------------------------------------


def test_long_and_live_videos_are_skipped_with_reason(conn):
    settings(conn, transcript_max_video_minutes=10)
    video(conn, "long", 11 * 60)
    video(conn, "live", 60, live="live")
    video(conn, "soon", 60, live="upcoming")
    video(conn, "ok", 10 * 60)
    tr = FakeTranscripts()
    counters = run(conn, tr)
    assert [r[0].rsplit("/", 1)[-1] for r in tr.requests] == ["ok"]
    assert counters["tr_skipped"] == 3 and counters["tr_done"] == 1
    assert state(conn, "long")[:2] == ("skipped", "too_long")
    assert state(conn, "live")[:2] == ("skipped", "live")
    assert state(conn, "soon")[:2] == ("skipped", "live")
    assert minutes_spent(conn) == 10

    again = run(conn, tr)  # nothing pending: skipped ones are not rewritten
    assert again["tr_pending"] == 0 and again["tr_skipped"] == 0 and tr.calls == 1


def test_a_skipped_video_is_transcribed_when_it_no_longer_applies(conn):
    settings(conn, transcript_max_video_minutes=10)
    video(conn, "long", 11 * 60)
    video(conn, "stream", 60, live="live")
    tr = FakeTranscripts()
    run(conn, tr)
    assert tr.calls == 0
    settings(conn, transcript_max_video_minutes=20)
    conn.execute(
        'update public.documents set raw = raw || \'{"liveBroadcastContent": "none"}\' '
        "where external_id = 'stream'"
    )
    counters = run(conn, tr)
    assert counters["tr_done"] == 2 and state(conn, "long")[0] == "done"


def test_a_video_longer_than_the_daily_allowance_can_never_fit_and_is_skipped(conn):
    settings(conn, transcript_max_minutes_per_day=5, transcript_max_video_minutes=90)
    video(conn, "huge", 6 * 60)
    video(conn, "small", 60)
    tr = FakeTranscripts()
    counters = run(conn, tr)
    assert state(conn, "huge")[:2] == ("skipped", "too_long")
    assert counters["tr_done"] == 1 and counters["tr_capped"] == 0


# ---- the daily cap (RF2, RF5) -----------------------------------------------------------------


def test_the_phase_stops_when_the_next_video_does_not_fit_in_the_day(conn):
    settings(conn, transcript_max_minutes_per_day=10)
    for i, hours in enumerate((1, 2, 3)):  # 5 min videos, newest first
        video(conn, f"v{i}", 300)
        conn.execute(
            "update public.documents set published_at = %s where external_id = %s",
            (datetime(2026, 12, 19, 12 - hours, tzinfo=UTC), f"v{i}"),
        )
    tr = FakeTranscripts()
    counters = run(conn, tr)
    assert counters["tr_done"] == 2 and counters["tr_capped"] == 1 and counters["tr_pending"] == 3
    assert minutes_spent(conn) == 10 and tr.calls == 2
    assert state(conn, "v2") is None  # untouched: it continues tomorrow

    later = run(conn, tr)  # same Pacific day: nothing fits
    assert tr.calls == 2 and later["tr_capped"] == 1


def test_the_day_is_counted_in_the_pacific_time_zone(conn):
    settings(conn, transcript_max_minutes_per_day=5)
    video(conn, "v1", 300)
    # 03:00 UTC on the 20th is still the 19th in Los Angeles: yesterday's spending counts.
    conn.execute("insert into public.ai_daily_usage values ('2026-12-19', 'transcript_minutes', 5)")
    early = datetime(2026, 12, 20, 3, 0, tzinfo=UTC)
    tr = FakeTranscripts()
    assert run(conn, tr, now=early)["tr_capped"] == 1 and tr.calls == 0
    # 09:00 UTC is already the 20th in Los Angeles: a new day with a clean allowance.
    later = datetime(2026, 12, 20, 9, 0, tzinfo=UTC)
    counters = run(conn, tr, now=later)
    assert counters["tr_done"] == 1
    assert conn.execute(
        "select day, amount from public.ai_daily_usage where day = '2026-12-20'"
    ).fetchone() == (datetime(2026, 12, 20).date(), 5)


# ---- failures (CA2, CA3) ----------------------------------------------------------------------


def test_a_429_stops_the_phase_without_counting_an_attempt(conn):
    video(conn, "v1", 120)
    video(conn, "v2", 60)
    conn.execute("update public.documents set published_at = '2026-12-01' where external_id = 'v2'")
    tr = FakeTranscripts({"v1": "429"})
    counters = run(conn, tr)  # does not fail the job
    assert counters["tr_rate_limited"] == 1 and counters["tr_failed"] == 0
    assert tr.calls == 1  # v2 was not tried
    assert state(conn, "v1") is None and state(conn, "v2") is None
    assert minutes_spent(conn) == 0
    assert conn.execute(
        "select count(*) from public.documents where source_kind = 'youtube_transcript'"
    ).fetchone() == (0,)


def test_provider_errors_count_attempts_and_stop_at_the_maximum(conn):
    video(conn, "v1", 120)
    tr = FakeTranscripts({"v1": "error"})
    for attempt in (1, 2, 3):
        run(conn, tr, fails=True)  # every request failed: the job fails
        assert state(conn, "v1") == ("failed", "provider_error", attempt, None, False)
        age_attempts(conn)
    assert tr.calls == 3
    counters = run(conn, tr)  # max attempts reached: no new call, no failure
    assert tr.calls == 3 and counters["tr_pending"] == 0
    assert minutes_spent(conn) == 0  # nothing came back

    # A change of the video text starts again from zero attempts.
    conn.execute("update public.documents set content_hash = 'other' where source_kind = 'youtube'")
    run(conn, FakeTranscripts())
    assert state(conn, "v1") == ("done", None, 0, 4, True)


def test_an_invalid_transcript_is_discarded_with_its_reason_and_the_minutes_are_spent(conn):
    video(conn, "v1", 300)
    video(conn, "v2", 300)
    conn.execute("update public.documents set published_at = '2026-12-01' where external_id = 'v2'")
    tr = FakeTranscripts({"v1": "bad"})
    counters = run(conn, tr)  # a partial failure does not fail the job
    assert counters["tr_failed"] == 1 and counters["tr_done"] == 1
    assert state(conn, "v1") == ("failed", "low_coverage", 1, None, False)
    assert conn.execute(
        "select count(*) from public.documents "
        "where source_kind = 'youtube_transcript' and external_id = 'v1'"
    ).fetchone() == (0,)
    assert minutes_spent(conn) == 10  # both videos consumed the quota

    for _ in range(2):
        age_attempts(conn)
        run(conn, tr)
    assert state(conn, "v1")[2] == 3 and tr.calls == 4
    age_attempts(conn)
    run(conn, tr)
    assert tr.calls == 4  # no retry after transcript_max_attempts


@pytest.mark.parametrize("failure", ["error", "bad"])
def test_a_failed_video_waits_before_the_next_attempt(conn, failure):
    video(conn, "v1", 120)
    tr = FakeTranscripts({"v1": failure})
    fails = failure == "error"  # only provider errors make the whole job fail
    run(conn, tr, fails=fails)
    age_attempts(conn, hours=5, minutes=59)
    spent = minutes_spent(conn)
    counters = run(conn, tr)  # still waiting: no call, no failure, no quota
    assert tr.calls == 1 and minutes_spent(conn) == spent
    assert counters["tr_pending"] == 0 and counters["tr_failed"] == 0
    assert state(conn, "v1")[2] == 1

    age_attempts(conn)  # the wait is over (the skipped run did not restart it)
    run(conn, tr, fails=fails)
    assert tr.calls == 2 and state(conn, "v1")[2] == 2


def test_a_new_video_text_does_not_wait(conn):
    video(conn, "v1", 120)
    run(conn, FakeTranscripts({"v1": "error"}), fails=True)
    conn.execute("update public.documents set content_hash = 'other' where source_kind = 'youtube'")
    tr = FakeTranscripts()
    run(conn, tr)
    assert tr.calls == 1 and state(conn, "v1")[0] == "done"


def test_a_failed_retranscription_keeps_the_previous_document(conn):
    video(conn, "v1", 120)
    run(conn, FakeTranscripts())
    conn.execute(
        "update public.documents set content_hash = 'changed' where source_kind = 'youtube'"
    )
    run(conn, FakeTranscripts({"v1": "bad"}))
    assert state(conn, "v1")[:3] == ("failed", "low_coverage", 1)
    assert conn.execute(
        "select count(*) from public.documents where source_kind = 'youtube_transcript'"
    ).fetchone() == (1,)


# ---- the switch (CA13) ------------------------------------------------------------------------


def test_disabled_phase_does_not_call_the_provider(conn):
    settings(conn, transcripts_enabled=False)
    video(conn, "v1", 120)
    tr = FakeTranscripts()
    counters = run(conn, tr)
    assert tr.calls == 0 and counters["tr_pending"] == 0
    assert conn.execute("select count(*) from public.video_transcripts").fetchone() == (0,)


def test_without_provider_the_other_phases_still_run(conn):
    video(conn, "v1", 120)
    counters = run(conn, None)
    assert counters["tr_pending"] == 0 and counters["docs_chunked"] == 1


# ---- embeddings cap and firmware (T8, RF3, CA6) -----------------------------------------------


def seed_chunks(conn, ext_id, n, *, kind):
    """A chunked document of `kind` with `n` one-line chunks (so the chunking phase skips it)."""
    doc_id = insert_doc(conn, ext_id, f"{ext_id} body", kind=kind)
    conn.execute(
        "update public.documents set chunked_hash = content_hash || ':400:60' where id = %s",
        (doc_id,),
    )
    for i in range(n):
        conn.execute(
            "insert into public.chunks (document_id, ordinal, content, token_count) "
            "values (%s, %s, %s, 10)",
            (doc_id, i, f"{ext_id} chunk {i}"),
        )
    return doc_id


def embedded(conn, kind):
    return conn.execute(
        "select count(*) from public.chunks c join public.documents d on d.id = c.document_id "
        "where d.source_kind::text = %s and c.embedding is not null",
        (kind,),
    ).fetchone()[0]


def embeddings_spent(conn):
    return conn.execute(
        "select coalesce(sum(amount), 0) from public.ai_daily_usage "
        "where kind = 'transcript_embeddings'"
    ).fetchone()[0]


def test_transcript_embeddings_are_capped_per_pacific_day(conn):
    settings(conn, transcript_max_embeddings_per_day=5)
    seed_chunks(conn, "tr1", 8, kind="youtube_transcript")
    counters = run(conn, None)
    assert embedded(conn, "youtube_transcript") == 5 and embeddings_spent(conn) == 5
    assert counters["chunks_embedded"] == 5 and counters["embed_tr_capped"] == 3

    run(conn, None)  # same day: nothing more
    assert embedded(conn, "youtube_transcript") == 5 and embeddings_spent(conn) == 5

    next_day = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)
    counters = run(conn, None, now=next_day)
    assert embedded(conn, "youtube_transcript") == 8 and embeddings_spent(conn) == 8
    assert counters["embed_tr_capped"] == 0


def test_other_chunks_are_embedded_first_and_without_the_cap(conn):
    settings(conn, transcript_max_embeddings_per_day=0)
    seed_chunks(conn, "tr1", 4, kind="youtube_transcript")
    seed_chunks(conn, "vid", 3, kind="youtube")
    seed_chunks(conn, "rel", 2, kind="github")
    emb = FakeEmbeddings()
    counters = run(conn, None, emb=emb)
    assert embedded(conn, "youtube") == 3 and embedded(conn, "github") == 2
    assert embedded(conn, "youtube_transcript") == 0 and embeddings_spent(conn) == 0
    assert counters["embed_tr_capped"] == 4
    assert not any("tr1" in t for t in emb.embedded)


def test_transcripts_come_after_everything_else_in_the_same_run(conn):
    seed_chunks(conn, "tr1", 3, kind="youtube_transcript")
    seed_chunks(conn, "vid", 2, kind="youtube")
    emb = FakeEmbeddings()
    run(conn, None, emb=emb)
    assert [t.split()[0] for t in emb.embedded] == ["vid"] * 2 + ["tr1"] * 3


def test_transcripts_disabled_embeds_no_transcript_chunk(conn):
    settings(conn, transcripts_enabled=False)
    seed_chunks(conn, "tr1", 3, kind="youtube_transcript")
    seed_chunks(conn, "vid", 2, kind="youtube")
    counters = run(conn, None)
    assert embedded(conn, "youtube_transcript") == 0 and embedded(conn, "youtube") == 2
    assert embeddings_spent(conn) == 0 and counters["embed_tr_capped"] == 0


def test_firmware_phase_includes_transcript_documents(conn):
    text = "In this video: the exploit works on PS5 firmware 4.03 and 4.50 only."
    insert_doc(conn, "trfw", text, kind="youtube_transcript")
    llm = FakeLLM({"4.03": {"firmware_min": "4.03", "firmware_max": "4.50", "evidence": text}})
    stats = {"items_seen": 0, "items_upserted": 0}
    counters = run_index(conn, FakeEmbeddings(), llm, stats, None, now=NOW)
    assert counters["llm_set"] == 1
    row = conn.execute(
        "select firmware_min, firmware_max, firmware_source from public.documents "
        "where external_id = 'trfw'"
    ).fetchone()
    assert (str(row[0]), str(row[1]), row[2]) == ("4.03", "4.50", "llm")
