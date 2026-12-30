"""github-sync job (SPEC002 / RF5–RF8): tracked repos, metrics, snapshots, README and releases.

SPEC030 / D8: metrics are read for every repo in batches; README and releases only when the repo
has changed since its last complete read, or once every few days. A run stops reading when its time
or call budget is spent and the next one goes on.
"""

import base64
import hashlib
import json
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import psycopg
from psycopg.types.json import Jsonb

from workers.firmware_extract import FIRMWARE_RULES_VERSION, extract_firmware_range
from workers.github.client import (
    GitHubClient,
    GitHubError,
    NotFoundError,
    RateLimitExhaustedError,
)
from workers.github.config import GitHubConfig

log = logging.getLogger("workers.github")

BATCH_SIZE = 20
RELEASES_PER_REPO = 10
RELEASES_PAGE_SIZE = 100
RELEASE_MAX_PAGES = 3  # how far back to look for a release that declares a firmware range

REFRESH_EVERY = timedelta(days=7)  # a repo is read again at least this often
REFRESH_SPREAD_HOURS = 96  # each repo is due up to this much earlier, so they do not pile up
DEFAULT_BUDGET_SECONDS = 480
# The Actions token allows 1,000 requests an hour, shared with the other jobs.
MAX_CALLS = 700

_FRAGMENT = """
fragment RepoFields on Repository {
  nameWithOwner description url isArchived pushedAt stargazerCount forkCount
  issues(states: OPEN) { totalCount }
  licenseInfo { spdxId }
  repositoryTopics(first: 20) { nodes { topic { name } } }
  releases { totalCount }
  latestRelease { tagName publishedAt }
  defaultBranchRef {
    target { ... on Commit { committedDate history(since: $since) { totalCount } } }
  }
}
"""


@dataclass
class RepoRow:
    id: str
    full_name: str
    content_read_at: datetime | None = None
    content_signature: str | None = None


@dataclass
class Doc:
    external_id: str
    source_url: str
    title: str | None
    author: str | None
    content: str
    published_at: datetime
    status: str
    raw: dict


@dataclass
class Releases:
    docs: list[Doc]
    gone: list[str]  # external ids of stored releases that GitHub no longer lists
    rate_limited: bool = False
    complete: bool = True  # False: read it again in the next run


def doc_prefix(full_name: str) -> str:
    return f"{full_name.lower()}:"


def normalize(text: str | None) -> str:
    return (text or "").replace("\r\n", "\n").strip()


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _parse_dt(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else None


# ---- RF5: tracked repos (config from the database since SPEC006) -----------------------


def sync_tracked(conn: psycopg.Connection, config: GitHubConfig) -> list[RepoRow]:
    """The repos to sync. Following and unfollowing happens in the database (panel and catalog):
    this job never changes `tracked`."""
    rows = [
        RepoRow(*row)
        for row in conn.execute(
            "select id::text, full_name, content_read_at, content_signature "
            "from public.github_repos where tracked and lower(full_name) = any(%s) "
            "order by lower(full_name)",
            ([t.repo.lower() for t in config.tracked],),
        ).fetchall()
    ]
    # Documents of untracked repos must never show up in search (idempotent).
    conn.execute(
        "delete from public.documents where source_kind = 'github' "
        "and split_part(external_id, ':', 1) in "
        "(select lower(full_name) from public.github_repos where not tracked)"
    )
    return rows


# ---- RF6: metrics ---------------------------------------------------------------------------


def build_metrics_query(names: list[str]) -> str:
    parts = []
    for i, name in enumerate(names):
        owner, repo = name.split("/", 1)
        parts.append(
            f"r{i}: repository(owner: {json.dumps(owner)}, name: {json.dumps(repo)}) "
            "{ ...RepoFields }"
        )
    return "query($since: GitTimestamp!) {\n  " + "\n  ".join(parts) + "\n}\n" + _FRAGMENT


def fetch_metrics(
    client: GitHubClient, names: list[str], now: datetime
) -> dict[str, dict[str, Any] | None]:
    """Return {full_name: metrics or None if not found}."""
    since = (now - timedelta(days=30)).isoformat()
    result: dict[str, dict[str, Any] | None] = {}
    for start in range(0, len(names), BATCH_SIZE):
        batch = names[start : start + BATCH_SIZE]
        data, _errors = client.graphql(build_metrics_query(batch), {"since": since})
        for i, name in enumerate(batch):
            node = data.get(f"r{i}")
            result[name] = _metrics_from_node(node) if node else None
    return result


def _metrics_from_node(node: dict) -> dict[str, Any]:
    target = (node.get("defaultBranchRef") or {}).get("target") or {}
    latest = node.get("latestRelease") or {}
    return {
        "description": node.get("description"),
        "html_url": node.get("url"),
        "license": (node.get("licenseInfo") or {}).get("spdxId"),
        "topics": [
            n["topic"]["name"] for n in (node.get("repositoryTopics") or {}).get("nodes", [])
        ],
        "stars": node.get("stargazerCount"),
        "forks": node.get("forkCount"),
        "open_issues": (node.get("issues") or {}).get("totalCount"),
        "archived": bool(node.get("isArchived")),
        "pushed_at": _parse_dt(node.get("pushedAt")),
        "last_commit_at": _parse_dt(target.get("committedDate")),
        "commits_30d": (target.get("history") or {}).get("totalCount"),
        "releases_count": (node.get("releases") or {}).get("totalCount"),
        "latest_release_tag": latest.get("tagName"),
        "latest_release_at": _parse_dt(latest.get("publishedAt")),
    }


_STORE_METRICS = """
update public.github_repos set
  description = %(description)s, html_url = %(html_url)s, license = %(license)s,
  topics = %(topics)s, stars = %(stars)s, forks = %(forks)s, open_issues = %(open_issues)s,
  archived = %(archived)s, pushed_at = %(pushed_at)s, last_commit_at = %(last_commit_at)s,
  commits_30d = %(commits_30d)s, releases_count = %(releases_count)s,
  latest_release_tag = %(latest_release_tag)s, latest_release_at = %(latest_release_at)s,
  last_synced_at = %(now)s,
  -- The error of a failed content read stays until a read succeeds.
  sync_error = case when content_read_at is not null and content_signature is null
                    then sync_error end
where id = %(id)s
"""

_SNAPSHOT = """
insert into public.github_repo_snapshots
  (repo_id, captured_at, stars, forks, commits_30d, releases_count, latest_release_at)
values (%(id)s, %(now)s, %(stars)s, %(forks)s, %(commits_30d)s, %(releases_count)s,
        %(latest_release_at)s)
"""


def _write_metrics(conn: psycopg.Connection, params: list[dict]) -> None:
    with conn.transaction(), conn.cursor() as cur:
        cur.executemany(_STORE_METRICS, params)  # pipelined: one round trip, not one per repo
        cur.executemany(_SNAPSHOT, params)


def store_metrics(
    conn: psycopg.Connection, found: list[tuple[RepoRow, dict[str, Any]]], now: datetime
) -> list[RepoRow]:
    """Store the metrics of every repo found. Returns the ones that could not be stored."""
    params = [{**m, "now": now, "id": repo.id} for repo, m in found]
    try:
        _write_metrics(conn, params)
        return []
    except psycopg.Error:  # one by one, so that a bad value only loses its own repo
        failed = []
        for (repo, _), values in zip(found, params, strict=True):
            try:
                _write_metrics(conn, [values])
            except psycopg.Error as exc:
                record_failure(conn, repo, f"{type(exc).__name__}: {exc}", now)
                failed.append(repo)
        return failed


def record_failure(conn: psycopg.Connection, repo: RepoRow, message: str, now: datetime) -> None:
    """A failed read keeps no signature, so it is retried; its date puts it behind the others."""
    log.error("%s: %s", repo.full_name, message[:500])
    conn.execute(
        "update public.github_repos set sync_error = %s, last_synced_at = %s, "
        "content_read_at = %s, content_signature = null where id = %s",
        (message[:500], now, now, repo.id),
    )


def mark_not_found(conn: psycopg.Connection, repos: list[RepoRow], now: datetime) -> None:
    """Deleted or private. Cleared signature: if it comes back, everything is read again."""
    if not repos:
        return
    for repo in repos:
        log.warning("%s: not found on GitHub", repo.full_name)
    conn.execute(
        "update public.github_repos set sync_error = %s, last_synced_at = %s, "
        "content_read_at = null, content_signature = null where id = any(%s::uuid[])",
        ("not found or not accessible", now, [r.id for r in repos]),
    )


def content_signature(m: dict[str, Any]) -> str:
    """What has to change on GitHub for README and releases to be read again."""
    keys = (
        "pushed_at",
        "releases_count",
        "latest_release_tag",
        "latest_release_at",
        "archived",
        "html_url",  # renamed or moved
    )
    return content_hash(json.dumps([m.get(k) for k in keys], default=str))


def reading_order(repos: list[RepoRow], signatures: dict[str, str], now: datetime) -> list[RepoRow]:
    """Repos to read in this run: never read, then badly overdue ones (so nobody waits for ever),
    then changed ones and then the periodic refresh; the longest waiting first in each group."""
    queue = []
    for repo in repos:
        if repo.id not in signatures:
            continue
        read_at = repo.content_read_at
        spread = int(content_hash(repo.full_name.lower())[:8], 16) % REFRESH_SPREAD_HOURS
        if read_at is None:
            group = 0
        elif now - read_at >= 2 * REFRESH_EVERY:
            group = 1
        elif repo.content_signature != signatures[repo.id]:
            group = 2
        elif now - read_at >= REFRESH_EVERY - timedelta(hours=spread):
            group = 3
        else:
            continue
        queue.append((group, read_at or now, repo.full_name.lower(), repo))
    return [item[-1] for item in sorted(queue, key=lambda item: item[:3])]


# ---- RF7/RF8: documents ---------------------------------------------------------------------


def upsert_documents(conn: psycopg.Connection, docs: list[Doc], now: datetime) -> int:
    """Insert or update the GitHub documents of a repo. Returns how many had content written.

    One query to see what is stored and pipelined writes: the database is far from the runner.
    """
    stored = {
        ext: (digest, source)
        for ext, digest, source in conn.execute(
            "select external_id, content_hash, firmware_source from public.documents "
            "where source_kind = 'github' and external_id = any(%s)",
            ([d.external_id for d in docs],),
        ).fetchall()
    }
    seen, inserts, updates = [], [], []
    for doc in docs:
        content = normalize(doc.content)
        digest = content_hash(content)
        existing = stored.get(doc.external_id)
        if existing and existing[0] == digest:
            # `raw` too: a renamed tag must reach the radar. The content and its hashes stay.
            seen.append((now, doc.status, doc.source_url, Jsonb(doc.raw), doc.external_id))
            continue

        fw = extract_firmware_range(content)
        values = {
            "external_id": doc.external_id,
            "source_url": doc.source_url,
            "title": doc.title,
            "author": doc.author,
            "content": content,
            "digest": digest,
            "published_at": doc.published_at,
            "now": now,
            "fw_min": fw.min if fw else None,
            "fw_max": fw.max if fw else None,
            "fw_source": "heuristic" if fw else None,
            "status": doc.status,
            "raw": Jsonb(doc.raw),
            "rules": FIRMWARE_RULES_VERSION,
            # Manual ranges are never touched. An LLM range does not survive a content change:
            # the heuristic replaces it, or NULL/NULL lets the index job re-estimate it
            # (SPEC007 / D8).
            "keep": bool(existing) and existing[1] == "manual",
        }
        (updates if existing else inserts).append(values)

    with conn.cursor() as cur:
        cur.executemany(
            "update public.documents set last_verified_at = %s, status = %s, source_url = %s, "
            "raw = %s where source_kind = 'github' and external_id = %s",
            seen,
        )
        cur.executemany(
            """
            insert into public.documents
              (source_kind, external_id, source_url, title, author, content, content_hash,
               published_at, last_verified_at, firmware_min, firmware_max, firmware_source,
               status, raw, firmware_rules_version)
            values ('github', %(external_id)s, %(source_url)s, %(title)s, %(author)s,
                    %(content)s, %(digest)s, %(published_at)s, %(now)s, %(fw_min)s, %(fw_max)s,
                    %(fw_source)s, %(status)s, %(raw)s, %(rules)s)
            """,
            inserts,
        )
        cur.executemany(
            """
            update public.documents set
              source_url = %(source_url)s, title = %(title)s, author = %(author)s,
              content = %(content)s, content_hash = %(digest)s, published_at = %(published_at)s,
              last_verified_at = %(now)s, status = %(status)s, raw = %(raw)s,
              firmware_min = case when %(keep)s then firmware_min else %(fw_min)s end,
              firmware_max = case when %(keep)s then firmware_max else %(fw_max)s end,
              firmware_source = case when %(keep)s then firmware_source else %(fw_source)s end,
              firmware_rules_version = %(rules)s
            where source_kind = 'github' and external_id = %(external_id)s
            """,
            updates,
        )
    return len(inserts) + len(updates)


def reanalyze_firmware(conn: psycopg.Connection) -> int:
    """Run the current extraction rules once over the stored GitHub documents analysed with
    older ones (SPEC023 / RF4). Returns how many ranges changed.

    A new range wins over an estimated one; finding nothing only withdraws a heuristic range.
    Manual ranges are never touched. Content and hashes stay, so nothing is chunked again.
    """
    pending = conn.execute(
        "select id from public.documents where source_kind = 'github' "
        "and (firmware_rules_version is null or firmware_rules_version < %s) order by id",
        (FIRMWARE_RULES_VERSION,),
    ).fetchall()
    changed = failed = 0
    for (doc_id,) in pending:
        try:
            with conn.transaction():
                content, source, old_min, old_max = conn.execute(
                    "select content, firmware_source, firmware_min, firmware_max "
                    "from public.documents where id = %s for update",
                    (doc_id,),
                ).fetchone()
                new = (old_min, old_max, source)
                if source != "manual":
                    if (fw := extract_firmware_range(content)) is not None:
                        new = (fw.min, fw.max, "heuristic")
                    elif source == "heuristic":
                        new = (None, None, None)
                conn.execute(
                    "update public.documents set firmware_min = %s, firmware_max = %s, "
                    "firmware_source = %s, firmware_rules_version = %s where id = %s",
                    (*new, FIRMWARE_RULES_VERSION, doc_id),
                )
            changed += new != (old_min, old_max, source)
        except Exception as exc:  # one document must not stop the ingestion
            failed += 1
            log.error("firmware re-analysis of document %s: %s", doc_id, type(exc).__name__)
    if pending:
        log.info(
            "firmware re-analysis: %d documents, %d ranges changed, %d failed",
            len(pending),
            changed,
            failed,
        )
    return changed


def readme_doc(
    client: GitHubClient, conn: psycopg.Connection, full_name: str, status: str
) -> Doc | None:
    try:
        readme = client.get(f"/repos/{full_name}/readme")
    except NotFoundError:
        return None
    content = normalize(base64.b64decode(readme.get("content", "")).decode("utf-8", "replace"))
    external_id = f"{doc_prefix(full_name)}readme"

    existing = conn.execute(
        "select content_hash, published_at from public.documents "
        "where source_kind = 'github' and external_id = %s",
        (external_id,),
    ).fetchone()
    if existing and existing[0] == content_hash(content):
        published_at = existing[1]  # unchanged: skip the commits call
    else:
        commits = client.get(
            f"/repos/{full_name}/commits", {"path": readme.get("path", "README.md"), "per_page": 1}
        )
        date = commits[0]["commit"]["committer"]["date"] if commits else None
        published_at = _parse_dt(date) or datetime.now(UTC)

    return Doc(
        external_id=external_id,
        source_url=readme.get("html_url") or f"https://github.com/{full_name}",
        title=f"{full_name} — README",
        author=full_name.split("/")[0],
        content=content,
        published_at=published_at,
        status=status,
        raw={
            "path": readme.get("path"),
            "sha": readme.get("sha"),
            "html_url": readme.get("html_url"),
        },
    )


def _release_date(r: dict) -> datetime:
    return _parse_dt(r.get("published_at") or r.get("created_at")) or datetime.now(UTC)


def _release_page(client: GitHubClient, full_name: str, page: int) -> tuple[list[dict], bool]:
    """One page of published releases, newest first, and whether there may be more."""
    batch = client.get(
        f"/repos/{full_name}/releases", {"per_page": RELEASES_PAGE_SIZE, "page": page}
    )
    published = sorted((r for r in batch if not r.get("draft")), key=_release_date, reverse=True)
    return published, len(batch) == RELEASES_PAGE_SIZE


def _release_doc(full_name: str, r: dict, archived: bool) -> Doc:
    title = r.get("name") or r.get("tag_name") or "release"
    return Doc(
        external_id=f"{doc_prefix(full_name)}release:{r['id']}",
        source_url=r.get("html_url") or f"https://github.com/{full_name}/releases",
        title=f"{full_name} {title}",
        author=(r.get("author") or {}).get("login"),
        content=f"{title}\n\n{normalize(r.get('body'))}",
        published_at=_release_date(r),
        status="deprecated" if archived else ("warning" if r.get("prerelease") else "active"),
        raw={
            k: r.get(k)
            for k in (
                "id",
                "tag_name",
                "name",
                "prerelease",
                "html_url",
                "published_at",
                "created_at",
            )
        },
    )


def _declares_firmware(doc: Doc) -> bool:
    return extract_firmware_range(normalize(doc.content)) is not None


def _has_stored_range(conn: psycopg.Connection, external_ids: list[str]) -> bool:
    """True if one of them already has a range set by hand or by the LLM."""
    return (
        conn.execute(
            "select 1 from public.documents where source_kind = 'github' "
            "and external_id = any(%s) and firmware_source in ('manual', 'llm') "
            "and (firmware_min is not null or firmware_max is not null) limit 1",
            (external_ids,),
        ).fetchone()
        is not None
    )


def release_docs(
    client: GitHubClient,
    conn: psycopg.Connection,
    full_name: str,
    archived: bool,
    releases_count: int | None = None,
) -> Releases:
    """The latest releases. If no stable one among them has a firmware range, also the newest
    older stable release that declares one (SPEC023 / RF3, D3). Stored releases found in the
    downloaded pages are refreshed, and those that should be there and are not are reported.
    """
    listed, more = _release_page(client, full_name, 1)
    docs = [_release_doc(full_name, r, archived) for r in listed[:RELEASES_PER_REPO]]
    stable = [d for d in docs if d.status == "active"]
    search = not (
        archived
        or any(_declares_firmware(d) for d in stable)
        or _has_stored_range(conn, [d.external_id for d in stable])
    )

    older, page, rate_limited, complete = listed[RELEASES_PER_REPO:], 1, False, True
    while search:
        for r in older:
            if not r.get("prerelease"):
                doc = _release_doc(full_name, r, archived)
                if _declares_firmware(doc):
                    docs.append(doc)
                    search = False
                    break
        if not search or not more or page == RELEASE_MAX_PAGES:
            break
        page += 1
        try:
            older, more = _release_page(client, full_name, page)
        except GitHubError as exc:  # keep what is already downloaded
            log.warning("%s: releases page %d: %s", full_name, page, exc)
            rate_limited = isinstance(exc, RateLimitExhaustedError)
            complete = False
            break  # `more` stays true: the listing is incomplete
        listed = listed + older

    prefix = f"{doc_prefix(full_name)}release:"
    stored = conn.execute(
        "select external_id, raw ->> 'created_at' from public.documents "
        "where source_kind = 'github' and left(external_id, %s) = %s",
        (len(prefix), prefix),
    ).fetchall()
    by_id = {f"{prefix}{r['id']}": r for r in listed}
    chosen = {d.external_id for d in docs}
    docs.extend(
        _release_doc(full_name, by_id[ext], archived)
        for ext, _ in stored
        if ext in by_id and ext not in chosen
    )

    # An empty listing only counts if the metrics agree that there are no releases.
    if not listed and releases_count != 0:
        return Releases(docs, [], rate_limited, complete=False)
    # The API lists by creation date: with more pages left, only what was created after the
    # oldest downloaded release is known to be missing.
    oldest = min(
        (_parse_dt(r.get("created_at") or r.get("published_at")) for r in listed), default=None
    )
    gone = [
        ext
        for ext, created in stored
        if ext not in by_id and (not more or (oldest and created and _parse_dt(created) > oldest))
    ]
    return Releases(docs, gone, rate_limited, complete)


def deprecate_repo_documents(conn: psycopg.Connection, full_names: list[str]) -> set[str]:
    """Returns the repos (lower case) that had something left to deprecate."""
    if not full_names:
        return set()
    return {
        repo
        for (repo,) in conn.execute(
            "update public.documents set status = 'deprecated' where source_kind = 'github' "
            "and split_part(external_id, ':', 1) = any(%s) and status <> 'deprecated' "
            "returning split_part(external_id, ':', 1)",
            ([n.lower() for n in full_names],),
        ).fetchall()
    }


def read_content(
    conn: psycopg.Connection,
    client: GitHubClient,
    repo: RepoRow,
    m: dict[str, Any],
    signature: str,
    now: datetime,
) -> tuple[int, bool]:
    """README and releases of one repo. Returns (documents written, rate limited)."""
    with conn.transaction():
        status = "deprecated" if m["archived"] else "active"
        docs = []
        if (readme := readme_doc(client, conn, repo.full_name, status)) is not None:
            docs.append(readme)
        releases = release_docs(client, conn, repo.full_name, m["archived"], m["releases_count"])
        docs.extend(releases.docs)
        if releases.gone:
            conn.execute(
                "update public.documents set status = 'deprecated' where source_kind = "
                "'github' and external_id = any(%s) and status <> 'deprecated'",
                (releases.gone,),
            )
        written = upsert_documents(conn, docs, now)
        if m["archived"]:
            deprecate_repo_documents(conn, [repo.full_name])
        conn.execute(
            "update public.github_repos set content_read_at = %s, content_signature = %s, "
            "sync_error = null where id = %s",
            (now, signature if releases.complete else None, repo.id),
        )
    return written, releases.rate_limited


# ---- job ------------------------------------------------------------------------------------


def run_sync(
    conn: psycopg.Connection,
    client: GitHubClient,
    config: GitHubConfig,
    stats: dict,
    now: datetime | None = None,
    *,
    budget_seconds: float = DEFAULT_BUDGET_SECONDS,
    max_calls: int = MAX_CALLS,
    clock: Callable[[], float] = time.monotonic,
) -> None:
    now = now or datetime.now(UTC)
    started, start_calls = clock(), client.calls
    repos = sync_tracked(conn, config)
    stats["items_seen"] = len(repos)
    reanalyze_firmware(conn)  # after sync_tracked: documents of untracked repos are gone
    if not repos:
        return

    metrics = fetch_metrics(client, [r.full_name for r in repos], now)
    found = [(r, m) for r in repos if (m := metrics.get(r.full_name)) is not None]
    missing = [r for r in repos if metrics.get(r.full_name) is None]
    mark_not_found(conn, missing, now)
    unstored = {r.id for r in store_metrics(conn, found, now)}
    found = [(r, m) for r, m in found if r.id not in unstored]
    changed = deprecate_repo_documents(
        conn, [r.full_name for r in missing] + [r.full_name for r, m in found if m["archived"]]
    )
    # Archiving deprecates the documents without reading: forget the signature, or unarchiving
    # before the next read would leave them deprecated.
    stale = [r for r, _ in found if r.full_name.lower() in changed]
    if stale:
        conn.execute(
            "update public.github_repos set content_signature = null where id = any(%s::uuid[])",
            ([r.id for r in stale],),
        )
        for repo in stale:
            repo.content_signature = None

    by_id = {r.id: m for r, m in found}
    signatures = {r.id: content_signature(m) for r, m in found}
    pending = reading_order([r for r, _ in found], signatures, now)
    metrics_seconds = clock() - started
    read = failed = 0
    for repo in pending:
        if clock() - started >= budget_seconds or client.calls - start_calls >= max_calls:
            log.info("budget spent: the rest is read in the next run")
            break
        try:
            written, rate_limited = read_content(
                conn, client, repo, by_id[repo.id], signatures[repo.id], now
            )
            stats["items_upserted"] += written
            read += 1
            if rate_limited:  # after saving what this repo did give
                raise RateLimitExhaustedError("rate limit while paging releases")
        except RateLimitExhaustedError:
            log.warning("rate limit exhausted: remaining repos will sync in the next run")
            break
        except Exception as exc:  # one repo must not stop the rest
            failed += 1
            record_failure(conn, repo, f"{type(exc).__name__}: {exc}", now)

    failures = len(missing) + len(unstored) + failed
    log.info(
        "github-sync: %d repos, %d unchanged, %d read, %d left for the next run, %d failures, "
        "%d API calls, %.0f s (metrics %.0f s)",
        len(repos),
        len(found) - len(pending),
        read,
        len(pending) - read - failed,
        failures,
        client.calls - start_calls,
        clock() - started,
        metrics_seconds,
    )
    # Every repo, or every read of a sizeable batch, failing means something is broken.
    if failures == len(repos) or (failed >= 5 and not read):
        raise RuntimeError(f"github-sync failed for all {failures} repos")
