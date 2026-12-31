"""alerts-build (SPEC005 / RF8): turn events already in the database into alerts.

Producers (one per row of the RF8 table): GitHub releases and archived repos, new catalog apps,
YouTube videos matching keywords, the latest Sony firmware and matrix entries that became
`patched`. Each event has a stable dedupe_key, so running twice changes nothing. Only events
inside the alert window (alert_ttl_days) are considered; alerts whose event no longer qualifies
(e.g. a keyword was removed or the document was deprecated) are deactivated.
"""

import logging
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

import psycopg

from workers.alerts.classify import best_type, classify, matches
from workers.alerts.store import Runtime, load_runtime
from workers.firmware import format as format_fw

log = logging.getLogger("workers.alerts")


@dataclass(frozen=True)
class Event:
    dedupe_key: str
    type: str
    origin: str
    title: str
    source_name: str
    source_url: str
    published_at: datetime
    document_id: str | None = None
    catalog_app_id: str | None = None
    # Project, app or video the alert is about (SPEC035); radar alerts have none.
    subject_kind: str | None = None
    subject_key: str | None = None
    firmware_min: Decimal | None = None
    firmware_max: Decimal | None = None
    active: bool = True


def _at_midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=UTC)


# ---- producers ------------------------------------------------------------------------------


def release_events(conn: psycopg.Connection, rt: Runtime, since: datetime) -> list[Event]:
    rows = conn.execute(
        """
        select d.id, d.external_id, d.title, d.content, d.source_url, d.published_at, d.status,
               d.firmware_min, d.firmware_max, r.full_name, r.category
        from public.documents d
        join public.github_repos r
          on r.tracked and split_part(d.external_id, ':', 1) = lower(r.full_name)
        where d.source_kind = 'github'
          and split_part(d.external_id, ':', 2) = 'release'
          and r.category = any(%s)
          and d.published_at > %s
        """,
        (list(rt.release_alert_categories), since),
    ).fetchall()
    # D7: the releases of a `hen` repo are "HEN y kstuff" when that type exists and is enabled.
    hen_type = "hen" if any(r.type == "hen" and r.enabled for r in rt.rules) else "exploit"
    by_category = {"exploit": "exploit", "hen": hen_type}
    events = []
    for doc_id, ext_id, title, content, url, published, status, fmin, fmax, repo, category in rows:
        candidates = {by_category.get(category, "release")}
        candidates |= set(matches(title, rt.rules))
        if status == "warning" or "warning" in matches(content, rt.rules):
            candidates.add("warning")  # prerelease or risky release notes
        kind = best_type(candidates, rt.rules, title)
        if kind is None:
            continue
        name = repo.split("/", 1)[1]
        # SPEC002 stores "owner/repo <release name>": keep only "<release name>".
        label = (title or "").removeprefix(repo).strip() or ext_id.rsplit(":", 1)[-1]
        events.append(
            Event(
                dedupe_key=f"release:{ext_id}",
                type=kind,
                origin="github",
                title=label if name.lower() in label.lower() else f"{name} {label}",
                source_name=repo,
                source_url=url,
                published_at=published,
                document_id=str(doc_id),
                subject_kind="repo",
                subject_key=repo.lower(),
                firmware_min=fmin,
                firmware_max=fmax,
                active=status != "deprecated",
            )
        )
    return events


def archived_events(conn: psycopg.Connection, since: datetime) -> list[Event]:
    # GitHub does not expose when a repo was archived; the last push is the closest date, so a
    # repo archived long ago never raises an alert.
    rows = conn.execute(
        "select full_name, html_url, pushed_at from public.github_repos "
        "where tracked and archived and pushed_at > %s",
        (since,),
    ).fetchall()
    return [
        Event(
            dedupe_key=f"archived:{full.lower()}",
            type="warning",
            origin="github",
            title=f"{full} ha sido archivado",
            source_name=full,
            source_url=url or f"https://github.com/{full}",
            published_at=pushed,
            subject_kind="repo",
            subject_key=full.lower(),
        )
        for full, url, pushed in rows
    ]


def catalog_events(conn: psycopg.Connection, since: datetime) -> list[Event]:
    rows = conn.execute(
        """
        select a.id, a.app_key, a.name, a.version, a.source_repo, a.first_seen_at,
               s.id, s.name, s.kind, s.repo, s.path
        from public.catalog_apps a
        join public.catalog_sources s on s.id = a.source_id
        where s.enabled and not a.initial and a.first_seen_at > %s
        """,
        (since,),
    ).fetchall()
    events = []
    for app_id, key, name, version, repo_url, seen, src_id, src_name, kind, repo, path in rows:
        # D11: the developer's code, or the catalog record on GitHub; never a download.
        record = f"{path}/{key}.json" if kind == "prosperostore" else path
        events.append(
            Event(
                dedupe_key=f"app:{src_id}:{key}",
                type="new_app",
                origin="catalog",
                title=f"{name} {version}" if version else name,
                source_name=src_name,
                source_url=repo_url or f"https://github.com/{repo}/blob/HEAD/{record}",
                published_at=seen,
                catalog_app_id=str(app_id),
                subject_kind="app",
                subject_key=f"{src_id}:{key}",
            )
        )
    return events


def video_events(conn: psycopg.Connection, rt: Runtime, since: datetime) -> list[Event]:
    rows = conn.execute(
        """
        select id, external_id, title, source_url, published_at, status, firmware_min,
               firmware_max, author
        from public.documents
        where source_kind = 'youtube' and published_at > %s
        """,
        (since,),
    ).fetchall()
    events = []
    for doc_id, video_id, title, url, published, status, fmin, fmax, channel in rows:
        kind = classify(title, rt.rules)
        if kind is None:
            continue
        events.append(
            Event(
                dedupe_key=f"video:{video_id}",
                type=kind,
                origin="youtube",
                title=title,
                source_name=channel or "YouTube",
                source_url=url,
                published_at=published,
                document_id=str(doc_id),
                subject_kind="video",
                subject_key=video_id,
                firmware_min=fmin,
                firmware_max=fmax,
                active=status != "deprecated",
            )
        )
    return events


def radar_events(conn: psycopg.Connection, since: datetime) -> list[Event]:
    events = []
    info = conn.execute(
        "select latest_firmware, latest_source_url, latest_verified_at "
        "from public.firmware_info where id = 1"
    ).fetchone()
    if info and _at_midnight(info[2]) > since:
        version = format_fw(info[0])
        events.append(
            Event(
                dedupe_key=f"firmware:{version}",
                type="firmware",
                origin="radar",
                title=f"Firmware {version} de PS5 publicado",
                source_name="Sony",
                source_url=info[1],
                published_at=_at_midnight(info[2]),
                firmware_min=info[0],
                firmware_max=info[0],
            )
        )
    for entry_id, name, url, verified, fmin, fmax in conn.execute(
        "select id, name, source_url, verified_at, firmware_min, firmware_max "
        "from public.firmware_compat where state = 'patched' and verified_at > %s",
        (since.date(),),
    ).fetchall():
        events.append(
            Event(
                dedupe_key=f"patched:{entry_id}",
                type="patch",
                origin="radar",
                title=f"{name} ya no funciona: parcheado",
                source_name="Radar de firmware",
                source_url=url,
                published_at=_at_midnight(verified),
                firmware_min=fmin,
                firmware_max=fmax,
            )
        )
    return events


# ---- storage --------------------------------------------------------------------------------

_COLUMNS = (
    "dedupe_key",
    "type",
    "origin",
    "title",
    "source_name",
    "source_url",
    "published_at",
    "expires_at",
    "document_id",
    "catalog_app_id",
    "subject_kind",
    "subject_key",
    "firmware_min",
    "firmware_max",
    "active",
)


def _upsert_sql(conn: psycopg.Connection) -> str:
    """Insert or update by dedupe_key, writing only what changed."""
    columns = _COLUMNS
    # The cron may run this code before the SPEC035 migration is approved in production.
    if conn.execute("select to_regclass('public.alert_summaries')").fetchone()[0] is None:
        columns = tuple(c for c in columns if not c.startswith("subject_"))
    updated = [c for c in columns if c not in ("dedupe_key", "origin")]
    return (
        f"insert into public.alerts as a ({', '.join(columns)}) "
        f"values ({', '.join(f'%({c})s' for c in columns)}) "
        "on conflict (dedupe_key) do update set "
        f"{', '.join(f'{c} = excluded.{c}' for c in updated)} "
        f"where ({', '.join(f'a.{c}' for c in updated)}) "
        f"is distinct from ({', '.join(f'excluded.{c}' for c in updated)})"
    )


def run_alerts_build(conn: psycopg.Connection, stats: dict, now: datetime | None = None) -> None:
    now = now or datetime.now(UTC)
    rt = load_runtime(conn)
    ttl = timedelta(days=rt.alert_ttl_days)
    since = now - ttl
    events = (
        release_events(conn, rt, since)
        + archived_events(conn, since)
        + catalog_events(conn, since)
        + video_events(conn, rt, since)
        + radar_events(conn, since)
    )
    changed = 0
    upsert = _upsert_sql(conn)
    with conn.transaction():
        for e in events:
            changed += conn.execute(
                upsert,
                {
                    **e.__dict__,
                    "expires_at": e.published_at + ttl,
                },
            ).rowcount
        deactivated = conn.execute(
            "update public.alerts set active = false "
            "where active and expires_at > %s and not (dedupe_key = any(%s))",
            (now, [e.dedupe_key for e in events]),
        ).rowcount

    by_type: dict[str, int] = {}
    for e in events:
        by_type[e.type] = by_type.get(e.type, 0) + e.active
    stats["items_seen"] = len(events)
    stats["items_upserted"] = changed + deactivated
    log.info(
        "alerts: %d events, %d written, %d deactivated, active by type %s",
        len(events),
        changed,
        deactivated,
        by_type,
    )
