"""Load and validate workers/config/firmware_matrix.yaml (SPEC004 / RF1, RF2)."""

import re
from contextlib import suppress
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlsplit

import yaml

from workers import firmware
from workers.github.config import DEFAULT_PATH as GITHUB_CONFIG_PATH
from workers.github.config import load_config as load_github_config

DEFAULT_PATH = Path(__file__).resolve().parents[3] / "config" / "firmware_matrix.yaml"

KINDS = frozenset({"exploit", "hen", "payload"})
STATES = frozenset({"works", "partial", "patched"})

# Legal rule 5 (AGENTS.md): sources must never point to sites that distribute firmware
# images, PKGs or games, nor to anonymous file lockers / torrent indexes where those usually
# live. Matches the domain and any subdomain. Extend through a reviewed PR.
BANNED_DOMAINS = frozenset(
    {
        # PKG / game download sites
        "dlpsgame.com",
        "nopaystation.com",
        "psndl.net",
        # file lockers
        "mega.nz",
        "mega.io",
        "mediafire.com",
        "1fichier.com",
        "rapidgator.net",
        "uptobox.com",
        "pixeldrain.com",
        "gofile.io",
        "krakenfiles.com",
        "zippyshare.com",
        # torrent indexes
        "thepiratebay.org",
        "1337x.to",
        "rutracker.org",
    }
)

_ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class ConfigError(ValueError):
    pass


@dataclass(frozen=True)
class LatestFirmware:
    version: Decimal
    source_url: str
    verified_at: date


@dataclass(frozen=True)
class MatrixEntry:
    id: str
    name: str
    kind: str
    repo: str | None
    firmware_min: Decimal
    firmware_max: Decimal | None
    state: str
    source_url: str
    verified_at: date
    notes: str | None


@dataclass(frozen=True)
class FirmwareMatrix:
    stale_after_days: int
    latest: LatestFirmware
    entries: tuple[MatrixEntry, ...]


def banned_domain(url: str) -> str | None:
    """Return the banned domain `url` belongs to, if any."""
    host = (urlsplit(url).hostname or "").lower().rstrip(".")
    for domain in BANNED_DOMAINS:
        if host == domain or host.endswith("." + domain):
            return domain
    return None


def _source_url(value: object, where: str) -> str:
    if (
        not isinstance(value, str)
        or not value.startswith("https://")
        or not urlsplit(value).hostname
    ):
        raise ConfigError(f"{where}: source_url must be an https URL, got {value!r}")
    domain = banned_domain(value)
    if domain:
        raise ConfigError(f"{where}: source_url points to a banned domain ({domain})")
    return value


def _version(value: object, where: str, field: str) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, str | int | float):
        raise ConfigError(
            f'{where}: {field} must be a firmware version like "13.60", got {value!r}'
        )
    try:
        return firmware.parse(str(value))
    except firmware.InvalidFirmwareError as exc:
        raise ConfigError(f"{where}: {field} {exc}") from exc


def _date(value: object, where: str, today: date) -> date:
    if isinstance(value, str):
        with suppress(ValueError):
            value = date.fromisoformat(value)
    if isinstance(value, datetime):
        value = value.date()
    if not isinstance(value, date):
        raise ConfigError(f"{where}: verified_at must be a date (YYYY-MM-DD), got {value!r}")
    if value > today:
        raise ConfigError(f"{where}: verified_at {value} is in the future")
    return value


def _text(value: object, where: str, field: str, *, required: bool) -> str | None:
    if value is None or (isinstance(value, str) and not value.strip()):
        if required:
            raise ConfigError(f"{where}: {field} is required")
        return None
    if not isinstance(value, str):
        raise ConfigError(f"{where}: {field} must be text")
    return value.strip()


def parse_matrix(data: object, tracked_repos: frozenset[str], today: date) -> FirmwareMatrix:
    """Validate the YAML content. `tracked_repos` are lower-case names from github_repos.yaml."""
    if not isinstance(data, dict):
        raise ConfigError("firmware matrix must be a mapping")

    settings = data.get("settings") or {}
    stale = settings.get("stale_after_days") if isinstance(settings, dict) else None
    if isinstance(stale, bool) or not isinstance(stale, int) or stale <= 0:
        raise ConfigError("settings.stale_after_days must be a positive integer")

    raw_latest = data.get("latest_firmware")
    if not isinstance(raw_latest, dict):
        raise ConfigError("latest_firmware is required")
    latest = LatestFirmware(
        version=_version(raw_latest.get("version"), "latest_firmware", "version"),
        source_url=_source_url(raw_latest.get("source_url"), "latest_firmware"),
        verified_at=_date(raw_latest.get("verified_at"), "latest_firmware", today),
    )

    entries: list[MatrixEntry] = []
    seen: set[str] = set()
    raw_entries = data.get("entries") or []
    if not isinstance(raw_entries, list):
        raise ConfigError("entries must be a list")
    for i, item in enumerate(raw_entries):
        if not isinstance(item, dict):
            raise ConfigError(f"entries[{i}] must be a mapping")
        entry_id = item.get("id")
        if not isinstance(entry_id, str) or not _ID.match(entry_id):
            raise ConfigError(f"entries[{i}]: id must be kebab-case, got {entry_id!r}")
        where = f"entries[{i}] {entry_id}"
        if entry_id in seen:
            raise ConfigError(f"{where}: duplicated id")
        seen.add(entry_id)

        kind = item.get("kind")
        if kind not in KINDS:
            raise ConfigError(f"{where}: invalid kind {kind!r} (valid: {', '.join(sorted(KINDS))})")
        state = item.get("state")
        if state not in STATES:
            raise ConfigError(
                f"{where}: invalid state {state!r} (valid: {', '.join(sorted(STATES))})"
            )

        fmin = _version(item.get("firmware_min"), where, "firmware_min")
        raw_max = item.get("firmware_max")
        fmax = None if raw_max in (None, "") else _version(raw_max, where, "firmware_max")
        if fmax is not None and fmin > fmax:
            raise ConfigError(f"{where}: firmware_min {fmin} is greater than firmware_max {fmax}")
        if max(fmin, fmax or fmin) > latest.version:
            raise ConfigError(
                f"{where}: range goes beyond latest_firmware {firmware.format(latest.version)}"
            )

        repo = _text(item.get("repo"), where, "repo", required=False)
        if repo is not None and repo.lower() not in tracked_repos:
            raise ConfigError(f"{where}: repo {repo} is not tracked in github_repos.yaml")

        entries.append(
            MatrixEntry(
                id=entry_id,
                name=_text(item.get("name"), where, "name", required=True),
                kind=kind,
                repo=repo,
                firmware_min=fmin,
                firmware_max=fmax,
                state=state,
                source_url=_source_url(item.get("source_url"), where),
                verified_at=_date(item.get("verified_at"), where, today),
                notes=_text(item.get("notes"), where, "notes", required=False),
            )
        )

    return FirmwareMatrix(stale_after_days=stale, latest=latest, entries=tuple(entries))


def load_matrix(
    path: Path = DEFAULT_PATH,
    github_config_path: Path = GITHUB_CONFIG_PATH,
    today: date | None = None,
) -> FirmwareMatrix:
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise ConfigError(f"cannot read {path.name}: {exc}") from exc
    tracked = load_github_config(github_config_path).tracked_names
    return parse_matrix(data, tracked, today or date.today())
