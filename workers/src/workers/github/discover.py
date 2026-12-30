"""github-discover job (SPEC002 / RF11): propose new repos in a private review queue."""

import logging
import os
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path

import psycopg

from workers.candidates import update_queue
from workers.github.client import GitHubClient, RateLimitExhaustedError
from workers.github.config import GitHubConfig

log = logging.getLogger("workers.github")


@dataclass
class Candidate:
    full_name: str
    description: str | None
    html_url: str | None
    stars: int
    pushed_at: datetime | None
    topics: list[str]
    matched_by: set[str] = field(default_factory=set)
    sensitive: bool = False


@dataclass(frozen=True)
class Query:
    label: str
    q: str
    sensitive: bool


def build_queries(config: GitHubConfig, now: datetime) -> list[Query]:
    since = (now - timedelta(days=config.discovery.max_age_days)).date().isoformat()
    common = f"fork:false archived:false pushed:>={since}"
    if config.discovery.min_stars:
        common += f" stars:>={config.discovery.min_stars}"
    queries = []
    for group in config.discovery.topic_groups:
        for topic in group.topics:
            terms = " ".join(f"topic:{t}" for t in topic.split("+"))
            queries.append(Query(f"topic:{topic}", f"{terms} {common}", group.sensitive))
    for text in config.discovery.text_queries:
        queries.append(Query(f"text:{text}", f"{text} {common}", False))
    return queries


def _accept(item: dict, cutoff: datetime, min_stars: int) -> bool:
    if item.get("fork") or item.get("archived"):
        return False
    if (item.get("stargazers_count") or 0) < min_stars:
        return False
    pushed = item.get("pushed_at")
    return bool(pushed) and datetime.fromisoformat(pushed.replace("Z", "+00:00")) >= cutoff


def collect_candidates(
    client: GitHubClient, config: GitHubConfig, now: datetime
) -> tuple[dict[str, Candidate], bool]:
    """Run every query. Returns (candidates by lower-case name, completed)."""
    cutoff = now - timedelta(days=config.discovery.max_age_days)
    known = config.tracked_names | config.ignored | config.unfollowed
    found: dict[str, Candidate] = {}
    for query in build_queries(config, now):
        try:
            items = client.search_repositories(query.q, config.discovery.max_results_per_query)
        except RateLimitExhaustedError:
            log.warning("search quota exhausted: discovery continues in the next run")
            return found, False
        for item in items:
            key = item["full_name"].lower()
            if key in known or not _accept(item, cutoff, config.discovery.min_stars):
                continue
            cand = found.get(key)
            if cand is None:
                cand = found[key] = Candidate(
                    full_name=item["full_name"],
                    description=item.get("description"),
                    html_url=item.get("html_url"),
                    stars=item.get("stargazers_count") or 0,
                    pushed_at=datetime.fromisoformat(item["pushed_at"].replace("Z", "+00:00")),
                    topics=item.get("topics") or [],
                )
            cand.matched_by.add(query.label)
            cand.sensitive = cand.sensitive or query.sensitive
    return found, True


def store_candidates(
    conn: psycopg.Connection, candidates: dict[str, Candidate], now: datetime
) -> list[Candidate]:
    """Upsert candidates; return the ones seen for the first time."""
    new = []
    for cand in candidates.values():
        (inserted,) = conn.execute(
            """
            insert into public.github_candidates as c
              (full_name, description, html_url, stars, pushed_at, topics, matched_by, sensitive,
               first_seen_at, last_seen_at)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            on conflict (lower(full_name)) do update set
              description = excluded.description, html_url = excluded.html_url,
              stars = excluded.stars, pushed_at = excluded.pushed_at, topics = excluded.topics,
              matched_by = array(select distinct unnest(c.matched_by || excluded.matched_by)),
              sensitive = c.sensitive or excluded.sensitive,
              last_seen_at = excluded.last_seen_at
            returning (xmax = 0)
            """,
            (
                cand.full_name,
                cand.description,
                cand.html_url,
                cand.stars,
                cand.pushed_at,
                cand.topics,
                sorted(cand.matched_by),
                cand.sensitive,
                now,
                now,
            ),
        ).fetchone()
        if inserted:
            new.append(cand)
    return new


def sync_states(conn: psycopg.Connection, config: GitHubConfig) -> None:
    """Reflect review decisions taken in the YAML."""
    conn.execute(
        "update public.github_candidates set state = 'approved' where lower(full_name) = any(%s)",
        (sorted(config.tracked_names),),
    )
    conn.execute(
        "update public.github_candidates set state = 'ignored' where lower(full_name) = any(%s)",
        (sorted(config.ignored),),
    )


def render_summary(
    new: list[Candidate],
    completed: bool,
    limit: int = 50,
    counts: tuple[int, int] | None = None,
) -> str:
    """`counts`: how many of the new ones are in the queue and on hold."""
    lines = ["## Prospero Codex — nuevos candidatos de GitHub", ""]
    if new and counts:
        lines += [f"En la cola: {counts[0]} · En espera: {counts[1]}", ""]
    if not new:
        lines.append("No hay candidatos nuevos.")
    else:
        lines += [
            "| | Repo | ★ | Último push | Encontrado por |",
            "|---|---|---|---|---|",
        ]
        ordered = sorted(new, key=lambda c: (not c.sensitive, -c.stars, c.full_name.lower()))
        for c in ordered[:limit]:
            flag = "⚠️ **sensible**" if c.sensitive else ""
            pushed = c.pushed_at.date().isoformat() if c.pushed_at else "-"
            matched = ", ".join(sorted(c.matched_by))
            lines.append(
                f"| {flag} | [{c.full_name}]({c.html_url}) | {c.stars} | {pushed} | {matched} |"
            )
        if len(ordered) > limit:
            lines += ["", f"_… y {len(ordered) - limit} candidatos más en `github_candidates`._"]
        lines += [
            "",
            "**Revisión** en el panel de administración (`/admin/revisar/candidatos`):",
            "- Aprobar: elegir su categoría.",
            "- Rechazar: ignorarlo con un motivo.",
            "- ⚠️ En los sensibles, comprobar antes que no enlazan juegos ni PKGs.",
        ]
    if not completed:
        lines += [
            "",
            "_Cuota de búsqueda agotada: el resto se completará en la próxima ejecución._",
        ]
    return "\n".join(lines) + "\n"


def run_discover(
    conn: psycopg.Connection,
    client: GitHubClient,
    config: GitHubConfig,
    stats: dict,
    now: datetime | None = None,
    summary_path: str | None = None,
) -> list[Candidate]:
    now = now or datetime.now(UTC)
    candidates, completed = collect_candidates(client, config, now)
    new = store_candidates(conn, candidates, now)
    sync_states(conn, config)
    update_queue(conn)
    queued, held = conn.execute(
        "select count(*) filter (where state = 'pending'), count(*) filter (where state = 'held') "
        "from public.github_candidates where lower(full_name) = any(%s)",
        ([c.full_name.lower() for c in new],),
    ).fetchone()
    stats["items_seen"] = len(candidates)
    stats["items_upserted"] = len(new)

    summary = render_summary(new, completed, config.discovery.summary_limit, (queued, held))
    path = summary_path or os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with Path(path).open("a", encoding="utf-8") as fh:
            fh.write(summary)
    log.info("github-discover: %d candidates seen, %d new", len(candidates), len(new))
    return new
