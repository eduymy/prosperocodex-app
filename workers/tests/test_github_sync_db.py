"""github-sync end to end against local Postgres with a fake GitHub (SPEC002 / CA1–CA5, CA8).

Each test runs inside a transaction that is rolled back, so local data is never touched.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import httpx
import psycopg
import pytest
import respx
from github_fakes import FakeGitHub, FakeRepo, release

from workers.alerts.build import run_alerts_build
from workers.firmware_extract import FIRMWARE_RULES_VERSION
from workers.github import sync as sync_module
from workers.github.client import GitHubClient
from workers.github.config import parse_config
from workers.github.sync import reanalyze_firmware, run_sync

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


# ---- SPEC023 / RF4: stored documents are analysed again once -----------------------------


def stored_doc(conn, name, content, source=None, fmin=None, fmax=None, version=None):
    conn.execute(
        "insert into public.documents (source_kind, external_id, source_url, content, "
        "content_hash, published_at, last_verified_at, firmware_min, firmware_max, "
        "firmware_source, firmware_rules_version, status) values ('github', %s, "
        "'https://github.com/x/y', %s, 'h', now(), now(), %s, %s, %s, %s, 'active')",
        (f"pc-test/re:{name}", content, fmin, fmax, source, version),
    )


def firmware_of(conn, name):
    return conn.execute(
        "select firmware_min, firmware_max, firmware_source, firmware_rules_version "
        "from public.documents where external_id = %s",
        (f"pc-test/re:{name}",),
    ).fetchone()


def test_stored_documents_are_analysed_again_once(conn):
    listed = "Chain for firmware **14.00** and **14.42**"
    low, high, old = Decimal("14.00"), Decimal("14.42"), Decimal("7.61")
    v = FIRMWARE_RULES_VERSION
    stored_doc(conn, "new", listed)
    stored_doc(conn, "llm", listed, "llm", None, old)
    stored_doc(conn, "llm-kept", "No versions", "llm", None, old)
    stored_doc(conn, "stale", "No versions", "heuristic", old, old)
    stored_doc(conn, "manual", listed, "manual", old, old)
    stored_doc(conn, "current", listed, version=v)

    assert reanalyze_firmware(conn) >= 3
    assert firmware_of(conn, "new") == (low, high, "heuristic", v)
    assert firmware_of(conn, "llm") == (low, high, "heuristic", v)
    assert firmware_of(conn, "llm-kept") == (None, old, "llm", v)
    assert firmware_of(conn, "stale") == (None, None, None, v)
    assert firmware_of(conn, "manual") == (old, old, "manual", v)
    assert firmware_of(conn, "current") == (None, None, None, v)
    assert reanalyze_firmware(conn) == 0


def test_reanalysis_updates_chunks_without_embedding_again(conn):
    stored_doc(conn, "chunked", "Firmware: **13.60**", "heuristic", Decimal("4.03"), None)
    conn.execute(
        "update public.documents set chunked_hash = 'key' where external_id = 'pc-test/re:chunked'"
    )
    vector = "[" + ",".join(["0"] * 767 + ["1"]) + "]"
    conn.execute(
        "insert into public.chunks (document_id, ordinal, content, embedding, embedding_model) "
        "select id, 0, 'x', %s::extensions.vector, 'm' from public.documents "
        "where external_id = 'pc-test/re:chunked'",
        (vector,),
    )
    alerts = conn.execute("select count(*) from public.alerts").fetchone()[0]

    reanalyze_firmware(conn)

    row = conn.execute(
        "select c.firmware_min, c.firmware_max, c.embedding_model, c.embedding is not null, "
        "d.chunked_hash, d.content_hash from public.chunks c "
        "join public.documents d on d.id = c.document_id "
        "where d.external_id = 'pc-test/re:chunked'"
    ).fetchone()
    fw = Decimal("13.60")
    assert row == (fw, fw, "m", True, "key", "h")
    assert conn.execute("select count(*) from public.alerts").fetchone()[0] == alerts


def test_one_document_failing_does_not_stop_the_reanalysis(conn, monkeypatch):
    stored_doc(conn, "boom", "boom")
    stored_doc(conn, "ok", "Firmware: 13.60")
    original = sync_module.extract_firmware_range

    def extract(text):
        if text == "boom":
            raise ValueError("boom")
        return original(text)

    monkeypatch.setattr(sync_module, "extract_firmware_range", extract)
    reanalyze_firmware(conn)
    assert firmware_of(conn, "boom")[3] is None
    assert firmware_of(conn, "ok")[2:] == ("heuristic", FIRMWARE_RULES_VERSION)


def test_sync_stores_the_rules_version_and_fixes_what_it_no_longer_downloads(conn):
    fake = make_fake()
    run(conn, fake, SEED, NOW1)
    versions = conn.execute(
        "select distinct firmware_rules_version from public.documents "
        "where external_id like 'pc-test/%'"
    ).fetchall()
    assert versions == [(FIRMWARE_RULES_VERSION,)]

    conn.execute(
        "update public.documents set firmware_min = null, firmware_max = null, "
        "firmware_source = null, firmware_rules_version = null "
        "where external_id = 'pc-test/alpha:readme'"
    )
    fake.repos["pc-test/alpha"].readme = None  # no longer downloaded
    stats, _ = run(conn, fake, SEED, NOW2)
    row = conn.execute(
        "select firmware_min, firmware_max, firmware_rules_version from public.documents "
        "where external_id = 'pc-test/alpha:readme'"
    ).fetchone()
    assert row == (Decimal("4.03"), Decimal("5.50"), FIRMWARE_RULES_VERSION)
    assert stats["items_upserted"] == 0


# ---- SPEC023 / RF3: a firmware range declared only in an older release --------------------

REPO = "pc-test/Many"


def day(n: int) -> str:
    """Publication date of the n-th newest release (1 is the newest)."""
    return (datetime(2026, 12, 1, tzinfo=UTC) - timedelta(days=n)).isoformat()


def many(count: int, ranged: tuple[int, ...] = (), **flags) -> list[dict]:
    """`count` releases, newest first; the ones in `ranged` declare a firmware."""
    return [
        release(
            n,
            f"v{n}",
            "Supports FW 4.03-5.50" if n in ranged else "Fixes",
            date=day(n),
            **flags,
        )
        for n in range(1, count + 1)
    ]


def sync_many(conn, releases, now=NOW1, archived=False):
    fake = FakeGitHub([FakeRepo(REPO, readme=None, releases=releases, archived=archived)])
    stats, routes = run(conn, fake, config(REPO), now)
    stored = {int(d[0].rsplit(":", 1)[1]) for d in docs(conn, "pc-test/many:release:")}
    return stats, routes["releases"].calls, stored


TEN = set(range(1, 11))


def test_older_release_with_range_is_the_only_extra_one(conn):
    releases = many(20, ranged=(15, 17))
    stats, calls, stored = sync_many(conn, releases)
    assert stored == TEN | {15}
    assert len(calls) == 1
    assert calls[0].request.url.params["per_page"] == "100"
    assert stats["items_upserted"] == 11

    stats, _, stored = sync_many(conn, releases, NOW2)  # idempotent
    assert stored == TEN | {15}
    assert stats["items_upserted"] == 0


def test_range_among_the_latest_stores_nothing_older(conn):
    _, calls, stored = sync_many(conn, many(150, ranged=(10, 15)))
    assert stored == TEN
    assert len(calls) == 1


def test_a_new_release_with_range_takes_over(conn):
    releases = many(20, ranged=(15,))
    sync_many(conn, releases)
    newest = release(100, "v100", "Supports FW 7.00-7.61", date=day(0))
    _, _, stored = sync_many(conn, [newest, *releases], NOW2)
    assert stored == set(range(1, 11)) | {15, 100}
    latest = conn.execute(
        "select firmware_max from public.documents where external_id like 'pc-test/many:%' "
        "and firmware_max is not null order by published_at desc limit 1"
    ).fetchone()[0]
    assert latest == Decimal("7.61")


def test_more_pages_only_until_found(conn):
    _, calls, stored = sync_many(conn, many(350, ranged=(150,)))
    assert stored == TEN | {150}
    assert [c.request.url.params["page"] for c in calls] == ["1", "2"]


def test_pages_are_capped(conn):
    _, calls, stored = sync_many(conn, many(450, ranged=(350,)))
    assert stored == TEN
    assert len(calls) == 3


def test_full_page_without_range_asks_for_the_next_one(conn):
    _, calls, stored = sync_many(conn, many(100))
    assert stored == TEN
    assert len(calls) == 2


def test_drafts_and_prereleases(conn):
    releases = many(20, ranged=(2, 12, 14))
    releases[0]["draft"] = True  # does not count among the ten
    releases[1]["prerelease"] = True  # its range does not stop the search
    releases[11]["prerelease"] = True  # nor is an older prerelease picked
    _, _, stored = sync_many(conn, releases)
    assert stored == set(range(2, 12)) | {14}


def test_latest_means_publication_date(conn):
    releases = many(20, ranged=(13, 18))
    releases.reverse()  # API order differs from publication order
    _, _, stored = sync_many(conn, releases)
    assert stored == TEN | {13}


def test_archived_repo_does_not_look_further_back(conn):
    _, calls, stored = sync_many(conn, many(150, ranged=(15,)), archived=True)
    assert stored == TEN
    assert len(calls) == 1


@pytest.mark.parametrize("source", ["manual", "llm"])
def test_stored_manual_or_llm_range_stops_the_search(conn, source):
    releases = many(20)
    sync_many(conn, releases)
    conn.execute(
        "update public.documents set firmware_max = 7.61, firmware_source = %s "
        "where external_id = 'pc-test/many:release:3'",
        (source,),
    )
    releases[14]["body"] = "Supports FW 4.03-5.50"
    _, _, stored = sync_many(conn, releases, NOW2)
    assert stored == TEN


def test_an_old_release_raises_no_alert(conn):
    recent = (NOW1 - timedelta(hours=1)).isoformat()
    releases = [release(n, f"v{n}", "Fixes", date=recent) for n in range(1, 11)]
    releases.append(release(15, "v15", "Supports FW 4.03-5.50", date="2025-01-10T00:00:00Z"))
    fake = FakeGitHub([FakeRepo(REPO, readme=None, releases=releases)])
    run(conn, fake, parse_config({"tracked": [{"repo": REPO, "category": "exploit"}]}), NOW1)
    old = conn.execute(
        "select id from public.documents where external_id = 'pc-test/many:release:15'"
    ).fetchone()
    assert old is not None

    run_alerts_build(conn, {}, NOW1)
    alerted = conn.execute(
        "select count(*) from public.alerts where dedupe_key like 'release:pc-test/many:%'"
    ).fetchone()[0]
    assert alerted > 0  # the recent ones do alert
    assert (
        conn.execute("select 1 from public.alerts where document_id = %s", old).fetchone() is None
    )


# ---- SPEC023: page errors, renamed tags and releases that change or disappear -------------


def statuses(conn):
    return {int(d[0].rsplit(":", 1)[1]): d[1] for d in docs(conn, "pc-test/many:release:")}


def sync_with_failing_page(conn, releases, response, now=NOW1):
    """A sync in which every releases page after the first answers with `response`."""
    fake = FakeGitHub([FakeRepo(REPO, readme="# Many", releases=releases)])
    original = fake._releases

    def pages(request):
        return response if request.url.params["page"] != "1" else original(request)

    fake._releases = pages
    return run(conn, fake, config(REPO), now)


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(422),
        httpx.Response(403, headers={"x-ratelimit-remaining": "0", "retry-after": "3600"}),
    ],
    ids=["error", "rate-limit"],
)
def test_a_failing_later_page_keeps_what_was_downloaded(conn, response):
    stats, _ = sync_with_failing_page(conn, many(150), response)
    assert set(statuses(conn)) == TEN
    assert stats["items_upserted"] == 11  # README and the ten releases
    stars, error = conn.execute(
        "select stars, sync_error from public.github_repos where full_name = %s", (REPO,)
    ).fetchone()
    assert (stars, error) == (10, None)


def test_rate_limit_on_a_later_page_stops_the_run(conn):
    fake = FakeGitHub(
        [FakeRepo(REPO, releases=many(150)), FakeRepo("pc-test/Next", releases=many(1))]
    )
    original = fake._releases
    fake._releases = lambda request: (
        original(request)
        if request.url.params["page"] == "1"
        else httpx.Response(403, headers={"x-ratelimit-remaining": "0", "retry-after": "3600"})
    )
    run(conn, fake, config(REPO, "pc-test/Next"), NOW1)
    assert set(statuses(conn)) == TEN
    assert docs(conn, "pc-test/next:") == []


def test_renamed_tag_updates_raw_without_new_hashes(conn):
    releases = many(2, ranged=(1,))
    sync_many(conn, releases)
    sql = (
        "select raw ->> 'tag_name', content_hash, chunked_hash from public.documents "
        "where external_id = 'pc-test/many:release:1'"
    )
    conn.execute(
        "update public.documents set chunked_hash = 'key' "
        "where external_id = 'pc-test/many:release:1'"
    )
    _, digest, _ = conn.execute(sql).fetchone()
    releases[0]["tag_name"] = "v1-renamed"  # the name, and so the content, stays
    stats, _, _ = sync_many(conn, releases, NOW2)
    assert conn.execute(sql).fetchone() == ("v1-renamed", digest, "key")
    assert stats["items_upserted"] == 0


def dated(releases):
    for r in releases:
        r["created_at"] = r["published_at"]
    return releases


def test_a_stored_older_release_is_refreshed(conn):
    releases = dated(many(20, ranged=(15,)))
    sync_many(conn, releases)
    releases[14]["body"] = "The firmware claim was wrong"
    sync_many(conn, releases, NOW2)
    row = conn.execute(
        "select firmware_min, firmware_max from public.documents "
        "where external_id = 'pc-test/many:release:15'"
    ).fetchone()
    assert row == (None, None)


def test_deleted_releases_are_deprecated(conn):
    releases = dated(many(20, ranged=(15,)))
    sync_many(conn, releases)
    gone = [r for r in releases if r["id"] not in (3, 15)]
    sync_many(conn, gone, NOW2)
    found = statuses(conn)
    assert {n for n, status in found.items() if status == "deprecated"} == {3, 15}

    sync_many(conn, releases, NOW2)  # back again
    assert set(statuses(conn).values()) == {"active"}


def test_releases_older_than_the_downloaded_pages_are_kept(conn):
    releases = dated(many(150, ranged=(120,)))
    sync_many(conn, releases)
    newer = dated([release(1000, "v1000", "Supports FW 7.00-7.61", date=day(0))])
    remaining = [r for r in releases if r["id"] != 5]
    sync_many(conn, newer + remaining, NOW2)  # only page 1 is downloaded now
    found = statuses(conn)
    assert found[120] == "active"
    assert found[5] == "deprecated"


def test_a_failed_page_retires_nothing_beyond_it(conn):
    releases = dated(many(150, ranged=(120,)))
    sync_many(conn, releases)
    releases[119]["body"] = "Fixes"
    sync_with_failing_page(conn, releases[:119] + releases[120:], httpx.Response(422), NOW2)
    assert statuses(conn)[120] == "active"


def test_an_empty_listing_with_releases_retires_nothing(conn):
    releases = dated(many(3))
    sync_many(conn, releases)
    fake = FakeGitHub([FakeRepo(REPO, readme=None, releases=releases)])
    fake._releases = lambda request: httpx.Response(200, json=[])
    run(conn, fake, config(REPO), NOW2)
    assert set(statuses(conn).values()) == {"active"}

    sync_many(conn, [], NOW2)  # GitHub confirms there are none left
    assert set(statuses(conn).values()) == {"deprecated"}
