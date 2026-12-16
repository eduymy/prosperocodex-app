"""Command line entry point: `python -m workers <job>`."""

import argparse
import logging

from workers import db
from workers.config import ConfigError, load_settings
from workers.firmware_matrix.config import ConfigError as MatrixConfigError
from workers.firmware_matrix.config import load_matrix
from workers.github.config import ConfigError as GitHubConfigError
from workers.github.config import load_config
from workers.jobs import firmware, github, healthcheck
from workers.redact import redact

JOBS = {
    "healthcheck": healthcheck.run,
    "github-sync": github.sync,
    "github-discover": github.discover,
    "firmware-sync": firmware.sync,
}
# Jobs whose config can be validated offline with --check (no database, no secrets).
CHECKS = {"firmware-sync": load_matrix}
NEEDS_GITHUB = {"github-sync", "github-discover"}

log = logging.getLogger("workers")


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # one line per request is too noisy
    parser = argparse.ArgumentParser(prog="workers")
    parser.add_argument("job", choices=sorted(JOBS))
    parser.add_argument(
        "--check", action="store_true", help="only validate the job's config (no database)"
    )
    args = parser.parse_args(argv)

    if args.check:
        if args.job not in CHECKS:
            log.error("--check is not available for %s", args.job)
            return 2
        try:
            CHECKS[args.job]()
        except (MatrixConfigError, GitHubConfigError) as exc:
            log.error("%s", exc)
            return 2
        log.info("%s config is valid", args.job)
        return 0

    try:
        if args.job in CHECKS:
            CHECKS[args.job]()  # validate the YAML before touching the database (SPEC004 / RF2)
        settings = load_settings()
        if args.job in NEEDS_GITHUB:
            load_config()  # validate the YAML before touching the database (SPEC002 / CA6)
            if not settings.github_token:
                raise ConfigError("GITHUB_TOKEN is not set (locally: `gh auth token`)")
    except (ConfigError, GitHubConfigError, MatrixConfigError) as exc:
        log.error("%s", exc)
        return 2

    def redactor(text: str) -> str:
        return redact(text, settings.database_url, settings.github_token)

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
