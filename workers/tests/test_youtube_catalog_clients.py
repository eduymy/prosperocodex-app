"""YouTube client and catalog parsers/fetcher with recorded responses (SPEC005 / CA5, CA6)."""

import json

import httpx
import pytest
import respx

from workers.catalogs.parsers import (
    CatalogFormatError,
    parse_payload_manager,
    parse_prosperostore,
    source_repo,
)
from workers.catalogs.sync import RawFetcher
from workers.youtube.client import QuotaExceededError, YouTubeClient, YouTubeError

KEY = "AIzaSy-test-secret-key"
API = "https://www.googleapis.com/youtube/v3"


@pytest.fixture
def sleeps():
    return []


@pytest.fixture
def yt(sleeps):
    c = YouTubeClient(KEY, sleep=sleeps.append)
    yield c
    c.close()


def video_item(vid, title="PS5 Jailbreak News", channel="UC1"):
    return {
        "id": vid,
        "snippet": {
            "channelId": channel,
            "channelTitle": "Chan",
            "title": title,
            "description": "Repo: https://github.com/a/b",
            "publishedAt": "2026-12-15T10:00:00Z",
        },
    }


@respx.mock
def test_channel_by_handle(yt):
    respx.get(f"{API}/channels").mock(
        return_value=httpx.Response(
            200,
            json={
                "items": [
                    {
                        "id": "UC1",
                        "snippet": {"title": "Chan"},
                        "contentDetails": {"relatedPlaylists": {"uploads": "UU1"}},
                    }
                ]
            },
        )
    )
    channel = yt.channel_by_handle("@chan")
    assert (channel.channel_id, channel.uploads_playlist_id) == ("UC1", "UU1")
    assert yt.units == 1


@respx.mock
def test_unknown_handle_returns_none(yt):
    respx.get(f"{API}/channels").mock(return_value=httpx.Response(200, json={}))
    assert yt.channel_by_handle("@nobody") is None


@respx.mock
def test_videos_in_batches_of_50(yt):
    route = respx.get(f"{API}/videos").mock(
        side_effect=lambda req: httpx.Response(
            200,
            json={"items": [video_item(v) for v in req.url.params["id"].split(",")]},
        )
    )
    ids = [f"v{i}" for i in range(60)]
    videos = yt.videos(ids)
    assert len(videos) == 60 and route.call_count == 2
    assert videos[0].published_at.year == 2026


@respx.mock
def test_retries_5xx_then_succeeds(yt, sleeps):
    respx.get(f"{API}/playlistItems").mock(
        side_effect=[
            httpx.Response(503),
            httpx.Response(200, json={"items": [{"contentDetails": {"videoId": "v1"}}]}),
        ]
    )
    assert yt.latest_video_ids("UU1", 10) == ["v1"]
    assert sleeps == [1.0]


@respx.mock
def test_quota_exceeded_is_reported(yt):
    respx.get(f"{API}/playlistItems").mock(
        return_value=httpx.Response(403, json={"error": {"errors": [{"reason": "quotaExceeded"}]}})
    )
    with pytest.raises(QuotaExceededError):
        yt.latest_video_ids("UU1", 10)


@respx.mock
def test_errors_never_contain_the_api_key(yt):
    respx.get(f"{API}/videos").mock(side_effect=httpx.ConnectError(f"boom key={KEY}"))
    with pytest.raises(YouTubeError) as info:
        yt.videos(["v1"])
    assert KEY not in str(info.value)


# ---- catalogs --------------------------------------------------------------------------------

PROSPERO_RECORD = {
    "titleid": "ANDL00000",
    "name": "Droid Station 5",
    "kind": "tool",
    "category": "utilities",
    "description": "Use your Android phone's apps on the PS5",
    "author": "InsideMatrixDEV",
    "version": "0.1-test35",
    "source_repo": "https://github.com/MounirHero/droid-station-5",
    "artifact_url": "https://github.com/MounirHero/droid-station-5/releases/download/x.zip",
    "sha256": "5784",
    "icon_url": "https://raw.githubusercontent.com/x/icon0.png",
}

PAYLOAD_MANAGER = {
    "name": "Blaze414 Payloads",
    "icons_url": "https://example.org/icons.json",
    "payloads": [
        {
            "id": "ps5-theme",
            "name": "PS5 Themes",
            "filename": "ps5-theme.elf",
            "url": "https://github.com/Blaze414/ps5-theme/releases/download/v1.80/ps5-theme.elf",
            "version": "v1.80",
            "last_update": "2026-10-30",
            "category": "Customization",
            "checksum": "e274",
            "author": "Blaze414",
            "source": "https://github.com/Blaze414/ps5-theme",
        }
    ],
}


def test_prosperostore_record_drops_download_fields():
    app = parse_prosperostore(PROSPERO_RECORD)
    assert app.app_key == "ANDL00000"
    assert app.source_repo == "https://github.com/MounirHero/droid-station-5"
    assert not {"artifact_url", "sha256", "icon_url"} & app.raw.keys()
    assert "download" not in json.dumps(app.raw)


def test_payload_manager_drops_download_fields():
    (app,) = parse_payload_manager(PAYLOAD_MANAGER)
    assert (app.app_key, app.version) == ("ps5-theme", "v1.80")
    assert app.source_repo == "https://github.com/Blaze414/ps5-theme"
    assert not {"url", "filename", "checksum"} & app.raw.keys()


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://github.com/a/b", "https://github.com/a/b"),
        ("https://github.com/a/b/", "https://github.com/a/b"),
        ("https://github.com/a/b/releases/download/x.zip", None),
        ("https://mega.nz/folder/x", None),
        ("http://github.com/a/b", None),
        (None, None),
    ],
)
def test_source_repo_only_accepts_github_repositories(url, expected):
    assert source_repo(url) == expected


def test_invalid_records_are_rejected():
    with pytest.raises(CatalogFormatError):
        parse_prosperostore({"name": "No title id"})
    with pytest.raises(CatalogFormatError):
        parse_payload_manager({"payloads": "nope"})


@respx.mock
def test_raw_fetcher_retries_and_parses(sleeps):
    respx.get("https://raw.githubusercontent.com/a/b/abc/apps/X.json").mock(
        side_effect=[httpx.Response(502), httpx.Response(200, json={"ok": 1})]
    )
    with RawFetcher(sleep=sleeps.append) as raw:
        assert raw.json("a/b", "abc", "apps/X.json") == {"ok": 1}
    assert sleeps == [1.0]
