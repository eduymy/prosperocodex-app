"""Job entry points for SPEC005 (alerts-config-sync, catalog-sync, youtube-sync, alerts-build)."""

import psycopg

from workers.alerts.build import run_alerts_build
from workers.alerts.config import load_config
from workers.alerts.config_sync import run_config_sync
from workers.catalogs.sync import RawFetcher, run_catalog_sync
from workers.config import ConfigError, Settings
from workers.github.client import GitHubClient
from workers.github.config import load_config as load_github_config
from workers.youtube.client import YouTubeClient
from workers.youtube.sync import run_youtube_sync


def _known_repos() -> frozenset[str]:
    """Tracked and ignored repos (lower case): never proposed again as candidates."""
    github = load_github_config()
    return github.tracked_names | github.ignored


def config_sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    config = load_config()
    if settings.youtube_api_key:
        with YouTubeClient(settings.youtube_api_key) as youtube:
            run_config_sync(conn, config, stats, youtube)
    else:  # fine as long as every channel is already resolved in the database
        run_config_sync(conn, config, stats)


def catalog_sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    if not settings.github_token:
        raise ConfigError("GITHUB_TOKEN is not set (locally: `gh auth token`)")
    with GitHubClient(settings.github_token) as gh, RawFetcher() as raw:
        run_catalog_sync(conn, gh, raw, stats, _known_repos())


def youtube_sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    if not settings.youtube_api_key:
        raise ConfigError("YOUTUBE_API_KEY is not set")
    with YouTubeClient(settings.youtube_api_key) as youtube:
        run_youtube_sync(conn, youtube, stats, _known_repos())


def build(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    run_alerts_build(conn, stats)
