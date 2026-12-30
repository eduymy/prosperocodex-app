"""SPEC030 / T3: automatic following and the candidate queue (CA1, CA2), against local Postgres.

Each test is rolled back. The queue rules apply to every candidate, so assertions only look at the
`sq-test/` ones.
"""

from datetime import UTC, datetime, timedelta

import psycopg
import pytest
import respx
from github_fakes import FakeGitHub, FakeRepo

from workers import candidates
from workers.catalogs.sync import run_catalog_sync
from workers.github.client import GitHubClient, GitHubError
from workers.jobs.alerts import known_repos

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 30, 12, 0, tzinfo=UTC)


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:  # autocommit off: everything is rolled back
        c.execute("update public.catalog_sources set enabled = false")
        c.execute("update public.github_discovery_settings set queue_min_stars = 50")
        # Only the candidates of the test are completed.
        c.execute("update public.github_candidates set metrics_checked_at = %s", (NOW,))
        c.execute(
            "insert into public.catalog_sources (id, kind, name, repo, path, review_note) "
            "values ('sq-test', 'prosperostore', 'T', 'sq-test/catalog', 'apps', 't')"
        )
        yield c
        c.rollback()


def app(conn, key, repo, category="utilities", description="a tool"):
    conn.execute(
        "insert into public.catalog_apps (source_id, app_key, name, category, description, "
        "source_repo, raw) values ('sq-test', %s, %s, %s, %s, %s, '{}')",
        (key, key, category, description, f"https://github.com/{repo}"),
    )


def candidate(conn, name, **values):
    values = {"full_name": name, **values}
    columns = ", ".join(values)
    marks = ", ".join(["%s"] * len(values))
    conn.execute(
        f"insert into public.github_candidates ({columns}) values ({marks})", list(values.values())
    )


def states(conn):
    return {
        row[0]: row[1:]
        for row in conn.execute(
            "select full_name, state, held_reason, stars from public.github_candidates "
            "where full_name like 'sq-test/%'"
        ).fetchall()
    }


def repos(conn):
    return {
        row[0]: row[1:]
        for row in conn.execute(
            "select full_name, category, tracked, origin from public.github_repos "
            "where full_name like 'sq-test/%'"
        ).fetchall()
    }


class UnchangedCatalog:
    """The catalog commit is the one already read."""

    def __init__(self, fake: FakeGitHub, client: GitHubClient):
        self.client, self.calls = client, 0

    def get(self, path, params=None):
        return {"sha": "c1"}

    def graphql(self, query, variables=None):
        return self.client.graphql(query, variables)


def github(fake, action):
    with respx.mock(assert_all_called=False) as router:
        routes = fake.mount(router)
        with GitHubClient("token", sleep=lambda s: None) as client:
            return action(client), routes


def sync_catalog(conn, fake, now=NOW):
    conn.execute("update public.catalog_sources set last_sha = 'c1' where id = 'sq-test'")
    conn.execute("update public.catalog_sources set enabled = true where id = 'sq-test'")
    github(
        fake,
        lambda client: run_catalog_sync(
            conn, UnchangedCatalog(fake, client), None, {}, frozenset(), now
        ),
    )


def test_catalog_sync_follows_queues_and_respects_decisions(conn, caplog):
    app(conn, "PORT", "sq-test/port", "console-ports")
    app(conn, "SHOP", "sq-test/shop", "store")
    app(conn, "DEB", "sq-test/deb", description="A Real-Debrid downloader")
    app(conn, "NO", "sq-test/no")
    candidate(conn, "sq-test/no", state="ignored")
    caplog.set_level("INFO")

    sync_catalog(conn, FakeGitHub([]))

    assert repos(conn) == {"sq-test/port": ("games", True, "catalog")}  # CA1
    found = states(conn)
    assert found["sq-test/shop"][0] == found["sq-test/deb"][0] == "pending"
    assert found["sq-test/no"][0] == "ignored"
    assert "catalog following: 1 followed, 2 sensitive to the queue, 0 lures on hold" in caplog.text


def test_held_candidates_are_completed_and_the_rules_applied(conn, caplog):
    for name in ("s49", "s50", "lure", "gone"):
        candidate(conn, f"sq-test/{name}")
    fake = FakeGitHub(
        [
            FakeRepo("sq-test/s49", stars=49),
            FakeRepo("sq-test/s50", stars=50),
            FakeRepo("sq-test/lure", stars=900),
        ]
    )
    original = fake._graphql

    def with_lure(request):
        response = original(request)
        text = response.text.replace(
            "sq-test/lure description", "jailbreak pre-configured environment"
        )
        return type(response)(200, content=text.encode())

    fake._graphql = with_lure
    caplog.set_level("INFO")
    sync_catalog(conn, fake)

    assert states(conn) == {  # CA2
        "sq-test/s49": ("held", "stars", 49),
        "sq-test/s50": ("pending", None, 50),
        "sq-test/lure": ("held", "lure", 900),
        "sq-test/gone": ("held", "unknown", None),
    }
    assert "3 completed, 1 not found" in caplog.text

    # Not found: never again. Few stars: again after a week, and in if it got there.
    _, routes = github(fake, lambda gh: candidates.complete_candidates(conn, gh, NOW))
    assert routes["graphql"].call_count == 0
    fake.repos["sq-test/s49"].stars = 50
    later = NOW + timedelta(days=8)
    conn.execute(
        "update public.github_candidates set metrics_checked_at = %s "
        "where full_name not like 'sq-test/%%'",
        (later,),
    )
    result, _ = github(fake, lambda gh: candidates.complete_candidates(conn, gh, later))
    assert result == (1, 0)  # only the one short of stars
    candidates.update_queue(conn)
    assert states(conn)["sq-test/s49"] == ("pending", None, 50)


def test_completion_has_a_limit_per_run(conn):
    for i in range(30):
        candidate(conn, f"sq-test/c{i:02}")
    fake = FakeGitHub([FakeRepo(f"sq-test/c{i:02}") for i in range(30)])
    result, routes = github(
        fake, lambda gh: candidates.complete_candidates(conn, gh, NOW, limit=25)
    )
    assert result == (25, 0) and routes["graphql"].call_count == 2


def test_a_failure_in_the_queue_does_not_fail_the_catalog_sync(conn, monkeypatch):
    def boom(*args, **kwargs):
        raise GitHubError("boom")

    monkeypatch.setattr(candidates, "follow_catalog_apps", boom)
    monkeypatch.setattr(candidates, "complete_candidates", boom)
    candidate(conn, "sq-test/nostars")
    sync_catalog(conn, FakeGitHub([]))  # does not raise
    assert states(conn)["sq-test/nostars"][:2] == ("held", "unknown")


def test_a_broken_statement_leaves_the_connection_usable(conn):
    candidates._step(conn, "broken", lambda: conn.execute("select * from public.nope"))
    assert conn.execute("select 1").fetchone() == (1,)


def test_catalog_repos_no_longer_followed_are_not_proposed_again(conn):
    conn.execute(
        "insert into public.github_repos (full_name, category, tracked, origin) "
        "values ('sq-test/Dropped', 'tools', false, 'catalog')"
    )
    assert "sq-test/dropped" in known_repos(conn)
