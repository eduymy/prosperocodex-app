"""Load and validate workers/config/alerts.yaml (SPEC005 / RF3, RF4).

Transitional source of truth until the admin panel (SPEC006): alerts-config-sync copies it
into the alert_* tables, which are what the jobs and the web actually read (D8).
"""

import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path

import yaml

from workers.github.config import CATEGORIES

DEFAULT_PATH = Path(__file__).resolve().parents[3] / "config" / "alerts.yaml"

ALERT_TYPES = (
    "firmware",
    "exploit",
    "patch",
    "warning",
    "dns",
    "release",
    "new_app",
    "video",
)
CATALOG_KINDS = frozenset({"prosperostore", "payload_manager"})

_ID = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
_HANDLE = re.compile(r"^@[A-Za-z0-9._-]{3,100}$")
_REPO = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$")


class ConfigError(ValueError):
    pass


@dataclass(frozen=True)
class AlertSettings:
    alert_ttl_days: int
    half_life_hours: Decimal
    first_run_days: int
    youtube_max_results: int
    release_alert_categories: tuple[str, ...]
    ps5_terms: tuple[str, ...]
    other_platform_terms: tuple[str, ...]


@dataclass(frozen=True)
class AlertType:
    type: str
    label: str
    weight: Decimal
    keywords: tuple[str, ...]
    enabled: bool = True


@dataclass(frozen=True)
class YouTubeChannel:
    handle: str
    name: str
    review_note: str
    enabled: bool = True


@dataclass(frozen=True)
class CatalogSource:
    id: str
    kind: str
    name: str
    repo: str
    path: str
    review_note: str
    enabled: bool = True


@dataclass(frozen=True)
class AlertsConfig:
    settings: AlertSettings
    types: tuple[AlertType, ...]
    channels: tuple[YouTubeChannel, ...]
    catalogs: tuple[CatalogSource, ...]


# ---- field helpers ---------------------------------------------------------------------------


def _text(value: object, where: str, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ConfigError(f"{where}: {field} is required")
    return value.strip()


def _bool(value: object, where: str, field: str) -> bool:
    if value is None:
        return True
    if not isinstance(value, bool):
        raise ConfigError(f"{where}: {field} must be true or false")
    return value


def _positive_int(value: object, where: str, *, maximum: int | None = None) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ConfigError(f"{where} must be a positive integer, got {value!r}")
    if maximum is not None and value > maximum:
        raise ConfigError(f"{where} must be at most {maximum}, got {value}")
    return value


def _positive_decimal(value: object, where: str) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        raise ConfigError(f"{where} must be a positive number, got {value!r}")
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        raise ConfigError(f"{where} must be a positive number, got {value!r}") from None
    if not number.is_finite() or number <= 0:
        raise ConfigError(f"{where} must be a positive number, got {value!r}")
    return number


def _str_list(value: object, where: str, *, required: bool = False) -> tuple[str, ...]:
    if value is None:
        value = []
    if not isinstance(value, list) or not all(isinstance(v, str) and v.strip() for v in value):
        raise ConfigError(f"{where} must be a list of non-empty strings")
    items = tuple(v.strip().lower() for v in value)
    if len(set(items)) != len(items):
        raise ConfigError(f"{where} has duplicated values")
    if required and not items:
        raise ConfigError(f"{where} must not be empty")
    return items


def _list(data: dict, key: str) -> list:
    value = data.get(key) or []
    if not isinstance(value, list):
        raise ConfigError(f"{key} must be a list")
    return value


# ---- sections --------------------------------------------------------------------------------


def _parse_settings(raw: object) -> AlertSettings:
    if not isinstance(raw, dict):
        raise ConfigError("settings is required")
    categories = _str_list(raw.get("release_alert_categories"), "settings.release_alert_categories")
    unknown = sorted(set(categories) - CATEGORIES)
    if unknown:
        raise ConfigError(
            f"settings.release_alert_categories: unknown categories {unknown} "
            f"(valid: {', '.join(sorted(CATEGORIES))})"
        )
    return AlertSettings(
        alert_ttl_days=_positive_int(raw.get("alert_ttl_days"), "settings.alert_ttl_days"),
        half_life_hours=_positive_decimal(raw.get("half_life_hours"), "settings.half_life_hours"),
        first_run_days=_positive_int(raw.get("first_run_days"), "settings.first_run_days"),
        youtube_max_results=_positive_int(
            raw.get("youtube_max_results"), "settings.youtube_max_results", maximum=50
        ),
        release_alert_categories=categories,
        ps5_terms=_str_list(raw.get("ps5_terms"), "settings.ps5_terms", required=True),
        other_platform_terms=_str_list(
            raw.get("other_platform_terms"), "settings.other_platform_terms"
        ),
    )


def _parse_types(items: list) -> tuple[AlertType, ...]:
    types: dict[str, AlertType] = {}
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            raise ConfigError(f"alert_types[{i}] must be a mapping")
        kind = item.get("type")
        if kind not in ALERT_TYPES:
            raise ConfigError(
                f"alert_types[{i}]: unknown type {kind!r} (valid: {', '.join(ALERT_TYPES)})"
            )
        where = f"alert_types[{i}] {kind}"
        if kind in types:
            raise ConfigError(f"{where}: duplicated type")
        types[kind] = AlertType(
            type=kind,
            label=_text(item.get("label"), where, "label"),
            weight=_positive_decimal(item.get("weight"), f"{where}: weight"),
            keywords=_str_list(item.get("keywords"), f"{where}: keywords"),
            enabled=_bool(item.get("enabled"), where, "enabled"),
        )
    missing = [t for t in ALERT_TYPES if t not in types]
    if missing:
        raise ConfigError(f"alert_types: missing types {missing} (list them, even disabled)")
    return tuple(types[t] for t in ALERT_TYPES)


def _parse_channels(items: list) -> tuple[YouTubeChannel, ...]:
    channels: list[YouTubeChannel] = []
    seen: set[str] = set()
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            raise ConfigError(f"youtube_channels[{i}] must be a mapping")
        handle = item.get("handle")
        if not isinstance(handle, str) or not _HANDLE.match(handle):
            raise ConfigError(f"youtube_channels[{i}]: invalid handle {handle!r} (e.g. @name)")
        where = f"youtube_channels[{i}] {handle}"
        if handle.lower() in seen:
            raise ConfigError(f"{where}: duplicated handle")
        seen.add(handle.lower())
        channels.append(
            YouTubeChannel(
                handle=handle,
                name=_text(item.get("name"), where, "name"),
                review_note=_text(item.get("review_note"), where, "review_note"),
                enabled=_bool(item.get("enabled"), where, "enabled"),
            )
        )
    return tuple(channels)


def _parse_catalogs(items: list) -> tuple[CatalogSource, ...]:
    catalogs: list[CatalogSource] = []
    seen: set[str] = set()
    for i, item in enumerate(items):
        if not isinstance(item, dict):
            raise ConfigError(f"catalog_sources[{i}] must be a mapping")
        source_id = item.get("id")
        if not isinstance(source_id, str) or not _ID.match(source_id):
            raise ConfigError(f"catalog_sources[{i}]: id must be kebab-case, got {source_id!r}")
        where = f"catalog_sources[{i}] {source_id}"
        if source_id in seen:
            raise ConfigError(f"{where}: duplicated id")
        seen.add(source_id)
        kind = item.get("kind")
        if kind not in CATALOG_KINDS:
            raise ConfigError(
                f"{where}: unknown kind {kind!r} (valid: {', '.join(sorted(CATALOG_KINDS))})"
            )
        repo = item.get("repo")
        if not isinstance(repo, str) or not _REPO.match(repo):
            raise ConfigError(f"{where}: invalid repo {repo!r} (expected owner/name on GitHub)")
        catalogs.append(
            CatalogSource(
                id=source_id,
                kind=kind,
                name=_text(item.get("name"), where, "name"),
                repo=repo,
                path=_text(item.get("path"), where, "path").strip("/"),
                review_note=_text(item.get("review_note"), where, "review_note"),
                enabled=_bool(item.get("enabled"), where, "enabled"),
            )
        )
    return tuple(catalogs)


def parse_config(data: object) -> AlertsConfig:
    if not isinstance(data, dict):
        raise ConfigError("alerts config must be a mapping")
    return AlertsConfig(
        settings=_parse_settings(data.get("settings")),
        types=_parse_types(_list(data, "alert_types")),
        channels=_parse_channels(_list(data, "youtube_channels")),
        catalogs=_parse_catalogs(_list(data, "catalog_sources")),
    )


def load_config(path: Path = DEFAULT_PATH) -> AlertsConfig:
    try:
        data = yaml.safe_load(path.read_text(encoding="utf-8"))
    except (OSError, yaml.YAMLError) as exc:
        raise ConfigError(f"cannot read {path.name}: {exc}") from exc
    return parse_config(data)
