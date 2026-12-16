"""alerts-config-sync (SPEC005 / RF4): copy the validated alerts.yaml into the alert_* tables.

Idempotent: only rows that really change are written. What disappears from the YAML is deleted
together with its derived data (documents, catalog apps and, by cascade, alerts). Internal state
(last_sha, last_error, last_video_at) is never overwritten.
"""

import logging

import psycopg

from workers.alerts.config import AlertsConfig
from workers.config import ConfigError
from workers.youtube.client import YouTubeClient

log = logging.getLogger("workers.alerts")

_UPSERT_SETTINGS = """
insert into public.alert_settings
  (id, alert_ttl_days, half_life_hours, first_run_days, youtube_max_results,
   release_alert_categories, ps5_terms, other_platform_terms)
values (1, %s, %s, %s, %s, %s, %s, %s)
on conflict (id) do update set
  alert_ttl_days = excluded.alert_ttl_days, half_life_hours = excluded.half_life_hours,
  first_run_days = excluded.first_run_days, youtube_max_results = excluded.youtube_max_results,
  release_alert_categories = excluded.release_alert_categories,
  ps5_terms = excluded.ps5_terms, other_platform_terms = excluded.other_platform_terms
where (alert_settings.alert_ttl_days, alert_settings.half_life_hours,
       alert_settings.first_run_days, alert_settings.youtube_max_results,
       alert_settings.release_alert_categories, alert_settings.ps5_terms,
       alert_settings.other_platform_terms)
  is distinct from
      (excluded.alert_ttl_days, excluded.half_life_hours, excluded.first_run_days,
       excluded.youtube_max_results, excluded.release_alert_categories, excluded.ps5_terms,
       excluded.other_platform_terms)
"""

_UPSERT_TYPE = """
insert into public.alert_types (type, label, weight, keywords, enabled)
values (%s, %s, %s, %s, %s)
on conflict (type) do update set
  label = excluded.label, weight = excluded.weight, keywords = excluded.keywords,
  enabled = excluded.enabled
where (alert_types.label, alert_types.weight, alert_types.keywords, alert_types.enabled)
  is distinct from (excluded.label, excluded.weight, excluded.keywords, excluded.enabled)
"""

_UPSERT_CHANNEL = """
insert into public.youtube_channels
  (channel_id, handle, name, uploads_playlist_id, enabled, review_note)
values (%s, %s, %s, %s, %s, %s)
on conflict (channel_id) do update set
  handle = excluded.handle, name = excluded.name, enabled = excluded.enabled,
  review_note = excluded.review_note
where (youtube_channels.handle, youtube_channels.name, youtube_channels.enabled,
       youtube_channels.review_note)
  is distinct from (excluded.handle, excluded.name, excluded.enabled, excluded.review_note)
"""

_UPSERT_CATALOG = """
insert into public.catalog_sources (id, kind, name, repo, path, enabled, review_note)
values (%s, %s, %s, %s, %s, %s, %s)
on conflict (id) do update set
  kind = excluded.kind, name = excluded.name, repo = excluded.repo, path = excluded.path,
  enabled = excluded.enabled, review_note = excluded.review_note
where (catalog_sources.kind, catalog_sources.name, catalog_sources.repo, catalog_sources.path,
       catalog_sources.enabled, catalog_sources.review_note)
  is distinct from (excluded.kind, excluded.name, excluded.repo, excluded.path,
                    excluded.enabled, excluded.review_note)
"""


def _sync_channels(
    conn: psycopg.Connection, config: AlertsConfig, youtube: YouTubeClient | None
) -> int:
    changed = 0
    keep: list[str] = []
    for ch in config.channels:
        row = conn.execute(
            "select channel_id, uploads_playlist_id from public.youtube_channels "
            "where lower(handle) = lower(%s)",
            (ch.handle,),
        ).fetchone()
        if row:
            channel_id, uploads = row
        else:
            if youtube is None:
                raise ConfigError(
                    f"YOUTUBE_API_KEY is needed to resolve the new channel {ch.handle}"
                )
            resolved = youtube.channel_by_handle(ch.handle)
            if resolved is None:
                raise ConfigError(f"youtube_channels {ch.handle}: channel not found")
            channel_id, uploads = resolved.channel_id, resolved.uploads_playlist_id
            log.info("resolved %s -> %s", ch.handle, channel_id)
        keep.append(channel_id)
        changed += conn.execute(
            _UPSERT_CHANNEL, (channel_id, ch.handle, ch.name, uploads, ch.enabled, ch.review_note)
        ).rowcount

    removed = conn.execute(
        "select channel_id, handle from public.youtube_channels where not (channel_id = any(%s))",
        (keep,),
    ).fetchall()
    for channel_id, handle in removed:
        docs = conn.execute(
            "delete from public.documents where source_kind = 'youtube' "
            "and raw ->> 'channelId' = %s",
            (channel_id,),
        ).rowcount
        conn.execute("delete from public.youtube_channels where channel_id = %s", (channel_id,))
        log.info("channel %s removed with %d videos", handle, docs)
        changed += 1
    return changed


def _sync_catalogs(conn: psycopg.Connection, config: AlertsConfig) -> int:
    changed = 0
    for cat in config.catalogs:
        previous = conn.execute(
            "select kind, repo, path from public.catalog_sources where id = %s", (cat.id,)
        ).fetchone()
        if previous and tuple(previous) != (cat.kind, cat.repo, cat.path):
            # Different catalog behind the same id: start over (no "new app" flood either).
            conn.execute("delete from public.catalog_apps where source_id = %s", (cat.id,))
            conn.execute(
                "update public.catalog_sources set last_sha = null where id = %s", (cat.id,)
            )
        changed += conn.execute(
            _UPSERT_CATALOG,
            (cat.id, cat.kind, cat.name, cat.repo, cat.path, cat.enabled, cat.review_note),
        ).rowcount
    changed += conn.execute(
        "delete from public.catalog_sources where not (id = any(%s))",
        ([c.id for c in config.catalogs],),
    ).rowcount
    return changed


def run_config_sync(
    conn: psycopg.Connection,
    config: AlertsConfig,
    stats: dict,
    youtube: YouTubeClient | None = None,
) -> None:
    """Make the alert_* tables mirror the YAML, in a single transaction."""
    s = config.settings
    with conn.transaction():
        changed = conn.execute(
            _UPSERT_SETTINGS,
            (
                s.alert_ttl_days,
                s.half_life_hours,
                s.first_run_days,
                s.youtube_max_results,
                list(s.release_alert_categories),
                list(s.ps5_terms),
                list(s.other_platform_terms),
            ),
        ).rowcount
        for t in config.types:
            changed += conn.execute(
                _UPSERT_TYPE, (t.type, t.label, t.weight, list(t.keywords), t.enabled)
            ).rowcount
        changed += _sync_channels(conn, config, youtube)
        changed += _sync_catalogs(conn, config)

    stats["items_seen"] = 1 + len(config.types) + len(config.channels) + len(config.catalogs)
    stats["items_upserted"] = changed
    log.info("alerts config: %d rows changed", changed)
