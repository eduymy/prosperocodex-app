"""Command line entry point: `python -m workers <job>`."""

import argparse
import logging

from workers import db
from workers.config import ConfigError, load_settings
from workers.jobs import alerts, github, healthcheck
from workers.jobs import index as index_job
from workers.redact import redact

JOBS = {
    "healthcheck": healthcheck.run,
    "github-sync": github.sync,
    "github-discover": github.discover,
    "catalog-sync": alerts.catalog_sync,
    "youtube-sync": alerts.youtube_sync,
    "alerts-build": alerts.build,
    "index": index_job.run,
}
NEEDS_GITHUB = {"github-sync", "github-discover", "catalog-sync"}
NEEDS_YOUTUBE = {"youtube-sync"}
NEEDS_GEMINI = {"index"}

log = logging.getLogger("workers")


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # one line per request is too noisy
    parser = argparse.ArgumentParser(prog="workers")
    parser.add_argument("job", choices=sorted(JOBS))
    args = parser.parse_args(argv)

    try:
        settings = load_settings()
        if args.job in NEEDS_GITHUB and not settings.github_token:
            raise ConfigError("GITHUB_TOKEN is not set (locally: `gh auth token`)")
        if args.job in NEEDS_YOUTUBE and not settings.youtube_api_key:
            raise ConfigError("YOUTUBE_API_KEY is not set")
        if args.job in NEEDS_GEMINI and not settings.gemini_api_key:
            raise ConfigError("GEMINI_API_KEY is not set")
    except ConfigError as exc:
        log.error("%s", exc)
        return 2

    def redactor(text: str) -> str:
        return redact(
            text,
            settings.database_url,
            settings.github_token,
            settings.youtube_api_key,
            settings.gemini_api_key,
        )

    try:
        conn = db.connect(settings.database_url)
    except Exception as exc:
        log.error("cannot connect to the database: %s", redactor(f"{type(exc).__name__}: {exc}"))
        return 1

    try:
        with conn, db.tracked_run(conn, args.job, redactor) as stats:
            JOBS[args.job](conn, stats, settings)
    except Exception as exc:
        log.error("job %s failed: %s", args.job, redactor(f"{type(exc).__name__}: {exc}"))
        return 1

    log.info("job %s finished: %s", args.job, stats)
    return 0
