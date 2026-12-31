"""SPEC005 jobs against local Postgres, with fake API clients. Rolled back after each test.

youtube-sync (CA6), catalog-sync (CA5), alerts-build (CA7, CA10). The configuration is the one
the SPEC006 migration seeds; channels are replaced by fake ones the FakeYouTube client knows.
Pending channels (SPEC006 / RF7, CA5) and the config_sync rules now done by triggers (RF8).
"""

import json
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import psycopg
import pytest

from workers.alerts.build import run_alerts_build
from workers.alerts.store import load_runtime
from workers.catalogs.sync import run_catalog_sync
from workers.github.client import GitHubError
from workers.youtube.client import Channel, QuotaExceededError, Video
from workers.youtube.sync import resolve_requests, run_youtube_sync

pytestmark = pytest.mark.db

NOW = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
HANDLES = ("@moddedwarfare", "@mbcrump", "@modmyps-l6v")


class FakeYouTube:
    def __init__(self, videos: dict[str, list[Video]] | None = None, quota: bool = False):
        self.by_playlist = videos or {}
        self.quota = quota
        self.units = 0

    def channel_by_handle(self, handle):
        if handle == "@missing":
            return None
        slug = handle.strip("@")
        return Channel(f"UC-{slug}", slug, f"UU-{slug}")

    def latest_video_ids(self, playlist_id, max_results):
        if self.quota:
            raise QuotaExceededError("quotaExceeded")
        return [v.video_id for v in self.by_playlist.get(playlist_id, [])][:max_results]

    def videos(self, ids):
        everything = {v.video_id: v for vs in self.by_playlist.values() for v in vs}
        return [everything[i] for i in ids if i in everything]


def video(
    vid, title, channel="UC-moddedwarfare", hours_ago=2, description="", duration=None, live=False
):
    return Video(
        video_id=vid,
        channel_id=channel,
        channel_title="MODDED WARFARE",
        title=title,
        description=description,
        published_at=NOW - timedelta(hours=hours_ago),
        duration_seconds=duration,
        live=live,
    )


FIXTURES = Path(__file__).parent / "fixtures" / "catalogs"


class FakeGitHub:
    """commits/HEAD + recursive tree of one catalog repo."""

    def __init__(self, commit: str, tree: list[dict], fail: bool = False):
        self.commit, self.tree, self.fail, self.calls = commit, tree, fail, 0

    def get(self, path, params=None):
        self.calls += 1
        if self.fail:
            raise GitHubError("boom")
        if path.endswith("/commits/HEAD"):
            return {"sha": self.commit}
        return {"tree": self.tree}


class FakeRaw:
    def __init__(self, files: dict[str, object], down: tuple[str, ...] = ()):
        self.files, self.fetched, self.down = files, [], down

    def json(self, repo, ref, path):
        self.fetched.append(path)
        if path in self.down:
            raise GitHubError(f"GET raw {path}: HTTP 404")
        return self.files[path]


ICON = "https://raw.githubusercontent.com/dev/x/main/icon.png"


def record(titleid, name, version="1.0", repo=None, icon_url=ICON):
    return {
        "icon_url": icon_url,
        "titleid": titleid,
        "name": name,
        "version": version,
        "author": "dev",
        "source_repo": repo or f"https://github.com/dev/{titleid.lower()}",
        "artifact_url": "https://github.com/dev/x/releases/download/a.zip",
    }


@pytest.fixture
def conn(database_url):
    with psycopg.connect(database_url) as c:  # autocommit off: everything is rolled back
        for table in ("alerts", "catalog_apps", "catalog_sources", "youtube_channels"):
            c.execute(f"delete from public.{table}")
        c.execute("delete from public.documents where source_kind = 'youtube'")
        c.execute("delete from public.youtube_channel_requests")
        for handle in HANDLES:
            slug = handle.strip("@")
            c.execute(
                "insert into public.youtube_channels "
                "(channel_id, handle, name, uploads_playlist_id, review_note) "
                "values (%s, %s, %s, %s, 'test')",
                (f"UC-{slug}", handle, slug, f"UU-{slug}"),
            )
        c.execute(
            "insert into public.catalog_sources (id, kind, name, repo, path, review_note) values "
            "('prosperostore', 'prosperostore', 'ProsperoStore', 'darkxex/ps5-homebrew-catalog',"
            " 'apps', 'test'), ('ps5-theme-pldmgr', 'payload_manager', 'PS5 Themes', "
            "'Blaze414/ps5-theme', 'pldmgr/repository.json', 'test')"
        )
        yield c
        c.rollback()


def count(conn, sql, *args):
    return conn.execute(sql, args).fetchone()[0]


# ---- pending channels (SPEC006 / RF7, CA5) and triggers (RF8) --------------------------------


def test_pending_channels_are_resolved(conn):
    conn.execute(
        "insert into public.youtube_channel_requests (handle, name, review_note) values "
        "('@newchan', 'New', 'ok'), ('@missing', 'Missing', 'ok')"
    )
    assert resolve_requests(conn, FakeYouTube()) == (1, 1)
    assert (
        count(
            conn,
            "select uploads_playlist_id from public.youtube_channels where handle = '@newchan'",
        )
        == "UU-newchan"
    )
    pending = conn.execute(
        "select handle, last_error from public.youtube_channel_requests"
    ).fetchall()
    assert pending == [("@missing", "channel not found")]


def test_removing_a_channel_removes_its_videos(conn):
    run_youtube_sync(
        conn,
        FakeYouTube({"UU-moddedwarfare": [video("v1", "PS5 Jailbreak News")]}),
        {},
        frozenset(),
        NOW,
    )
    run_alerts_build(conn, {}, NOW)
    assert count(conn, "select count(*) from public.alerts where dedupe_key = 'video:v1'") == 1
    conn.execute("delete from public.youtube_channels where handle = '@moddedwarfare'")
    assert count(conn, "select count(*) from public.documents where source_kind = 'youtube'") == 0
    assert count(conn, "select count(*) from public.alerts where dedupe_key = 'video:v1'") == 0


# ---- youtube-sync (CA6, CA14) ---------------------------------------------------------------


def test_youtube_sync_ingests_filters_and_proposes_candidates(conn):
    yt = FakeYouTube(
        {
            "UU-moddedwarfare": [
                video(
                    "v1",
                    "PS4/PS5 Jailbreak News: PS5 14.42 Released",
                    description="https://github.com/New/Repo and https://mega.nz/file/x",
                ),
                video("v2", "PS4 6.xx Exploit Progress"),  # only PS4: out of scope
                video("v3", "Old video", hours_ago=24 * 30),  # before first_run_days
            ]
        }
    )
    stats = {}
    run_youtube_sync(conn, yt, stats, frozenset({"aydencharles/onionhen"}), NOW)
    rows = conn.execute(
        "select external_id, content, source_url from public.documents "
        "where source_kind = 'youtube'"
    ).fetchall()
    assert [r[0] for r in rows] == ["v1"]
    assert "mega.nz" not in rows[0][1] and "github.com/New/Repo" in rows[0][1]
    assert rows[0][2] == "https://www.youtube.com/watch?v=v1"
    assert (
        count(conn, "select count(*) from public.github_candidates where full_name = 'New/Repo'")
        == 1
    )

    run_youtube_sync(conn, yt, stats, frozenset(), NOW)  # second run: nothing changes
    assert stats["items_upserted"] == 0


def test_youtube_raw_carries_duration_and_live_state(conn):
    yt = FakeYouTube(
        {
            "UU-moddedwarfare": [
                video("v1", "PS5 Jailbreak News", duration=3723),
                video("v2", "PS5 live stream", live=True),
            ]
        }
    )
    run_youtube_sync(conn, yt, {}, frozenset(), NOW)
    rows = dict(
        conn.execute(
            "select external_id, raw from public.documents where source_kind = 'youtube'"
        ).fetchall()
    )
    assert rows["v1"]["durationSeconds"] == 3723 and rows["v1"]["liveBroadcastContent"] == "none"
    assert rows["v2"]["durationSeconds"] is None and rows["v2"]["liveBroadcastContent"] == "live"


def test_existing_video_gets_duration_without_touching_content_hash(conn):
    yt = FakeYouTube({"UU-moddedwarfare": [video("v1", "PS5 Jailbreak News")]})
    run_youtube_sync(conn, yt, {}, frozenset(), NOW)
    # Simulate a video stored before SPEC008: raw without the new fields.
    conn.execute(
        "update public.documents set raw = raw - 'durationSeconds' - 'liveBroadcastContent' "
        "where external_id = 'v1' and source_kind = 'youtube'"
    )
    digest = conn.execute(
        "select content_hash from public.documents where external_id = 'v1'"
    ).fetchone()[0]

    yt = FakeYouTube({"UU-moddedwarfare": [video("v1", "PS5 Jailbreak News", duration=480)]})
    stats: dict = {}
    run_youtube_sync(conn, yt, stats, frozenset(), NOW)
    row = conn.execute(
        "select content_hash, raw from public.documents where external_id = 'v1'"
    ).fetchone()
    assert stats["items_upserted"] == 0 and row[0] == digest  # content did not change
    assert row[1]["durationSeconds"] == 480 and row[1]["liveBroadcastContent"] == "none"

    # A later response without duration does not erase the known one.
    run_youtube_sync(
        conn,
        FakeYouTube({"UU-moddedwarfare": [video("v1", "PS5 Jailbreak News", live=True)]}),
        {},
        frozenset(),
        NOW,
    )
    raw = conn.execute("select raw from public.documents where external_id = 'v1'").fetchone()[0]
    assert raw["durationSeconds"] == 480 and raw["liveBroadcastContent"] == "live"


def test_deleted_video_is_deprecated(conn):
    yt = FakeYouTube({"UU-moddedwarfare": [video("v1", "PS5 Jailbreak News")]})
    run_youtube_sync(conn, yt, {}, frozenset(), NOW)
    yt.by_playlist = {"UU-moddedwarfare": []}
    run_youtube_sync(conn, yt, {}, frozenset(), NOW)
    status = count(conn, "select status::text from public.documents where external_id = 'v1'")
    assert status == "deprecated"


def test_quota_exceeded_fails_cleanly(conn):
    with pytest.raises(Exception, match="every channel failed"):
        run_youtube_sync(conn, FakeYouTube(quota=True), {}, frozenset(), NOW)
    errors = count(
        conn, "select count(*) from public.youtube_channels where last_error = 'quota exceeded'"
    )
    assert errors == 3


# ---- catalog-sync (CA5, CA10) ---------------------------------------------------------------

TREE = [
    {"path": "apps/AAAA00001.json", "type": "blob", "sha": "s1"},
    {"path": "apps/BBBB00002.json", "type": "blob", "sha": "s2"},
    {"path": "README.md", "type": "blob", "sha": "s3"},
]
FILES = {
    "apps/AAAA00001.json": record("AAAA00001", "Droid Station 5"),
    "apps/BBBB00002.json": record("BBBB00002", "PS4 Remote Play Lite"),  # out of scope
}


def only_prosperostore(conn):
    conn.execute("update public.catalog_sources set enabled = (kind = 'prosperostore')")


def test_catalog_sync_first_read_is_initial_and_cheap_afterwards(conn):
    only_prosperostore(conn)
    gh, raw = FakeGitHub("c1", TREE), FakeRaw(FILES)
    run_catalog_sync(conn, gh, raw, {}, frozenset(), NOW)
    apps = conn.execute(
        "select app_key, initial, raw ? 'artifact_url', source_repo from public.catalog_apps"
    ).fetchall()
    assert apps == [("AAAA00001", True, False, "https://github.com/dev/aaaa00001")]
    # SPEC030 / D1: a ProsperoStore repo is followed, not proposed.
    followed = conn.execute(
        "select tracked, origin from public.github_repos where full_name = 'dev/aaaa00001'"
    ).fetchone()
    assert followed == (True, "catalog")
    assert (
        count(
            conn, "select count(*) from public.github_candidates where full_name = 'dev/aaaa00001'"
        )
        == 0
    )

    raw.fetched.clear()
    run_catalog_sync(conn, gh, raw, {}, frozenset(), NOW)  # same commit: nothing downloaded
    assert raw.fetched == []

    gh.commit = "c2"
    gh.tree = [*TREE, {"path": "apps/CCCC00003.json", "type": "blob", "sha": "s4"}]
    raw.files["apps/CCCC00003.json"] = record("CCCC00003", "New Homebrew")
    run_catalog_sync(conn, gh, raw, {}, frozenset(), NOW + timedelta(hours=1))
    assert raw.fetched == ["apps/BBBB00002.json", "apps/CCCC00003.json"]  # only unknown blobs
    new = conn.execute(
        "select initial from public.catalog_apps where app_key = 'CCCC00003'"
    ).fetchone()
    assert new == (False,)


def images(conn):
    return dict(conn.execute("select app_key, image_url from public.catalog_apps").fetchall())


def test_catalog_sync_stores_only_allowed_prosperostore_icons(conn):
    only_prosperostore(conn)
    tree = [
        {"path": f"apps/{k}.json", "type": "blob", "sha": f"s{i}"}
        for i, k in enumerate(("AAAA00001", "DDDD00004", "EEEE00005", "FFFF00006"))
    ]
    files = {
        "apps/AAAA00001.json": record("AAAA00001", "With icon"),
        "apps/DDDD00004.json": record("DDDD00004", "No icon", icon_url=None),
        "apps/EEEE00005.json": record(
            "EEEE00005", "Bad host", icon_url="https://example.com/i.png"
        ),
        "apps/FFFF00006.json": record("FFFF00006", "Http", icon_url=ICON.replace("https", "http")),
    }
    run_catalog_sync(conn, FakeGitHub("c1", tree), FakeRaw(files), {}, frozenset(), NOW)
    assert images(conn) == {
        "AAAA00001": ICON,
        "DDDD00004": None,
        "EEEE00005": None,
        "FFFF00006": None,
    }
    raw_keys = conn.execute("select raw ? 'icon_url' from public.catalog_apps").fetchall()
    assert not any(r[0] for r in raw_keys)


def test_catalog_sync_backfills_image_of_existing_apps(conn):
    only_prosperostore(conn)
    tree = [{"path": "apps/AAAA00001.json", "type": "blob", "sha": "s1"}]
    old = record("AAAA00001", "Droid")
    gh = FakeGitHub("c1", tree)
    run_catalog_sync(
        conn, gh, FakeRaw({"apps/AAAA00001.json": {**old, "icon_url": None}}), {}, frozenset(), NOW
    )
    assert images(conn) == {"AAAA00001": None}

    gh.commit = "c2"  # same blob sha, the record itself did not change
    raw = FakeRaw({"apps/AAAA00001.json": old})
    stats: dict = {}
    run_catalog_sync(conn, gh, raw, stats, frozenset(), NOW)
    assert raw.fetched == ["apps/AAAA00001.json"]
    assert images(conn) == {"AAAA00001": ICON}

    gh.commit = "c3"  # now it has an image: nothing is read again and nothing is written
    raw = FakeRaw({})
    run_catalog_sync(conn, gh, raw, stats, frozenset(), NOW)
    assert raw.fetched == [] and stats["items_upserted"] == 0


PLD_TREE = [{"path": "pldmgr/repository.json", "type": "blob", "sha": "p1"}]


def only_payload_manager(conn):
    conn.execute("update public.catalog_sources set enabled = (kind = 'payload_manager')")


def payload_files(icons=None):
    repo = {
        "icons_url": "icons.json",
        "payloads": [
            {"id": "ps5-theme", "name": "PS5 Themes", "icon_key": "ps5-theme", "version": "v1"}
        ],
    }
    files = {"pldmgr/repository.json": repo}
    if icons is not None:
        files["pldmgr/icons.json"] = icons
    return files


def test_payload_manager_real_icons_format_gives_no_image(conn):
    only_payload_manager(conn)
    icons = json.loads((FIXTURES / "payload_icons.json").read_text())
    raw = FakeRaw(payload_files(icons))
    run_catalog_sync(conn, FakeGitHub("c1", PLD_TREE), raw, {}, frozenset(), NOW)
    assert raw.fetched == ["pldmgr/repository.json", "pldmgr/icons.json"]  # once per catalog
    assert images(conn) == {"ps5-theme": None}  # data: URIs are never stored


def test_payload_manager_resolves_urls_and_relative_paths(conn):
    only_payload_manager(conn)
    icons = {"icons": {"ps5-theme": "img/theme.png"}}
    run_catalog_sync(
        conn, FakeGitHub("c1", PLD_TREE), FakeRaw(payload_files(icons)), {}, frozenset(), NOW
    )
    assert images(conn) == {
        "ps5-theme": "https://raw.githubusercontent.com/Blaze414/ps5-theme/c1/pldmgr/img/theme.png"
    }


def test_payload_manager_icons_failure_is_partial(conn):
    only_payload_manager(conn)
    raw = FakeRaw(payload_files({"icons": {}}), down=("pldmgr/icons.json",))
    stats: dict = {}
    run_catalog_sync(conn, FakeGitHub("c1", PLD_TREE), raw, stats, frozenset(), NOW)
    assert images(conn) == {"ps5-theme": None}  # the app is still saved
    assert stats["items_upserted"] == 1
    assert count(conn, "select last_error from public.catalog_sources where enabled") is None


def test_failed_catalog_records_last_error(conn):
    only_prosperostore(conn)
    with pytest.raises(GitHubError, match="every catalog source failed"):
        run_catalog_sync(conn, FakeGitHub("c1", TREE, fail=True), FakeRaw({}), {}, frozenset())
    assert count(conn, "select last_error from public.catalog_sources where enabled") == "boom"


# ---- alerts-build (CA7, CA10) ---------------------------------------------------------------


def test_alerts_build_produces_each_origin_once(conn):
    only_prosperostore(conn)
    run_youtube_sync(
        conn,
        FakeYouTube(
            {
                "UU-moddedwarfare": [
                    video("v1", "PS5 14.42 Out: Should You Update?"),
                    video("v2", "Run Windows 11 on a Jailbroken PS5"),  # no keyword: no alert
                ]
            }
        ),
        {},
        frozenset(),
        NOW,
    )
    gh, raw = FakeGitHub("c1", TREE[:1]), FakeRaw(FILES)
    run_catalog_sync(conn, gh, raw, {}, frozenset(), NOW)  # initial: no alert
    gh.commit, gh.tree = (
        "c2",
        [*TREE[:1], {"path": "apps/CCCC00003.json", "type": "blob", "sha": "s4"}],
    )
    raw.files["apps/CCCC00003.json"] = record("CCCC00003", "New Homebrew", repo="https://x.org/y")
    run_catalog_sync(conn, gh, raw, {}, frozenset(), NOW)

    stats = {}
    run_alerts_build(conn, stats, NOW + timedelta(hours=1))
    alerts = dict(
        conn.execute(
            "select dedupe_key, type from public.alerts where origin in ('youtube', 'catalog')"
        ).fetchall()
    )
    assert alerts == {"video:v1": "warning", "app:prosperostore:CCCC00003": "new_app"}
    subject = conn.execute(
        "select subject_kind, subject_key from public.alerts where origin = 'catalog'"
    ).fetchone()
    assert subject == ("app", "prosperostore:CCCC00003")
    url = count(conn, "select source_url from public.alerts where origin = 'catalog'")
    # D11: without a valid source repo, the catalog record on GitHub, never a download.
    assert url == "https://github.com/darkxex/ps5-homebrew-catalog/blob/HEAD/apps/CCCC00003.json"

    before = count(conn, "select count(*) from public.alerts")
    run_alerts_build(conn, stats, NOW + timedelta(hours=1))
    assert stats["items_upserted"] == 0
    assert count(conn, "select count(*) from public.alerts") == before


def test_deprecated_or_reclassified_alerts_are_deactivated(conn):
    run_youtube_sync(
        conn,
        FakeYouTube({"UU-moddedwarfare": [video("v1", "PS5 Jailbreak News")]}),
        {},
        frozenset(),
        NOW,
    )
    run_alerts_build(conn, {}, NOW)
    assert count(conn, "select active from public.alerts where dedupe_key = 'video:v1'") is True

    conn.execute("update public.documents set status = 'deprecated' where external_id = 'v1'")
    run_alerts_build(conn, {}, NOW)
    assert count(conn, "select active from public.alerts where dedupe_key = 'video:v1'") is False

    conn.execute("update public.documents set status = 'active' where external_id = 'v1'")
    conn.execute("update public.alert_types set keywords = '{}' where type in ('exploit', 'video')")
    run_alerts_build(conn, {}, NOW)
    assert count(conn, "select active from public.alerts where dedupe_key = 'video:v1'") is False


def test_old_events_and_radar(conn):
    conn.execute("delete from public.firmware_compat")
    conn.execute("delete from public.firmware_info")
    conn.execute(
        "insert into public.firmware_info (latest_firmware, latest_source_url, latest_verified_at, "
        "stale_after_days) values (14.42, 'https://example.org/fw', %s, 30)",
        (NOW.date(),),
    )
    conn.execute(
        "insert into public.firmware_compat (id, name, kind, firmware_min, firmware_max, state, "
        "source_url, verified_at) values "
        "('new-patch', 'Exploit X', 'exploit', 1.00, 13.60, 'patched', 'https://e.org/x', %s),"
        "('old-patch', 'Exploit Y', 'exploit', 1.00, 4.51, 'patched', 'https://e.org/y', %s)",
        (NOW.date(), (NOW - timedelta(days=30)).date()),
    )
    run_alerts_build(conn, {}, NOW + timedelta(hours=1))
    keys = {
        r[0] for r in conn.execute("select dedupe_key from public.alerts where origin = 'radar'")
    }
    assert keys == {"firmware:14.42", "patched:new-patch"}


# ---- SPEC033: types in the database ---------------------------------------------------------


def add_release(conn, repo, category):
    conn.execute(
        "insert into public.github_repos (full_name, category, tracked) values (%s, %s, true)",
        (repo, category),
    )
    conn.execute(
        "insert into public.documents (source_kind, external_id, source_url, title, content, "
        "content_hash, published_at, last_verified_at) "
        "values ('github', %s, %s, %s, 'notes', 'h', %s, %s)",
        (f"{repo}:release:v1", f"https://github.com/{repo}", f"{repo} v1", NOW, NOW),
    )


def release_type(conn, repo):
    return count(
        conn, "select type from public.alerts where dedupe_key = %s", f"release:{repo}:release:v1"
    )


def test_releases_of_hen_repos_follow_the_hen_type(conn):
    conn.execute(
        "update public.alert_settings set release_alert_categories = array['exploit', 'hen']"
    )
    conn.execute(
        "insert into public.alert_types (type, label, weight, priority) "
        "values ('hen', 'HEN', 1.1, 6) "
        "on conflict (type) do nothing"
    )
    conn.execute("update public.alert_types set enabled = false where type = 'hen'")
    add_release(conn, "s33-hen/tool", "hen")
    add_release(conn, "s33-exp/tool", "exploit")

    run_alerts_build(conn, {}, NOW + timedelta(hours=1))
    assert release_type(conn, "s33-hen/tool") == "exploit"

    conn.execute("update public.alert_types set enabled = true where type = 'hen'")
    run_alerts_build(conn, {}, NOW + timedelta(hours=1))
    assert release_type(conn, "s33-hen/tool") == "hen"
    assert release_type(conn, "s33-exp/tool") == "exploit"


def test_runtime_loads_without_the_new_columns(conn):
    """The cron may run the new worker before `migrate` is approved (rolled back DDL)."""
    conn.execute("drop view public.active_alerts")
    conn.execute("alter table public.alert_types drop column priority, drop column phrases")
    rules = load_runtime(conn).rules
    assert rules and all(r.priority is None and r.phrases == () for r in rules)


def test_runtime_reads_priority_and_phrases(conn):
    rules = {r.type: r for r in load_runtime(conn).rules}
    assert rules["warning"].priority is not None
    assert isinstance(rules["warning"].weight, Decimal)


def test_hidden_alert_stays_hidden_after_its_type_is_deleted(conn):
    conn.execute(
        "insert into public.alert_types (type, label, weight, priority, keywords) "
        "values ('s33-own', 'Propio', 1, 1, array['zz33'])"
    )
    run_youtube_sync(
        conn,
        FakeYouTube({"UU-moddedwarfare": [video("v1", "PS5 Jailbreak zz33")]}),
        {},
        frozenset(),
        NOW,
    )
    run_alerts_build(conn, {}, NOW)
    state = "select type, hidden, active from public.alerts where dedupe_key = 'video:v1'"
    assert conn.execute(state).fetchone() == ("s33-own", False, True)

    conn.execute("update public.alerts set hidden = true where dedupe_key = 'video:v1'")
    conn.execute("delete from public.alert_types where type = 's33-own'")
    assert conn.execute(state).fetchone() == ("video", True, False)

    run_alerts_build(conn, {}, NOW)
    assert conn.execute(state).fetchone() == ("exploit", True, True)
