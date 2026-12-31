"""SPEC035 / RF2 (CA2): the summaries phase and the subjects written by alerts-build, against the
local Postgres with a fake LLM. Rolled back after each test."""

from datetime import timedelta

import psycopg
import pytest
from index_fakes import NOW, FakeLLM, insert_doc

from workers.ai.base import AIError
from workers.alerts.build import run_alerts_build
from workers.index import summaries
from workers.index.run import IndexFailedError, run_index

pytestmark = pytest.mark.db

GOOD = "Herramienta para cargar software casero en la consola."


class SummaryLLM(FakeLLM):
    """Answers the sentence prompts; `error` is raised instead when set."""

    def __init__(self, summary=GOOD, error: AIError | None = None):
        super().__init__()
        self.summary, self.error = summary, error

    def generate_json(self, prompt, schema):
        if "summary" not in schema["properties"]:
            return super().generate_json(prompt, schema)
        self.calls += 1
        self.prompts.append(prompt)
        if self.error:
            raise self.error
        return {"summary": self.summary}


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:
        for table in ("alerts", "alert_summaries", "documents", "catalog_apps"):
            c.execute(f"delete from public.{table}")
        c.execute("delete from public.ai_daily_usage where kind = %s", (summaries.USAGE_KIND,))
        c.execute("update public.alert_types set enabled = true where type in ('release', 'video')")
        yield c
        c.rollback()


def add_repo(conn, full="sum35/tool", description="A payload loader for the console"):
    conn.execute(
        "insert into public.github_repos (full_name, category, description, tracked) "
        "values (%s, 'payload', %s, true)",
        (full, description),
    )


def add_alert(conn, dedupe, kind, key, *, hours=1, type_="release", hidden=False, active=True):
    origin = {"repo": "github", "app": "catalog", "video": "youtube", None: "radar"}[kind]
    conn.execute(
        "insert into public.alerts (dedupe_key, type, origin, title, source_name, source_url, "
        "published_at, expires_at, subject_kind, subject_key, hidden, active) "
        "values (%s, %s, %s, 't', 's', 'https://example.org/a', %s, %s, %s, %s, %s, %s)",
        (
            dedupe,
            type_,
            origin,
            NOW - timedelta(hours=hours),
            NOW + timedelta(days=30),
            kind,
            key,
            hidden,
            active,
        ),
    )


def add_video(conn, vid, description="We look at a new payload for the console"):
    insert_doc(conn, vid, f"Title {vid}\n\n{description}")


def run(conn, llm, *, hours=0, sleeps=None):
    stats = {"items_seen": 0, "items_upserted": 0}
    sleeps = [] if sleeps is None else sleeps
    counters = run_index(
        conn, llm, stats, now=NOW + timedelta(hours=hours), transcript_sleep=sleeps.append
    )
    return counters, stats


def row(conn, key):
    return conn.execute(
        "select ai_text, manual_text, source_hash is not null from public.alert_summaries "
        "where subject_key = %s",
        (key,),
    ).fetchone()


def test_one_request_per_subject_and_none_when_the_text_does_not_change(conn):
    add_repo(conn)
    for i in range(3):
        add_alert(conn, f"r{i}", "repo", "sum35/tool")
    add_video(conn, "v1")
    add_alert(conn, "video:v1", "video", "v1", hours=2, type_="video")
    add_alert(conn, "radar", None, None)
    llm, sleeps = SummaryLLM(), []

    counters, stats = run(conn, llm, sleeps=sleeps)
    assert counters["sum_calls"] == 2 and counters["sum_set"] == 2
    assert row(conn, "sum35/tool") == (GOOD, None, True)
    assert row(conn, "v1") == (GOOD, None, True)
    assert "payload loader" in llm.prompts[0]  # most recent alert first
    assert sleeps == [summaries.CALL_PAUSE]
    assert stats["items_upserted"] >= 2

    counters, _ = run(conn, llm, hours=24 * 8)
    assert counters["sum_calls"] == 0 and counters["sum_pending"] == 0


def test_app_and_transcript_texts(conn):
    conn.execute(
        "insert into public.catalog_sources (id, kind, name, repo, path, review_note) values "
        "('sum35-src', 'prosperostore', 's', 'a/b', 'apps', 't')"
    )
    conn.execute(
        "insert into public.catalog_apps (source_id, app_key, name, category, description) "
        "values ('sum35-src', 'APP:1', 'My App', 'Utility', 'Manages your save files')"
    )
    add_alert(conn, "a", "app", "sum35-src:APP:1")
    add_video(conn, "v1", "")
    add_alert(conn, "video:v1", "video", "v1", hours=2, type_="video")
    llm = SummaryLLM()
    counters, _ = run(conn, llm)
    assert counters["sum_calls"] == 1  # the video has only a title so far
    assert "My App" in llm.prompts[0] and "Manages your save files" in llm.prompts[0]

    insert_doc(conn, "v1", "today we explain how the new payload works", kind="youtube_transcript")
    counters, _ = run(conn, llm)
    assert counters["sum_calls"] == 1 and "how the new payload works" in llm.prompts[-1]


def test_changed_text_is_asked_again_and_repos_wait_a_week(conn):
    add_repo(conn)
    add_alert(conn, "r", "repo", "sum35/tool")
    add_video(conn, "v1")
    add_alert(conn, "video:v1", "video", "v1", type_="video")
    llm = SummaryLLM()
    run(conn, llm)
    conn.execute("update public.github_repos set description = 'Now it is a file manager'")
    conn.execute("update public.documents set content = 'Title v1\n\nA different description'")

    counters, _ = run(conn, llm, hours=1)
    assert counters["sum_calls"] == 1 and "A different description" in llm.prompts[-1]
    counters, _ = run(conn, llm, hours=24 * 7)
    assert counters["sum_calls"] == 1 and "file manager" in llm.prompts[-1]


def test_manual_text_is_neither_asked_nor_changed(conn):
    add_repo(conn)
    add_alert(conn, "r", "repo", "sum35/tool")
    conn.execute(
        "insert into public.alert_summaries (kind, subject_key, manual_text) "
        "values ('repo', 'sum35/tool', 'Escrita a mano.')"
    )
    llm = SummaryLLM()
    counters, _ = run(conn, llm)
    assert llm.calls == 0 and counters["sum_pending"] == 0
    assert row(conn, "sum35/tool") == (None, "Escrita a mano.", False)


@pytest.mark.parametrize(
    "extra",
    [{"hidden": True}, {"active": False}, {"type_": "dns"}],
    ids=["hidden", "inactive", "disabled type"],
)
def test_only_alerts_on_show_are_asked(conn, extra):
    conn.execute("update public.alert_types set enabled = false where type = 'dns'")
    add_repo(conn)
    add_alert(conn, "r", "repo", "sum35/tool", **extra)
    llm = SummaryLLM()
    run(conn, llm)
    assert llm.calls == 0


def test_expired_alerts_are_not_asked(conn):
    add_repo(conn)
    add_alert(conn, "r", "repo", "sum35/tool")
    llm = SummaryLLM()
    run(conn, llm, hours=24 * 31)
    assert llm.calls == 0


def test_an_invalid_answer_is_not_repeated_and_keeps_the_previous_sentence(conn):
    add_video(conn, "v1")
    add_alert(conn, "video:v1", "video", "v1", type_="video")
    llm = SummaryLLM("Visita https://example.org ahora mismo.")
    counters, _ = run(conn, llm)
    assert counters["sum_discarded"] == 1 and row(conn, "v1") == (None, None, True)
    run(conn, llm)
    assert llm.calls == 1

    llm.summary = GOOD
    conn.execute("update public.documents set content = 'Title v1\n\nSecond description'")
    run(conn, llm)
    llm.summary = None
    conn.execute("update public.documents set content = 'Title v1\n\nThird description'")
    run(conn, llm)
    assert llm.calls == 3 and row(conn, "v1")[0] == GOOD


def test_quota_exhausted_stops_the_phase_without_failing_the_job(conn):
    for vid in ("v1", "v2"):
        add_video(conn, vid)
        add_alert(conn, f"video:{vid}", "video", vid, type_="video")
    llm = SummaryLLM(error=AIError("quota", rate_limited=True))
    counters, _ = run(conn, llm)
    assert llm.calls == 1 and counters["sum_rate_limited"] == 1
    assert conn.execute("select count(*) from public.alert_summaries").fetchone()[0] == 0
    llm.error = None
    counters, _ = run(conn, llm)
    assert counters["sum_set"] == 2


def test_failed_requests_wait_and_only_a_full_failure_fails_the_job(conn):
    add_video(conn, "v1")
    add_alert(conn, "video:v1", "video", "v1", type_="video")
    llm = SummaryLLM(error=AIError("blocked"))
    run(conn, llm)  # one failure is not a failed job
    run(conn, llm, hours=1)
    assert llm.calls == 1
    llm.error = None
    run(conn, llm, hours=7)
    assert row(conn, "v1") == (GOOD, None, True)

    for i in range(3):
        add_video(conn, f"f{i}")
        add_alert(conn, f"video:f{i}", "video", f"f{i}", type_="video")
    with pytest.raises(IndexFailedError):
        run(conn, SummaryLLM(error=AIError("boom")), hours=7)
    # the earlier phases are kept
    assert conn.execute("select count(*) from public.chunks").fetchone()[0] > 0


def test_daily_limit(conn, monkeypatch):
    monkeypatch.setattr(summaries, "MAX_CALLS_PER_DAY", 3)
    for i in range(6):
        add_video(conn, f"v{i}")
        add_alert(conn, f"video:v{i}", "video", f"v{i}", type_="video", hours=i)
    llm = SummaryLLM()
    assert run(conn, llm)[0]["sum_calls"] == 3
    assert [row(conn, f"v{i}") is not None for i in range(6)] == [True] * 3 + [False] * 3
    assert run(conn, llm, hours=1)[0]["sum_calls"] == 0
    assert run(conn, llm, hours=24)[0]["sum_calls"] == 3
    (amount,) = conn.execute(
        "select sum(amount) from public.ai_daily_usage where kind = %s", (summaries.USAGE_KIND,)
    ).fetchone()
    assert amount == 6


def test_alerts_build_writes_the_subjects_also_in_existing_alerts(conn):
    conn.execute("update public.github_repos set tracked = false")
    add_repo(conn, "Sum35/Tool")
    insert_doc(conn, "sum35/tool:release:v1", "notes", kind="github")
    conn.execute(
        "update public.github_repos set archived = true, pushed_at = %s "
        "where full_name = 'Sum35/Tool'",
        (NOW,),
    )
    insert_doc(conn, "vid1", "PS5 jailbreak news")
    conn.execute(
        "update public.documents set title = 'PS5 jailbreak news' where external_id = 'vid1'"
    )
    now = NOW + timedelta(hours=1)
    run_alerts_build(conn, {}, now)
    subjects = "select dedupe_key, subject_kind, subject_key from public.alerts"
    got = {d: (k, s) for d, k, s in conn.execute(subjects).fetchall()}
    assert got["release:sum35/tool:release:v1"] == ("repo", "sum35/tool")
    assert got["archived:sum35/tool"] == ("repo", "sum35/tool")
    assert got["video:vid1"] == ("video", "vid1")
    assert all(v == (None, None) for d, v in got.items() if d.startswith(("firmware", "patched")))

    conn.execute("update public.alerts set subject_kind = null, subject_key = null")
    stats = {}
    run_alerts_build(conn, stats, now)
    assert {d: (k, s) for d, k, s in conn.execute(subjects).fetchall()} == got
    assert stats["items_upserted"] == sum(1 for v in got.values() if v[0])
    run_alerts_build(conn, stats, now)
    assert stats["items_upserted"] == 0
