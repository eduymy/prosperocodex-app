"""Candidate queue and automatic following of ProsperoStore (SPEC030 / RF1, RF2, RF4).

The rules live in the database (`follow_catalog_apps`, `recompute_candidate_queue`); the workers
call them and complete the held candidates with what GitHub knows about them.
"""

import json
import logging
from collections import Counter
from datetime import datetime, timedelta

import psycopg

from workers.github.client import GitHubClient

log = logging.getLogger("workers.candidates")

COMPLETE_LIMIT = 100  # candidates asked to GitHub in one run (5 GraphQL calls)
COMPLETE_BATCH = 20
STARS_REFRESH = timedelta(days=7)

# Never checked, or waiting for stars and not asked this week. A candidate GitHub does not know
# stays `unknown` with a check date and is never asked again.
_TO_COMPLETE = """
select id, full_name from public.github_candidates
 where full_name ~ '^[^/]+/[^/]+$'
   and ((state = 'pending' and stars is null and metrics_checked_at is null)
        or (state = 'held' and held_reason = 'unknown' and metrics_checked_at is null)
        or (state = 'held' and held_reason = 'stars'
            and (metrics_checked_at is null or metrics_checked_at <= %s)))
 order by metrics_checked_at nulls first, first_seen_at, lower(full_name)
 limit %s
"""

_FIELDS = (
    "{ stargazerCount description pushedAt "
    "repositoryTopics(first: 20) { nodes { topic { name } } } }"
)


def recompute_queue(conn: psycopg.Connection) -> tuple[int, int]:
    """(moved to the queue, moved to hold)."""
    return conn.execute("select queued, held from public.recompute_candidate_queue()").fetchone()


def queue_totals(conn: psycopg.Connection) -> tuple[int, int]:
    """(pending, held) candidates."""
    return conn.execute(
        "select count(*) filter (where state = 'pending'), count(*) filter (where state = 'held') "
        "from public.github_candidates"
    ).fetchone()


def follow_catalog_apps(conn: psycopg.Connection) -> Counter:
    """Outcomes of `follow_catalog_apps()` (followed, queued_sensitive...)."""
    return Counter(
        result
        for (result,) in conn.execute("select result from public.follow_catalog_apps()").fetchall()
    )


def complete_candidates(
    conn: psycopg.Connection, gh: GitHubClient, now: datetime, limit: int = COMPLETE_LIMIT
) -> tuple[int, int]:
    """Fill stars, description, push date and topics. Returns (found, not found)."""
    rows = conn.execute(_TO_COMPLETE, (now - STARS_REFRESH, limit)).fetchall()
    found = missing = 0
    for start in range(0, len(rows), COMPLETE_BATCH):
        batch = rows[start : start + COMPLETE_BATCH]
        parts = []
        for i, (_, name) in enumerate(batch):
            owner, repo = name.split("/", 1)
            parts.append(
                f"r{i}: repository(owner: {json.dumps(owner)}, name: {json.dumps(repo)}) {_FIELDS}"
            )
        data, errors = gh.graphql("query {\n  " + "\n  ".join(parts) + "\n}")
        gone = {e["path"][0] for e in errors if e.get("type") == "NOT_FOUND" and e.get("path")}
        updates, lost = [], []
        for i, (candidate_id, _) in enumerate(batch):
            node = data.get(f"r{i}")
            if node:
                topics = (node.get("repositoryTopics") or {}).get("nodes", [])
                updates.append(
                    (
                        node.get("stargazerCount"),
                        node.get("description"),
                        node.get("pushedAt"),
                        [t["topic"]["name"] for t in topics],
                        now,
                        candidate_id,
                    )
                )
            elif f"r{i}" in gone:  # any other error: asked again next run
                lost.append((now, candidate_id))
        with conn.transaction(), conn.cursor() as cur:
            cur.executemany(
                "update public.github_candidates set stars = %s, "
                "description = coalesce(%s, description), pushed_at = %s, topics = %s, "
                "metrics_checked_at = %s where id = %s",
                updates,
            )
            cur.executemany(
                "update public.github_candidates set stars = null, metrics_checked_at = %s "
                "where id = %s",
                lost,
            )
        found += len(updates)
        missing += len(lost)
    return found, missing


def _step(conn: psycopg.Connection, what: str, action):
    """Run one step in its own transaction; a failure is logged and never stops the ingestion."""
    try:
        with conn.transaction():
            return action()
    except Exception as exc:  # the alerts must be built anyway
        log.error("candidates: %s failed: %s", what, type(exc).__name__)
        return None


def update_queue(conn: psycopg.Connection) -> None:
    """Apply the queue rules to what has just been stored."""
    moved = _step(conn, "queue rules", lambda: recompute_queue(conn))
    totals = _step(conn, "queue totals", lambda: queue_totals(conn))
    if moved and totals:
        log.info(
            "candidates: %d back to the queue, %d put on hold; now %d in the queue, %d on hold",
            *moved,
            *totals,
        )


def follow_and_complete(conn: psycopg.Connection, gh: GitHubClient, now: datetime) -> None:
    """The catalog-sync part: follow ProsperoStore, apply the rules and complete the held ones."""
    outcomes = _step(conn, "automatic following", lambda: follow_catalog_apps(conn))
    if outcomes is not None:
        log.info(
            "catalog following: %d followed, %d sensitive to the queue, %d lures on hold",
            outcomes["followed"],
            outcomes["queued_sensitive"],
            outcomes["held_lure"],
        )
    # Before asking GitHub, so that candidates without stars are already on hold.
    _step(conn, "queue rules", lambda: recompute_queue(conn))
    # Not inside a step transaction: every batch commits on its own.
    try:
        found, missing = complete_candidates(conn, gh, now)
        log.info("candidates: %d completed, %d not found on GitHub", found, missing)
    except Exception as exc:
        log.error("candidates: completion failed: %s", type(exc).__name__)
    update_queue(conn)
