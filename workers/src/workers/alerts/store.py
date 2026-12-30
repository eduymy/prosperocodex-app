"""Database helpers shared by catalog-sync, youtube-sync and alerts-build (SPEC005)."""

import hashlib
import re
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

import psycopg
from psycopg.types.json import Jsonb

from workers.alerts.classify import TypeRule
from workers.firmware_extract import extract_firmware_range


@dataclass(frozen=True)
class Runtime:
    """alert_settings + alert_types as stored in the database (what the panel will edit)."""

    alert_ttl_days: int
    half_life_hours: Decimal
    first_run_days: int
    youtube_max_results: int
    release_alert_categories: tuple[str, ...]
    ps5_terms: tuple[str, ...]
    other_platform_terms: tuple[str, ...]
    rules: tuple[TypeRule, ...]


class NotConfiguredError(RuntimeError):
    pass


def load_runtime(conn: psycopg.Connection) -> Runtime:
    row = conn.execute(
        "select alert_ttl_days, half_life_hours, first_run_days, youtube_max_results, "
        "release_alert_categories, ps5_terms, other_platform_terms "
        "from public.alert_settings where id = 1"
    ).fetchone()
    if row is None:
        raise NotConfiguredError("alert_settings is empty: apply the migrations (SPEC006 seeds it)")
    # priority and phrases are read through to_jsonb so that the query also works before the
    # SPEC033 migration is applied (the cron may run the new code first): they come back null and
    # the classifier behaves as before.
    rules = tuple(
        TypeRule(
            type=t,
            weight=w,
            keywords=tuple(k),
            enabled=e,
            priority=priority,
            phrases=tuple(phrases or ()),
        )
        for t, w, k, e, priority, phrases in conn.execute(
            "select type, weight, keywords, enabled, "
            "to_jsonb(t) -> 'priority', to_jsonb(t) -> 'phrases' "
            "from public.alert_types t order by type"
        ).fetchall()
    )
    return Runtime(
        alert_ttl_days=row[0],
        half_life_hours=row[1],
        first_run_days=row[2],
        youtube_max_results=row[3],
        release_alert_categories=tuple(row[4]),
        ps5_terms=tuple(row[5]),
        other_platform_terms=tuple(row[6]),
        rules=rules,
    )


# ---- documents --------------------------------------------------------------------------------


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def upsert_document(
    conn: psycopg.Connection,
    *,
    source_kind: str,
    external_id: str,
    source_url: str,
    title: str,
    author: str | None,
    content: str,
    published_at: datetime,
    raw: dict,
    now: datetime,
    other_platform_terms: tuple[str, ...],
    ps5_terms: tuple[str, ...],
) -> bool:
    """Insert or update a document (same rules as SPEC002). Returns True if content changed."""
    content = content.replace("\r\n", "\n").strip()
    digest = content_hash(content)
    existing = conn.execute(
        "select content_hash, firmware_source from public.documents "
        "where source_kind = %s and external_id = %s",
        (source_kind, external_id),
    ).fetchone()
    if existing and existing[0] == digest:
        conn.execute(
            "update public.documents set last_verified_at = %s, status = 'active' "
            "where source_kind = %s and external_id = %s",
            (now, source_kind, external_id),
        )
        return False

    fw = extract_firmware_range(content, other_platform_terms, ps5_terms)
    fw_min, fw_max = (fw.min, fw.max) if fw else (None, None)
    if existing is None:
        conn.execute(
            """
            insert into public.documents
              (source_kind, external_id, source_url, title, author, content, content_hash,
               published_at, last_verified_at, firmware_min, firmware_max, firmware_source,
               status, raw)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'active', %s)
            """,
            (
                source_kind,
                external_id,
                source_url,
                title,
                author,
                content,
                digest,
                published_at,
                now,
                fw_min,
                fw_max,
                "heuristic" if fw else None,
                Jsonb(raw),
            ),
        )
        return True

    # The heuristic never overwrites a manual range (SPEC002 / RF9). It does replace an LLM one:
    # it wins when it finds a range, and when it finds none the old LLM estimate (made for the
    # previous text) is dropped so the index job asks again (SPEC007 / D8).
    keep_fw = existing[1] == "manual"
    conn.execute(
        """
        update public.documents set
          source_url = %s, title = %s, author = %s, content = %s, content_hash = %s,
          published_at = %s, last_verified_at = %s, status = 'active', raw = %s,
          firmware_min = case when %s then firmware_min else %s end,
          firmware_max = case when %s then firmware_max else %s end,
          firmware_source = case when %s then firmware_source else %s end
        where source_kind = %s and external_id = %s
        """,
        (
            source_url,
            title,
            author,
            content,
            digest,
            published_at,
            now,
            Jsonb(raw),
            keep_fw,
            fw_min,
            keep_fw,
            fw_max,
            keep_fw,
            "heuristic" if fw else None,
            source_kind,
            external_id,
        ),
    )
    return True


# ---- discovery (SPEC002 review queue) ---------------------------------------------------------

_GITHUB_REPO = re.compile(
    r"github\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/([A-Za-z0-9._-]{1,100})", re.IGNORECASE
)
_NOT_OWNERS = frozenset(
    {"sponsors", "orgs", "features", "topics", "marketplace", "settings", "apps", "login", "about"}
)


def github_repos_in(text: str | None) -> list[str]:
    """owner/name of every GitHub repository linked in `text`, in order, without duplicates."""
    found: dict[str, str] = {}
    for owner, name in _GITHUB_REPO.findall(text or ""):
        name = re.sub(r"\.git$", "", name).rstrip(".")
        if owner.lower() in _NOT_OWNERS or not name:
            continue
        full = f"{owner}/{name}"
        found.setdefault(full.lower(), full)
    return list(found.values())


def propose_candidates(
    conn: psycopg.Connection,
    repos: list[str],
    matched_by: str,
    known: frozenset[str],
    now: datetime,
) -> int:
    """Add repos that are neither tracked nor ignored to github_candidates. Returns new ones."""
    new = 0
    for full in repos:
        if full.lower() in known:
            continue
        (inserted,) = conn.execute(
            """
            insert into public.github_candidates as c
              (full_name, html_url, matched_by, first_seen_at, last_seen_at)
            values (%s, %s, %s, %s, %s)
            on conflict (lower(full_name)) do update set
              matched_by = array(select distinct unnest(c.matched_by || excluded.matched_by)),
              last_seen_at = excluded.last_seen_at
            returning (xmax = 0)
            """,
            (full, f"https://github.com/{full}", [matched_by], now, now),
        ).fetchone()
        new += bool(inserted)
    return new
