"""youtube-sync (SPEC005 / RF7, RF14): latest videos of the curated channels → documents.

Only title, description and links (no transcripts, D5). Banned links are removed from the
stored text, GitHub repos in descriptions feed the SPEC002 review queue, videos that only name
another platform are not ingested, and videos that disappear (deleted/private) are deprecated.
"""

import logging
from datetime import UTC, datetime, timedelta

import psycopg
from psycopg.types.json import Jsonb

from workers.alerts.store import (
    github_repos_in,
    load_runtime,
    propose_candidates,
    upsert_document,
)
from workers.candidates import update_queue
from workers.legal import strip_banned_urls
from workers.platform import is_out_of_scope
from workers.redact import redact
from workers.youtube.client import QuotaExceededError, YouTubeClient, YouTubeError

log = logging.getLogger("workers.youtube")


def watch_url(video_id: str) -> str:
    return f"https://www.youtube.com/watch?v={video_id}"


def refresh_video_raw(
    conn: psycopg.Connection, video_id: str, duration_seconds: int | None, live: bool
) -> None:
    """SPEC008 / T7: `upsert_document` only rewrites a document when its content changes, so the
    videos already stored would never get `durationSeconds`. Merge the two fields into `raw`
    when missing or different, without touching `content_hash`. A missing duration (live
    streams) never overwrites a known one."""
    patch: dict = {"liveBroadcastContent": "live" if live else "none"}
    if duration_seconds is not None:
        patch["durationSeconds"] = duration_seconds
    conn.execute(
        "update public.documents set raw = coalesce(raw, '{}'::jsonb) || %s "
        "where source_kind = 'youtube' and external_id = %s "
        "and not (coalesce(raw, '{}'::jsonb) @> %s)",
        (Jsonb(patch), video_id, Jsonb(patch)),
    )


def resolve_requests(conn: psycopg.Connection, client: YouTubeClient) -> tuple[int, int]:
    """SPEC006 / RF7 — Turn the handles added from the admin panel into channels.

    Returns (resolved, failed). A quota error stops here and is raised to the caller.
    """
    resolved = failed = 0
    for handle, name, review_note in conn.execute(
        "select handle, name, review_note from public.youtube_channel_requests "
        "order by requested_at"
    ).fetchall():
        try:
            channel = client.channel_by_handle(handle)
        except QuotaExceededError:
            raise
        except YouTubeError as exc:
            channel, error = None, redact(str(exc))[:500]
        else:
            error = None if channel else "channel not found"
        if channel is None:
            conn.execute(
                "update public.youtube_channel_requests set last_error = %s where handle = %s",
                (error, handle),
            )
            failed += 1
            continue
        conn.execute(
            """
            insert into public.youtube_channels
              (channel_id, handle, name, uploads_playlist_id, enabled, review_note)
            values (%s, %s, %s, %s, true, %s)
            on conflict (channel_id) do update set
              handle = excluded.handle, name = excluded.name, enabled = true,
              review_note = excluded.review_note
            """,
            (channel.channel_id, handle, name, channel.uploads_playlist_id, review_note),
        )
        conn.execute("delete from public.youtube_channel_requests where handle = %s", (handle,))
        log.info("resolved %s -> %s", handle, channel.channel_id)
        resolved += 1
    return resolved, failed


def run_youtube_sync(
    conn: psycopg.Connection,
    client: YouTubeClient,
    stats: dict,
    known_repos: frozenset[str],
    now: datetime | None = None,
) -> None:
    now = now or datetime.now(UTC)
    rt = load_runtime(conn)
    try:
        resolved, unresolved = resolve_requests(conn, client)
    except QuotaExceededError as exc:
        log.warning("YouTube quota exhausted while resolving new channels: %s", exc)
        raise YouTubeError("quota exceeded") from None
    if resolved or unresolved:
        log.info("new channels: %d resolved, %d not found", resolved, unresolved)
    channels = conn.execute(
        "select channel_id, handle, uploads_playlist_id, last_video_at "
        "from public.youtube_channels where enabled order by handle"
    ).fetchall()

    seen = upserted = out_of_scope = links_removed = candidates = deprecated = failed = 0
    for i, (channel_id, handle, uploads, last_video_at) in enumerate(channels):
        try:
            latest = client.latest_video_ids(uploads, rt.youtube_max_results)
            recent = [
                r[0]
                for r in conn.execute(
                    "select external_id from public.documents where source_kind = 'youtube' "
                    "and raw ->> 'channelId' = %s and status <> 'deprecated' "
                    "and published_at > %s",
                    (channel_id, now - timedelta(days=rt.alert_ttl_days)),
                ).fetchall()
            ]
            videos = client.videos(list(dict.fromkeys(latest + recent)))
        except QuotaExceededError as exc:
            log.warning("YouTube quota exhausted at %s: %s", handle, exc)
            for ch_id, *_ in channels[i:]:
                conn.execute(
                    "update public.youtube_channels set last_error = %s where channel_id = %s",
                    ("quota exceeded", ch_id),
                )
            failed += len(channels) - i
            break
        except YouTubeError as exc:
            log.warning("channel %s failed: %s", handle, exc)
            conn.execute(
                "update public.youtube_channels set last_error = %s where channel_id = %s",
                (redact(str(exc))[:500], channel_id),
            )
            failed += 1
            continue

        returned = {v.video_id for v in videos}
        gone = [vid for vid in recent if vid not in returned]
        if gone:
            deprecated += conn.execute(
                "update public.documents set status = 'deprecated' "
                "where source_kind = 'youtube' and external_id = any(%s)",
                (gone,),
            ).rowcount

        # Applied on every run, not only the first: otherwise the old videos still listed in
        # the playlist would be ingested on the second run.
        cutoff = now - timedelta(days=rt.first_run_days)
        newest = last_video_at
        for v in videos:
            if v.channel_id != channel_id or v.published_at < cutoff:
                continue
            seen += 1
            if is_out_of_scope(v.title, rt.ps5_terms, rt.other_platform_terms):
                out_of_scope += 1
                conn.execute(
                    "delete from public.documents where source_kind = 'youtube' "
                    "and external_id = %s",
                    (v.video_id,),
                )
                continue
            description, removed = strip_banned_urls(v.description)
            links_removed += removed
            changed = upsert_document(
                conn,
                source_kind="youtube",
                external_id=v.video_id,
                source_url=watch_url(v.video_id),
                title=v.title,
                author=v.channel_title,
                content=f"{v.title}\n\n{description}",
                published_at=v.published_at,
                raw={
                    "videoId": v.video_id,
                    "channelId": v.channel_id,
                    "channelTitle": v.channel_title,
                    "handle": handle,
                    "publishedAt": v.published_at.isoformat(),
                    "durationSeconds": v.duration_seconds,
                    "liveBroadcastContent": "live" if v.live else "none",
                },
                now=now,
                other_platform_terms=rt.other_platform_terms,
                ps5_terms=rt.ps5_terms,
            )
            upserted += changed
            refresh_video_raw(conn, v.video_id, v.duration_seconds, v.live)
            candidates += propose_candidates(
                conn, github_repos_in(description), f"youtube:{handle}", known_repos, now
            )
            if newest is None or v.published_at > newest:
                newest = v.published_at

        conn.execute(
            "update public.youtube_channels set last_video_at = %s, last_error = null "
            "where channel_id = %s",
            (newest, channel_id),
        )

    update_queue(conn)

    stats["items_seen"] = seen
    stats["items_upserted"] = upserted
    log.info(
        "youtube: %d channels, %d videos seen, %d written, %d out of scope (not PS5), "
        "%d banned links removed, %d deprecated, %d new candidates, %d units, %d failed",
        len(channels),
        seen,
        upserted,
        out_of_scope,
        links_removed,
        deprecated,
        candidates,
        client.units,
        failed,
    )
    if channels and failed == len(channels):
        raise YouTubeError("every channel failed")
