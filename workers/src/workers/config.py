"""Runtime configuration from the environment (.env is loaded in local development)."""

import os
from dataclasses import dataclass

from dotenv import load_dotenv


class ConfigError(RuntimeError):
    pass


@dataclass(frozen=True)
class Settings:
    database_url: str
    github_token: str | None = None
    youtube_api_key: str | None = None


def load_settings() -> Settings:
    load_dotenv()  # no-op if there is no .env (e.g. GitHub Actions)
    database_url = os.environ.get("DATABASE_URL", "").strip()
    if not database_url:
        raise ConfigError("DATABASE_URL is not set")
    return Settings(
        database_url=database_url,
        github_token=os.environ.get("GITHUB_TOKEN", "").strip() or None,
        youtube_api_key=os.environ.get("YOUTUBE_API_KEY", "").strip() or None,
    )
