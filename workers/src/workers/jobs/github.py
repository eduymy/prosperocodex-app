"""Job entry points for SPEC002 (github-sync, github-discover)."""

import psycopg

from workers.config import ConfigError, Settings
from workers.github.client import GitHubClient
from workers.github.config import load_config
from workers.github.discover import run_discover
from workers.github.sync import run_sync


def _client(settings: Settings) -> GitHubClient:
    if not settings.github_token:
        raise ConfigError("GITHUB_TOKEN is not set (locally: `gh auth token`)")
    return GitHubClient(settings.github_token)


def sync(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    config = load_config(conn)
    with _client(settings) as client:
        run_sync(conn, client, config, stats, budget_seconds=settings.github_sync_budget_seconds)


def discover(conn: psycopg.Connection, stats: dict, settings: Settings) -> None:
    config = load_config(conn)
    with _client(settings) as client:
        run_discover(conn, client, config, stats)
