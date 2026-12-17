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

from workers.firmware_extract import extract_firmware_range
from workers.github.client import GitHubClient, NotFoundError, RateLimitExhaustedError
from workers.github.config import GitHubConfig

log = logging.getLogger("workers.github")

BATCH_SIZE = 20
RELEASES_PER_REPO = 10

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
        conn.execute(
            "update public.documents set last_verified_at = %s, status = %s, source_url = %s "
            "where source_kind = 'github' and external_id = %s",
            (now, doc.status, doc.source_url, doc.external_id),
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
               status, raw)
            values ('github', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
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
          firmware_source = case when %s then firmware_source else %s end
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
            doc.external_id,
        ),
    )
    return True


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


def release_docs(client: GitHubClient, full_name: str, archived: bool) -> list[Doc]:
    releases = client.get(f"/repos/{full_name}/releases", {"per_page": RELEASES_PER_REPO})
    docs = []
    for r in releases:
        if r.get("draft"):
            continue
        title = r.get("name") or r.get("tag_name") or "release"
        status = "deprecated" if archived else ("warning" if r.get("prerelease") else "active")
        docs.append(
            Doc(
                external_id=f"{doc_prefix(full_name)}release:{r['id']}",
                source_url=r.get("html_url") or f"https://github.com/{full_name}/releases",
                title=f"{full_name} {title}",
                author=(r.get("author") or {}).get("login"),
                content=f"{title}\n\n{normalize(r.get('body'))}",
                published_at=_parse_dt(r.get("published_at") or r.get("created_at"))
                or datetime.now(UTC),
                status=status,
                raw={
                    k: r.get(k)
                    for k in ("id", "tag_name", "name", "prerelease", "html_url", "published_at")
                },
            )
        )
    return docs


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

            with conn.transaction():
                store_metrics(conn, repo, m, now)
                readme_status = "deprecated" if m["archived"] else "active"
                docs = []
                if (readme := readme_doc(client, conn, repo.full_name, readme_status)) is not None:
                    docs.append(readme)
                docs.extend(release_docs(client, repo.full_name, m["archived"]))
                for doc in docs:
                    if upsert_document(conn, doc, now):
                        stats["items_upserted"] += 1
                if m["archived"]:
                    deprecate_repo_documents(conn, repo.full_name)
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
