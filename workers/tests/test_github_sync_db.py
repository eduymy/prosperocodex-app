"""github-sync end to end against local Postgres with a fake GitHub (SPEC002 / CA1–CA5, CA8).

Each test runs inside a transaction that is rolled back, so local data is never touched.
"""

from datetime import UTC, datetime
from decimal import Decimal

import psycopg
import pytest
import respx
from github_fakes import FakeGitHub, FakeRepo, release

from workers.github.client import GitHubClient
from workers.github.config import parse_config
from workers.github.sync import run_sync

pytestmark = pytest.mark.db

NOW1 = datetime(2026, 12, 15, 0, 0, tzinfo=UTC)
NOW2 = datetime(2026, 12, 15, 6, 0, tzinfo=UTC)


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:  # autocommit off: everything is rolled back
        yield c
        c.rollback()


def make_fake():
    return FakeGitHub(
        [
            FakeRepo(
                "pc-test/Alpha",
                stars=100,
                readme="# Alpha\nSupports FW 4.03-5.50",
                releases=[
                    release(2, "v2.0-beta", "Testing build for firmware 13.00+", prerelease=True),
                    release(1, "v1.0", "First release"),
                ],
            ),
            FakeRepo("pc-test/Old", archived=True, releases=[release(3, "v0.9", "Old stuff")]),
        ]
    )


def config(*repos):
    return parse_config({"tracked": [{"repo": r, "category": "tools"} for r in repos]})


SEED = config("pc-test/Alpha", "pc-test/Old", "pc-test/Gone")


def run(conn, fake, cfg, now):
    stats = {"items_seen": 0, "items_upserted": 0}
    with respx.mock(assert_all_called=False) as router:
        routes = fake.mount(router)
        with GitHubClient("token", sleep=lambda s: None) as client:
            run_sync(conn, client, cfg, stats, now)
    return stats, routes


def docs(conn, prefix):
    return conn.execute(
        "select external_id, status::text, content_hash, firmware_min, firmware_max, "
        "firmware_source, last_verified_at from public.documents "
        "where source_kind = 'github' and external_id like %s order by external_id",
        (prefix + "%",),
    ).fetchall()


def test_first_sync(conn):
    stats, _ = run(conn, make_fake(), SEED, NOW1)

    repos = dict(
        conn.execute(
            "select full_name, stars from public.github_repos where full_name like 'pc-test/%'"
        ).fetchall()
    )
    assert repos == {"pc-test/Alpha": 100, "pc-test/Old": 10, "pc-test/Gone": None}  # CA1
    snaps = conn.execute(
        "select count(*) from public.github_repo_snapshots s join public.github_repos r "
        "on r.id = s.repo_id where r.full_name like 'pc-test/%'"
    ).fetchone()[0]
    assert snaps == 2

    alpha = {d[0]: d for d in docs(conn, "pc-test/alpha:")}  # CA2
    assert set(alpha) == {
        "pc-test/alpha:readme",
        "pc-test/alpha:release:1",
        "pc-test/alpha:release:2",
    }
    assert alpha["pc-test/alpha:release:2"][1] == "warning"  # prerelease (CA4)
    assert alpha["pc-test/alpha:release:1"][1] == "active"
    readme = alpha["pc-test/alpha:readme"]
    assert (readme[3], readme[4], readme[5]) == (Decimal("4.03"), Decimal("5.50"), "heuristic")
    assert alpha["pc-test/alpha:release:2"][3:6] == (Decimal("13.00"), None, "heuristic")

    assert {d[1] for d in docs(conn, "pc-test/old:")} == {"deprecated"}  # archived (CA4)
    gone_error = conn.execute(
        "select sync_error from public.github_repos where full_name = 'pc-test/Gone'"
    ).fetchone()[0]
    assert "not found" in gone_error
    assert stats == {"items_seen": 3, "items_upserted": 5}


def test_second_sync_is_idempotent(conn):
    fake = make_fake()
    run(conn, fake, SEED, NOW1)
    before = {d[0]: d[2] for d in docs(conn, "pc-test/")}
    stats, routes = run(conn, fake, SEED, NOW2)

    after = docs(conn, "pc-test/")
    assert {d[0]: d[2] for d in after} == before  # CA3: same documents, same hashes
    assert {d[6] for d in after if not d[0].startswith("pc-test/gone")} == {NOW2}
    assert stats["items_upserted"] == 0
    assert routes["commits"].call_count == 0  # unchanged README: no extra call
    snaps = conn.execute(
        "select count(*) from public.github_repo_snapshots s join public.github_repos r "
        "on r.id = s.repo_id where r.full_name = 'pc-test/Alpha'"
    ).fetchone()[0]
    assert snaps == 2


def test_manual_firmware_is_never_overwritten(conn):
    fake = make_fake()
    run(conn, fake, SEED, NOW1)
    conn.execute(
        "update public.documents set firmware_min = 1.00, firmware_max = 2.00, "
        "firmware_source = 'manual' where external_id = 'pc-test/alpha:readme'"
    )
    fake.repos["pc-test/alpha"].readme = "# Alpha\nNow supports FW 10.01"
    stats, _ = run(conn, fake, SEED, NOW2)

    row = conn.execute(
        "select content, firmware_min, firmware_max, firmware_source from public.documents "
        "where external_id = 'pc-test/alpha:readme'"
    ).fetchone()
    assert "10.01" in row[0]  # content updated
    assert row[1:] == (Decimal("1.00"), Decimal("2.00"), "manual")  # CA8
    assert stats["items_upserted"] == 1


def test_heuristic_firmware_is_recomputed_when_content_changes(conn):
    fake = make_fake()
    run(conn, fake, SEED, NOW1)
    fake.repos["pc-test/alpha"].readme = "# Alpha\nNo firmware info anymore"
    run(conn, fake, SEED, NOW2)
    row = conn.execute(
        "select firmware_min, firmware_max, firmware_source from public.documents "
        "where external_id = 'pc-test/alpha:readme'"
    ).fetchone()
    assert row == (None, None, None)


def test_untracked_repo_loses_documents_but_keeps_snapshots(conn):
    fake = make_fake()
    run(conn, fake, SEED, NOW1)
    run(conn, fake, config("pc-test/Alpha"), NOW2)  # CA5

    tracked = conn.execute(
        "select tracked from public.github_repos where full_name = 'pc-test/Old'"
    ).fetchone()[0]
    assert tracked is False
    assert docs(conn, "pc-test/old:") == []
    snaps = conn.execute(
        "select count(*) from public.github_repo_snapshots s join public.github_repos r "
        "on r.id = s.repo_id where r.full_name = 'pc-test/Old'"
    ).fetchone()[0]
    assert snaps == 1


def test_all_repos_failing_raises(conn):
    with pytest.raises(RuntimeError, match="failed for all"):
        run(conn, FakeGitHub([]), config("pc-test/Gone"), NOW1)


def test_llm_firmware_is_replaced_by_the_heuristic_or_dropped_on_content_change(conn):
    """SPEC007 / D8: an LLM range never sticks to a text it was not estimated for."""
    fake = make_fake()
    run(conn, fake, SEED, NOW1)
    conn.execute(
        "update public.documents set firmware_min = null, firmware_max = 7.61, "
        "firmware_source = 'llm', llm_checked_hash = content_hash "
        "where external_id = 'pc-test/alpha:readme'"
    )
    sql = (
        "select firmware_min, firmware_max, firmware_source, llm_checked_hash = content_hash "
        "from public.documents where external_id = 'pc-test/alpha:readme'"
    )
    # unchanged content: the LLM range stays
    run(conn, fake, SEED, NOW2)
    assert conn.execute(sql).fetchone() == (None, Decimal("7.61"), "llm", True)
    # new content with a heuristic range: the heuristic wins
    fake.repos["pc-test/alpha"].readme = "# Alpha\nSupports FW 4.03-5.50"
    fake.repos["pc-test/alpha"].readme += "\nMore notes"
    run(conn, fake, SEED, NOW2)
    assert conn.execute(sql).fetchone()[:3] == (Decimal("4.03"), Decimal("5.50"), "heuristic")
    # new content without range: back to NULL/NULL so the LLM re-evaluates it
    conn.execute(
        "update public.documents set firmware_max = 7.61, firmware_source = 'llm' "
        "where external_id = 'pc-test/alpha:readme'"
    )
    fake.repos["pc-test/alpha"].readme = "# Alpha\nNo versions at all"
    run(conn, fake, SEED, NOW2)
    assert conn.execute(sql).fetchone() == (None, None, None, False)
