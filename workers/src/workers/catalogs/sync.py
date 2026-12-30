"""catalog-sync (SPEC005 / RF6, RF14): homebrew catalogs on GitHub → catalog_apps.

Each run also follows the ProsperoStore repos and completes held candidates (SPEC030).

Cheap on quota: 2 API calls per source (HEAD commit + recursive tree) and nothing else when
the commit did not change. Changed records are downloaded from raw.githubusercontent.com,
which does not count against the API rate limit. Apps already listed on the first read of a
source are marked `initial` so they never raise a "new app" alert.
"""

import json
import logging
import time
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import PurePosixPath

import httpx
import psycopg
from psycopg.types.json import Jsonb

from workers.alerts.store import load_runtime, propose_candidates
from workers.candidates import follow_and_complete
from workers.catalogs.parsers import (
    CatalogApp,
    CatalogFormatError,
    parse_payload_manager,
    parse_prosperostore,
    payload_icons_path,
    resolve_icon,
)
from workers.github.client import GitHubClient, GitHubError
from workers.platform import is_out_of_scope
from workers.redact import redact

log = logging.getLogger("workers.catalogs")

RAW_URL = "https://raw.githubusercontent.com"


class RawFetcher:
    """GET files from raw.githubusercontent.com with a few retries."""

    def __init__(
        self,
        *,
        base_url: str = RAW_URL,
        retries: int = 3,
        sleep: Callable[[float], None] = time.sleep,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._retries = retries
        self._sleep = sleep
        self._http = httpx.Client(
            base_url=base_url,
            headers={"User-Agent": "prosperocodex-workers"},
            timeout=30,
            transport=transport,
        )

    def close(self) -> None:
        self._http.close()

    def __enter__(self) -> "RawFetcher":
        return self

    def __exit__(self, *exc: object) -> None:
        self.close()

    def json(self, repo: str, ref: str, path: str) -> object:
        url = f"/{repo}/{ref}/{path}"
        for attempt in range(self._retries + 1):
            try:
                response = self._http.get(url)
            except httpx.TransportError as exc:
                if attempt == self._retries:
                    raise GitHubError(f"GET raw {url}: {exc}") from None
                self._sleep(float(2**attempt))
                continue
            if response.is_success:
                try:
                    return response.json()
                except ValueError as exc:
                    raise CatalogFormatError(f"{path}: invalid JSON") from exc
            if response.status_code in (429, 500, 502, 503, 504) and attempt < self._retries:
                self._sleep(float(response.headers.get("retry-after", 2**attempt)))
                continue
            raise GitHubError(f"GET raw {url}: HTTP {response.status_code}")
        raise AssertionError("unreachable")


_UPSERT_APP = """
insert into public.catalog_apps as a
  (source_id, app_key, name, author, version, category, description, source_repo, blob_sha,
   initial, first_seen_at, raw, image_url)
values (%(source_id)s, %(app_key)s, %(name)s, %(author)s, %(version)s, %(category)s,
        %(description)s, %(source_repo)s, %(blob_sha)s, %(initial)s, %(now)s, %(raw)s,
        %(image_url)s)
on conflict (source_id, app_key) do update set
  name = excluded.name, author = excluded.author, category = excluded.category,
  description = excluded.description, source_repo = excluded.source_repo,
  blob_sha = excluded.blob_sha, raw = excluded.raw, version = excluded.version,
  image_url = excluded.image_url,
  version_changed_at = case when a.version is distinct from excluded.version
                            then %(now)s else a.version_changed_at end
where (a.name, a.author, a.version, a.category, a.description, a.source_repo, a.blob_sha, a.raw,
       a.image_url)
  is distinct from (excluded.name, excluded.author, excluded.version, excluded.category,
                    excluded.description, excluded.source_repo, excluded.blob_sha, excluded.raw,
                    excluded.image_url)
"""


def _store_app(
    conn: psycopg.Connection,
    source_id: str,
    app: CatalogApp,
    blob_sha: str | None,
    initial: bool,
    now: datetime,
) -> int:
    return conn.execute(
        _UPSERT_APP,
        {
            "source_id": source_id,
            "app_key": app.app_key,
            "name": app.name,
            "author": app.author,
            "version": app.version,
            "category": app.category,
            "description": app.description,
            "source_repo": app.source_repo,
            "blob_sha": blob_sha,
            "initial": initial,
            "now": now,
            "raw": Jsonb(app.raw),
            "image_url": app.image_url,
        },
    ).rowcount


def _load_icons(
    raw: RawFetcher, repo: str, ref: str, path: str, data: object, source_id: str
) -> tuple[object, str | None]:
    """icons.json of a Payload Manager catalog, once per source. A failure is only partial."""
    icons_path = payload_icons_path(data, path)
    if icons_path is None:
        return None, None
    try:
        return raw.json(repo, ref, icons_path), icons_path
    except (GitHubError, CatalogFormatError) as exc:
        log.warning("%s icons %s: %s (apps keep no image)", source_id, icons_path, exc)
        return None, icons_path


def _sync_source(
    conn: psycopg.Connection,
    gh: GitHubClient,
    raw: RawFetcher,
    source: tuple,
    rt,
    known_repos: frozenset[str],
    now: datetime,
    counters: dict,
) -> None:
    source_id, kind, repo, path, last_sha = source
    commit = gh.get(f"/repos/{repo}/commits/HEAD")["sha"]
    if commit == last_sha:
        return
    tree = gh.get(f"/repos/{repo}/git/trees/{commit}", {"recursive": "1"}).get("tree") or []
    initial = last_sha is None

    parsed: list[tuple[CatalogApp, str | None]] = []
    present: set[str] = set()
    if kind == "prosperostore":
        files = {
            e["path"]: e["sha"]
            for e in tree
            if e.get("type") == "blob"
            and str(PurePosixPath(e["path"]).parent) == path
            and e["path"].endswith(".json")
        }
        stored = {
            k: (sha, img)
            for k, sha, img in conn.execute(
                "select app_key, blob_sha, image_url from public.catalog_apps where source_id = %s",
                (source_id,),
            ).fetchall()
        }
        for file_path, sha in sorted(files.items()):
            key = PurePosixPath(file_path).stem
            present.add(key)
            # An app without an icon is read again, so existing rows get their image_url (D9).
            known = stored.get(key)
            if known and known[0] == sha and known[1] is not None:
                continue
            try:
                parsed.append((parse_prosperostore(raw.json(repo, commit, file_path)), sha))
            except CatalogFormatError as exc:
                log.warning("%s %s: %s", source_id, file_path, exc)
                counters["invalid"] += 1
    else:  # payload_manager: a single repository.json
        entry = next((e for e in tree if e.get("path") == path), None)
        if entry is None:
            raise CatalogFormatError(f"{path} not found in {repo}")
        data = raw.json(repo, commit, path)
        icons, icons_path = _load_icons(raw, repo, commit, path, data, source_id)
        for app in parse_payload_manager(data):
            present.add(app.app_key)
            image = resolve_icon(icons, app.icon_key, repo, commit, icons_path or "")
            parsed.append((replace(app, image_url=image), entry["sha"]))

    for app, sha in parsed:
        counters["seen"] += 1
        if is_out_of_scope(app.name, rt.ps5_terms, rt.other_platform_terms):
            counters["out_of_scope"] += 1
            present.discard(app.app_key)
            continue
        counters["upserted"] += _store_app(conn, source_id, app, sha, initial, now)
        # ProsperoStore repos are followed (or queued) by follow_catalog_apps (SPEC030).
        if app.source_repo and kind != "prosperostore":
            full = app.source_repo.removeprefix("https://github.com/")
            counters["candidates"] += propose_candidates(
                conn, [full], f"catalog:{source_id}", known_repos, now
            )

    # Apps whose record disappeared (or that are now out of scope) are removed.
    counters["removed"] += conn.execute(
        "delete from public.catalog_apps where source_id = %s and not (app_key = any(%s))",
        (source_id, sorted(present)),
    ).rowcount
    conn.execute(
        "update public.catalog_sources set last_sha = %s, last_error = null where id = %s",
        (commit, source_id),
    )


def run_catalog_sync(
    conn: psycopg.Connection,
    gh: GitHubClient,
    raw: RawFetcher,
    stats: dict,
    known_repos: frozenset[str],
    now: datetime | None = None,
) -> None:
    now = now or datetime.now(UTC)
    rt = load_runtime(conn)
    sources = conn.execute(
        "select id, kind, repo, path, last_sha from public.catalog_sources "
        "where enabled order by id"
    ).fetchall()
    counters = dict.fromkeys(
        ("seen", "upserted", "out_of_scope", "invalid", "removed", "candidates", "failed"), 0
    )
    for source in sources:
        try:
            with conn.transaction():
                _sync_source(conn, gh, raw, source, rt, known_repos, now, counters)
        except (GitHubError, CatalogFormatError, json.JSONDecodeError) as exc:
            log.warning("catalog %s failed: %s", source[0], exc)
            conn.execute(
                "update public.catalog_sources set last_error = %s where id = %s",
                (redact(str(exc))[:500], source[0]),
            )
            counters["failed"] += 1

    # Every run, also with unchanged commits: rules, settings and candidates change on their own.
    follow_and_complete(conn, gh, now)

    stats["items_seen"] = counters["seen"]
    stats["items_upserted"] = counters["upserted"]
    log.info("catalogs: %d sources, %s, %d API calls", len(sources), counters, gh.calls)
    if sources and counters["failed"] == len(sources):
        raise GitHubError("every catalog source failed")
