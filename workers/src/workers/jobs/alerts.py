"""Job entry points for SPEC005 (catalog-sync, youtube-sync, alerts-build).

The alerts configuration lives in the database and is edited from the admin panel (SPEC006).
"""

import psycopg

from workers.alerts.build import run_alerts_build
from workers.catalogs.sync import RawFetcher, run_catalog_sync
from workers.config import ConfigError, Settings
from workers.github.client import GitHubClient
from workers.youtube.client import YouTubeClient
from workers.youtube.sync import run_youtube_sync


def known_repos(conn: psycopg.Connection) -> frozenset[str]:
    """Lower-case repos never proposed again: followed, ignored, and the ones the catalog followed
    and the admin dropped (SPEC030 / D10). Any other dropped repo can come back as a candidate."""
    rows = conn.execute(
        "select lower(full_name) from public.github_repos where tracked or origin = 'catalog' "
        "union select lower(full_name) from public.github_candidates where state = 'ignored'"
    ).fetchall()
    return frozenset(r[0] for r in rows)


def catalog_sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    if not settings.github_token:
        raise ConfigError("GITHUB_TOKEN is not set (locally: `gh auth token`)")
    with GitHubClient(settings.github_token) as gh, RawFetcher() as raw:
        run_catalog_sync(conn, gh, raw, stats, known_repos(conn))


def youtube_sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    if not settings.youtube_api_key:
        raise ConfigError("YOUTUBE_API_KEY is not set")
    with YouTubeClient(settings.youtube_api_key) as youtube:
        run_youtube_sync(conn, youtube, stats, known_repos(conn))


def build(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    run_alerts_build(conn, stats)
