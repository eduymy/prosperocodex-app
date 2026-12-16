"""Load the validated matrix into firmware_compat / firmware_info (SPEC004 / RF3)."""

import logging

import psycopg

from workers.firmware_matrix.config import FirmwareMatrix

log = logging.getLogger(__name__)

_UPSERT_INFO = """
insert into public.firmware_info
  (id, latest_firmware, latest_source_url, latest_verified_at, stale_after_days)
values (1, %s, %s, %s, %s)
on conflict (id) do update set
  latest_firmware = excluded.latest_firmware,
  latest_source_url = excluded.latest_source_url,
  latest_verified_at = excluded.latest_verified_at,
  stale_after_days = excluded.stale_after_days
where (firmware_info.latest_firmware, firmware_info.latest_source_url,
       firmware_info.latest_verified_at, firmware_info.stale_after_days)
  is distinct from
      (excluded.latest_firmware, excluded.latest_source_url,
       excluded.latest_verified_at, excluded.stale_after_days)
"""

# Only rows that really change are updated, so a second run is a no-op (CA2).
_UPSERT_ENTRY = """
insert into public.firmware_compat
  (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url,
   verified_at, notes)
values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
on conflict (id) do update set
  name = excluded.name, kind = excluded.kind, repo_full_name = excluded.repo_full_name,
  firmware_min = excluded.firmware_min, firmware_max = excluded.firmware_max,
  state = excluded.state, source_url = excluded.source_url,
  verified_at = excluded.verified_at, notes = excluded.notes
where (firmware_compat.name, firmware_compat.kind, firmware_compat.repo_full_name,
       firmware_compat.firmware_min, firmware_compat.firmware_max, firmware_compat.state,
       firmware_compat.source_url, firmware_compat.verified_at, firmware_compat.notes)
  is distinct from
      (excluded.name, excluded.kind, excluded.repo_full_name, excluded.firmware_min,
       excluded.firmware_max, excluded.state, excluded.source_url, excluded.verified_at,
       excluded.notes)
"""


def run_firmware_sync(conn: psycopg.Connection, matrix: FirmwareMatrix, stats: dict) -> None:
    """Make the database mirror the matrix, in a single transaction."""
    changed = 0
    with conn.transaction():
        latest = matrix.latest
        changed += conn.execute(
            _UPSERT_INFO,
            (latest.version, latest.source_url, latest.verified_at, matrix.stale_after_days),
        ).rowcount
        for e in matrix.entries:
            changed += conn.execute(
                _UPSERT_ENTRY,
                (
                    e.id,
                    e.name,
                    e.kind,
                    e.repo,
                    e.firmware_min,
                    e.firmware_max,
                    e.state,
                    e.source_url,
                    e.verified_at,
                    e.notes,
                ),
            ).rowcount
        removed = conn.execute(
            "delete from public.firmware_compat where not (id = any(%s))",
            ([e.id for e in matrix.entries],),
        ).rowcount

    stats["items_seen"] = len(matrix.entries)
    stats["items_upserted"] = changed
    log.info(
        "firmware matrix: %d entries, %d changed, %d removed", len(matrix.entries), changed, removed
    )
