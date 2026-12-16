"""Parsers for homebrew catalogs (SPEC005 / RF6, D11). Formats measured in T1 (D14).

Download fields (artifact URLs, checksums, file names, icons) are dropped: catalogs are used as
information only, and the only link kept is the developer's source repository on GitHub.
"""

import re
from dataclasses import dataclass

from workers.legal import banned_domain

_GITHUB_REPO_URL = re.compile(
    r"^https://github\.com/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}/?$"
)

PROSPEROSTORE_DROP = frozenset({"artifact_url", "sha256", "icon_url"})
PAYLOAD_MANAGER_DROP = frozenset({"url", "filename", "checksum", "icon_key", "details_url"})


class CatalogFormatError(ValueError):
    pass


@dataclass(frozen=True)
class CatalogApp:
    app_key: str
    name: str
    author: str | None
    version: str | None
    category: str | None
    description: str | None
    source_repo: str | None
    raw: dict


def _text(value: object) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


def source_repo(value: object) -> str | None:
    """Accept only a GitHub repository URL outside the banned domains."""
    url = _text(value)
    if not url or not _GITHUB_REPO_URL.match(url) or banned_domain(url):
        return None
    return url.rstrip("/")


def parse_prosperostore(record: object) -> CatalogApp:
    """One apps/<TITLEID>.json record of darkxex/ps5-homebrew-catalog."""
    if not isinstance(record, dict):
        raise CatalogFormatError("record must be an object")
    app_key, name = _text(record.get("titleid")), _text(record.get("name"))
    if not app_key or not name:
        raise CatalogFormatError("record needs titleid and name")
    return CatalogApp(
        app_key=app_key,
        name=name,
        author=_text(record.get("author")),
        version=_text(record.get("version")),
        category=_text(record.get("category")),
        description=_text(record.get("description")),
        source_repo=source_repo(record.get("source_repo")),
        raw={k: v for k, v in record.items() if k not in PROSPEROSTORE_DROP},
    )


def parse_payload_manager(data: object) -> list[CatalogApp]:
    """A PS5 Payload Manager repository.json: {name, icons_url, payloads: [...]}."""
    if not isinstance(data, dict) or not isinstance(data.get("payloads"), list):
        raise CatalogFormatError("repository.json needs a payloads list")
    apps: list[CatalogApp] = []
    for i, item in enumerate(data["payloads"]):
        if not isinstance(item, dict):
            raise CatalogFormatError(f"payloads[{i}] must be an object")
        app_key, name = _text(item.get("id")), _text(item.get("name"))
        if not app_key or not name:
            raise CatalogFormatError(f"payloads[{i}] needs id and name")
        apps.append(
            CatalogApp(
                app_key=app_key,
                name=name,
                author=_text(item.get("author")),
                version=_text(item.get("version")),
                category=_text(item.get("category")),
                description=_text(item.get("description")),
                source_repo=source_repo(item.get("source")),
                raw={k: v for k, v in item.items() if k not in PAYLOAD_MANAGER_DROP},
            )
        )
    return apps
