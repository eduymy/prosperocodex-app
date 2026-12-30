"""github-discover against local Postgres with a fake GitHub search (SPEC002 / CA9)."""

from datetime import UTC, datetime

import psycopg
import pytest
import respx
from github_fakes import FakeGitHub, search_item

from workers.github.client import GitHubClient
from workers.github.config import parse_config
from workers.github.discover import run_discover

pytestmark = pytest.mark.db
NOW = datetime(2026, 12, 15, tzinfo=UTC)


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:
        yield c
        c.rollback()


CFG = parse_config(
    {
        "tracked": [{"repo": "pc-test/Tracked", "category": "hen"}],
        "ignored": [{"repo": "pc-test/Ignored", "reason": "test"}],
        "discovery": {
            "max_age_days": 180,
            "min_stars": 2,
            "summary_limit": 2,
            "topic_groups": [
                {"name": "hen", "sensitive": False, "topics": ["etahen", "homebrew+ps5"]},
                {"name": "formatos", "sensitive": True, "topics": ["fpkg"]},
            ],
            "text_queries": ["ps5 payload in:name,description"],
        },
    }
)


def run(conn, fake, tmp_path):
    stats = {"items_seen": 0, "items_upserted": 0}
    summary = tmp_path / "summary.md"
    with respx.mock(assert_all_called=False) as router:
        fake.mount(router)
        with GitHubClient("token", sleep=lambda s: None) as client:
            new = run_discover(conn, client, CFG, stats, NOW, str(summary))
    return new, stats, summary.read_text(encoding="utf-8")


def make_fake():
    fake = FakeGitHub([])
    fake.search_results = {
        "topic:etahen": [
            search_item("pc-test/NewHen", stars=50),
            search_item("pc-test/Tracked"),
            search_item("pc-test/Ignored"),
            search_item("pc-test/AForkk", fork=True),
            search_item("pc-test/Stale", pushed="2025-01-01T00:00:00Z"),
        ],
        "topic:fpkg": [search_item("pc-test/PkgTool", stars=5), search_item("pc-test/NewHen")],
        "ps5 payload": [
            search_item("pc-test/NoTopics", stars=3),
            search_item("pc-test/Tiny", stars=1),
        ],
    }
    return fake


def candidates(conn):
    return {
        r[0]: r[1:]
        for r in conn.execute(
            "select full_name, sensitive, state, matched_by from public.github_candidates "
            "where full_name like 'pc-test/%'"
        ).fetchall()
    }


def test_discover_creates_reviewable_candidates(conn, tmp_path):
    fake = make_fake()
    new, stats, summary = run(conn, fake, tmp_path)

    found = candidates(conn)
    assert set(found) == {"pc-test/NewHen", "pc-test/PkgTool", "pc-test/NoTopics"}
    assert found["pc-test/NewHen"][0] is True  # also found by a sensitive group
    assert set(found["pc-test/NewHen"][2]) == {"topic:etahen", "topic:fpkg"}
    assert found["pc-test/NoTopics"][0] is False
    # SPEC030 / D2: from 50 stars to the queue, the rest on hold.
    assert {name: v[1] for name, v in found.items()} == {
        "pc-test/NewHen": "pending",
        "pc-test/PkgTool": "held",
        "pc-test/NoTopics": "held",
    }
    assert "En la cola: 1 · En espera: 2" in summary
    assert stats == {"items_seen": 3, "items_upserted": 3}

    # Queries: one per topic, combined topics, common filters
    assert any(q.startswith("topic:homebrew topic:ps5 ") for q in fake.search_queries)
    assert all("fork:false" in q and "pushed:>=2026-06-18" in q for q in fake.search_queries)
    assert all("stars:>=2" in q for q in fake.search_queries)

    # Summary: sensitive first, limited to summary_limit, never ingests documents
    assert summary.index("pc-test/NewHen") < summary.index("pc-test/PkgTool")
    assert "pc-test/NoTopics" not in summary
    assert "1 candidatos más" in summary
    assert "sensible" in summary
    assert (
        conn.execute(
            "select count(*) from public.documents where external_id like 'pc-test/%'"
        ).fetchone()[0]
        == 0
    )


def test_rerun_reports_no_new_and_reflects_yaml_decisions(conn, tmp_path):
    run(conn, make_fake(), tmp_path)
    conn.execute(
        "insert into public.github_candidates (full_name) values ('pc-test/Tracked'), "
        "('pc-test/Ignored')"
    )
    new, stats, summary = run(conn, make_fake(), tmp_path / ".." / tmp_path.name)
    assert new == []
    assert "No hay candidatos nuevos" in summary
    found = candidates(conn)
    assert found["pc-test/Tracked"][1] == "approved"
    assert found["pc-test/Ignored"][1] == "ignored"
