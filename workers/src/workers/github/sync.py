"""github-sync job (SPEC002 / RF5–RF8): tracked repos, metrics, snapshots, README and releases."""

import base64
import hashlib
import json
import logging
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
    rows: list[RepoRow] = []
    for t in config.tracked:
        (repo_id,) = conn.execute(
            """
            insert into public.github_repos (full_name, category, tracked)
            values (%s, %s, true)
            on conflict (lower(full_name)) do update
              set category = excluded.category, tracked = true
            returning id
            """,
            (t.repo, t.category),
        ).fetchone()
        rows.append(RepoRow(id=str(repo_id), full_name=t.repo))

    names = [t.repo.lower() for t in config.tracked]
    untracked = conn.execute(
        "update public.github_repos set tracked = false "
        "where tracked and not (lower(full_name) = any(%s)) returning full_name",
        (names,),
    ).fetchall()
    for (full_name,) in untracked:
        log.info("%s is no longer tracked", full_name)

    # Remove documents of every untracked repo (idempotent): they must never show up in search.
    for (full_name,) in conn.execute(
        "select full_name from public.github_repos where not tracked"
    ).fetchall():
        prefix = doc_prefix(full_name)
        conn.execute(
            "delete from public.documents where source_kind = 'github' "
            "and left(external_id, %s) = %s",
            (len(prefix), prefix),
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


def store_metrics(
    conn: psycopg.Connection, repo: RepoRow, m: dict[str, Any], now: datetime
) -> None:
    conn.execute(
        """
        update public.github_repos set
          description = %(description)s, html_url = %(html_url)s, license = %(license)s,
          topics = %(topics)s, stars = %(stars)s, forks = %(forks)s, open_issues = %(open_issues)s,
          archived = %(archived)s, pushed_at = %(pushed_at)s, last_commit_at = %(last_commit_at)s,
          commits_30d = %(commits_30d)s, releases_count = %(releases_count)s,
          latest_release_tag = %(latest_release_tag)s, latest_release_at = %(latest_release_at)s,
          last_synced_at = %(now)s, sync_error = null
        where id = %(id)s
        """,
        {**m, "now": now, "id": repo.id},
    )
    conn.execute(
        """
        insert into public.github_repo_snapshots
          (repo_id, captured_at, stars, forks, commits_30d, releases_count, latest_release_at)
        values (%s, %s, %s, %s, %s, %s, %s)
        """,
        (
            repo.id,
            now,
            m["stars"],
            m["forks"],
            m["commits_30d"],
            m["releases_count"],
            m["latest_release_at"],
        ),
    )


# ---- RF7/RF8: documents ---------------------------------------------------------------------


def upsert_document(conn: psycopg.Connection, doc: Doc, now: datetime) -> bool:
    """Insert or update a GitHub document. Returns True if content was written."""
    content = normalize(doc.content)
    digest = content_hash(content)
    existing = conn.execute(
        "select content_hash, firmware_source from public.documents "
        "where source_kind = 'github' and external_id = %s",
        (doc.external_id,),
    ).fetchone()

    if existing and existing[0] == digest:
        # `raw` too: a renamed tag must reach the radar. The content and its hashes stay.
        conn.execute(
            "update public.documents set last_verified_at = %s, status = %s, source_url = %s, "
            "raw = %s where source_kind = 'github' and external_id = %s",
            (now, doc.status, doc.source_url, Jsonb(doc.raw), doc.external_id),
        )
        return False

    fw = extract_firmware_range(content)
    fw_min, fw_max = (fw.min, fw.max) if fw else (None, None)
    fw_source = "heuristic" if fw else None

    if existing is None:
        conn.execute(
            """
            insert into public.documents
              (source_kind, external_id, source_url, title, author, content, content_hash,
               published_at, last_verified_at, firmware_min, firmware_max, firmware_source,
               status, raw, firmware_rules_version)
            values ('github', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                doc.external_id,
                doc.source_url,
                doc.title,
                doc.author,
                content,
                digest,
                doc.published_at,
                now,
                fw_min,
                fw_max,
                fw_source,
                doc.status,
                Jsonb(doc.raw),
                FIRMWARE_RULES_VERSION,
            ),
        )
        return True

    # Manual ranges are never touched. An LLM range does not survive a content change: the
    # heuristic replaces it, or NULL/NULL lets the index job re-estimate it (SPEC007 / D8).
    keep_firmware = existing[1] == "manual"
    conn.execute(
        """
        update public.documents set
          source_url = %s, title = %s, author = %s, content = %s, content_hash = %s,
          published_at = %s, last_verified_at = %s, status = %s, raw = %s,
          firmware_min = case when %s then firmware_min else %s end,
          firmware_max = case when %s then firmware_max else %s end,
          firmware_source = case when %s then firmware_source else %s end,
          firmware_rules_version = %s
        where source_kind = 'github' and external_id = %s
        """,
        (
            doc.source_url,
            doc.title,
            doc.author,
            content,
            digest,
            doc.published_at,
            now,
            doc.status,
            Jsonb(doc.raw),
            keep_firmware,
            fw_min,
            keep_firmware,
            fw_max,
            keep_firmware,
            fw_source,
            FIRMWARE_RULES_VERSION,
            doc.external_id,
        ),
    )
    return True


def reanalyze_firmware(conn: psycopg.Connection) -> int:
    """Run the current extraction rules once over the stored GitHub documents analysed with
    older ones (SPEC023 / RF4). Returns how many ranges changed.

    A new range wins over an estimated one; finding nothing only withdraws a heuristic range.
    Manual ranges are never touched. Content and hashes stay, so nothing is embedded again.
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

    older, page, rate_limited = listed[RELEASES_PER_REPO:], 1, False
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
        return Releases(docs, [], rate_limited)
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
    return Releases(docs, gone, rate_limited)


def deprecate_repo_documents(conn: psycopg.Connection, full_name: str) -> None:
    prefix = doc_prefix(full_name)
    conn.execute(
        "update public.documents set status = 'deprecated' where source_kind = 'github' "
        "and left(external_id, %s) = %s and status <> 'deprecated'",
        (len(prefix), prefix),
    )


# ---- job ------------------------------------------------------------------------------------


def run_sync(
    conn: psycopg.Connection,
    client: GitHubClient,
    config: GitHubConfig,
    stats: dict,
    now: datetime | None = None,
) -> None:
    now = now or datetime.now(UTC)
    repos = sync_tracked(conn, config)
    stats["items_seen"] = len(repos)
    reanalyze_firmware(conn)  # after sync_tracked: documents of untracked repos are gone
    if not repos:
        return

    metrics = fetch_metrics(client, [r.full_name for r in repos], now)
    failures = 0
    for repo in repos:
        m = metrics.get(repo.full_name)
        try:
            if m is None:
                log.warning("%s: not found on GitHub", repo.full_name)
                conn.execute(
                    "update public.github_repos set sync_error = %s, last_synced_at = %s "
                    "where id = %s",
                    ("not found or not accessible", now, repo.id),
                )
                deprecate_repo_documents(conn, repo.full_name)
                failures += 1
                continue

            rate_limited = False
            with conn.transaction():
                store_metrics(conn, repo, m, now)
                readme_status = "deprecated" if m["archived"] else "active"
                docs = []
                if (readme := readme_doc(client, conn, repo.full_name, readme_status)) is not None:
                    docs.append(readme)
                releases = release_docs(
                    client, conn, repo.full_name, m["archived"], m["releases_count"]
                )
                rate_limited = releases.rate_limited
                docs.extend(releases.docs)
                conn.execute(
                    "update public.documents set status = 'deprecated' where source_kind = "
                    "'github' and external_id = any(%s) and status <> 'deprecated'",
                    (releases.gone,),
                )
                for doc in docs:
                    if upsert_document(conn, doc, now):
                        stats["items_upserted"] += 1
                if m["archived"]:
                    deprecate_repo_documents(conn, repo.full_name)
            if rate_limited:  # after saving what this repo did give
                raise RateLimitExhaustedError("rate limit while paging releases")
        except RateLimitExhaustedError:
            log.warning("rate limit exhausted: remaining repos will sync in the next run")
            break
        except Exception as exc:  # one repo must not stop the rest
            failures += 1
            message = f"{type(exc).__name__}: {exc}"[:500]
            log.error("%s: %s", repo.full_name, message)
            conn.execute(
                "update public.github_repos set sync_error = %s, last_synced_at = %s where id = %s",
                (message, now, repo.id),
            )

    if failures == len(repos):
        raise RuntimeError(f"github-sync failed for all {failures} repos")
    log.info("github-sync: %d repos, %d failures, %d API calls", len(repos), failures, client.calls)
