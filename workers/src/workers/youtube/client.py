"""Minimal YouTube Data API v3 client (SPEC005 / RF7): public data only, API key auth.

Quota: channels/playlistItems/videos cost 1 unit per call; search (100 units) is never used.
"""

import logging
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

import httpx

from workers.redact import redact

log = logging.getLogger("workers.youtube")

API_URL = "https://www.googleapis.com/youtube/v3"
RETRYABLE_STATUS = {429, 500, 502, 503, 504}
QUOTA_REASONS = {"quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded"}
VIDEOS_BATCH = 50


class YouTubeError(RuntimeError):
    pass


class QuotaExceededError(YouTubeError):
    """Daily quota exhausted: stop cleanly, the next run (or day) continues."""


@dataclass(frozen=True)
class Channel:
    channel_id: str
    title: str
    uploads_playlist_id: str


@dataclass(frozen=True)
class Video:
    video_id: str
    channel_id: str
    channel_title: str
    title: str
    description: str
    published_at: datetime
    duration_seconds: int | None = None
    live: bool = False


_ISO_DURATION = re.compile(
    r"^P(?:(?P<d>\d+)D)?(?:T(?:(?P<h>\d+)H)?(?:(?P<m>\d+)M)?(?:(?P<s>\d+)S)?)?$"
)


def parse_iso_duration(value: str | None) -> int | None:
    """ISO 8601 duration (`PT1H2M3S`, `P1DT2H`) to seconds; absent, zero or invalid -> None."""
    if not value:
        return None
    match = _ISO_DURATION.match(value.strip())
    if not match:
        return None
    parts = {k: int(v) for k, v in match.groupdict().items() if v}
    total = (
        parts.get("d", 0) * 86400
        + parts.get("h", 0) * 3600
        + parts.get("m", 0) * 60
        + parts.get("s", 0)
    )
    return total or None


def _parse_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


class YouTubeClient:
    def __init__(
        self,
        api_key: str,
        *,
        base_url: str = API_URL,
        max_retries: int = 3,
        sleep: Callable[[float], None] = time.sleep,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._key = api_key
        self._max_retries = max_retries
        self._sleep = sleep
        self.units = 0
        self._http = httpx.Client(
            base_url=base_url,
            headers={"User-Agent": "prosperocodex-workers"},
            timeout=30,
            transport=transport,
        )

    def close(self) -> None:
        self._http.close()

    def __enter__(self) -> "YouTubeClient":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    # ---- public API -------------------------------------------------------------------------

    def channel_by_handle(self, handle: str) -> Channel | None:
        body = self._get("/channels", part="snippet,contentDetails", forHandle=handle)
        items = body.get("items") or []
        if not items:
            return None
        item = items[0]
        return Channel(
            channel_id=item["id"],
            title=item["snippet"]["title"],
            uploads_playlist_id=item["contentDetails"]["relatedPlaylists"]["uploads"],
        )

    def latest_video_ids(self, playlist_id: str, max_results: int) -> list[str]:
        body = self._get(
            "/playlistItems",
            part="contentDetails",
            playlistId=playlist_id,
            maxResults=min(50, max_results),
        )
        return [it["contentDetails"]["videoId"] for it in body.get("items") or []]

    def videos(self, video_ids: list[str]) -> list[Video]:
        """Details of public videos. Deleted or private ones are simply not returned."""
        result: list[Video] = []
        for start in range(0, len(video_ids), VIDEOS_BATCH):
            batch = video_ids[start : start + VIDEOS_BATCH]
            body = self._get(
                "/videos", part="snippet,contentDetails", id=",".join(batch), maxResults=50
            )
            for item in body.get("items") or []:
                sn = item["snippet"]
                result.append(
                    Video(
                        video_id=item["id"],
                        channel_id=sn["channelId"],
                        channel_title=sn.get("channelTitle") or "",
                        title=sn.get("title") or "",
                        description=sn.get("description") or "",
                        published_at=_parse_dt(sn["publishedAt"]),
                        duration_seconds=parse_iso_duration(
                            (item.get("contentDetails") or {}).get("duration")
                        ),
                        live=sn.get("liveBroadcastContent") in ("live", "upcoming"),
                    )
                )
        return result

    # ---- internals --------------------------------------------------------------------------

    def _clean(self, text: str) -> str:
        return redact(text, self._key)

    @staticmethod
    def _reason(response: httpx.Response) -> str | None:
        try:
            errors = response.json().get("error", {}).get("errors") or []
        except ValueError:
            return None
        return errors[0].get("reason") if errors else None

    def _get(self, path: str, **params: Any) -> dict:
        params["key"] = self._key
        for attempt in range(self._max_retries + 1):
            self.units += 1
            try:
                response = self._http.get(path, params=params)
            except httpx.TransportError as exc:
                if attempt == self._max_retries:
                    raise YouTubeError(self._clean(f"GET {path}: {exc}")) from None
                self._sleep(float(2**attempt))
                continue
            if response.is_success:
                return response.json()
            reason = self._reason(response)
            if response.status_code == 403 and reason in QUOTA_REASONS:
                raise QuotaExceededError(f"GET {path}: {reason}")
            if response.status_code in RETRYABLE_STATUS and attempt < self._max_retries:
                wait = float(response.headers.get("retry-after", 2**attempt))
                log.warning("GET %s: HTTP %s, retrying in %.1fs", path, response.status_code, wait)
                self._sleep(wait)
                continue
            raise YouTubeError(
                self._clean(f"GET {path}: HTTP {response.status_code} ({reason or 'no reason'})")
            )
        raise AssertionError("unreachable")
