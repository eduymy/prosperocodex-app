"""firmware_matrix.yaml validation (SPEC004 / RF1, RF2, CA1)."""

import copy
from datetime import date
from decimal import Decimal

import pytest

from workers.firmware_matrix.config import (
    ConfigError,
    banned_domain,
    load_matrix,
    parse_matrix,
)

TODAY = date(2026, 12, 16)
TRACKED = frozenset({"owner/exploit", "owner/payload"})

VALID = {
    "settings": {"stale_after_days": 30},
    "latest_firmware": {
        "version": "14.00",
        "source_url": "https://www.playstation.com/es-es/support/hardware/ps5/system-software/",
        "verified_at": date(2026, 12, 16),
    },
    "entries": [
        {
            "id": "some-exploit",
            "name": "Some Exploit",
            "kind": "exploit",
            "repo": "Owner/Exploit",
            "firmware_min": "7.00",
            "firmware_max": "13.60",
            "state": "works",
            "source_url": "https://github.com/Owner/Exploit",
            "verified_at": "2026-12-16",
            "notes": "  Needs several tries.  ",
        },
        {
            "id": "open-hen",
            "name": "Open HEN",
            "kind": "hen",
            "firmware_min": 10.0,
            "firmware_max": None,
            "state": "partial",
            "source_url": "https://example.org/hen",
            "verified_at": date(2026, 11, 1),
        },
    ],
}


def parse(data):
    return parse_matrix(data, TRACKED, TODAY)


def broken(path: str, value):
    """Copy VALID and set `entries.0.kind`-style path to value (None deletes the key)."""
    data = copy.deepcopy(VALID)
    *parents, last = path.split(".")
    node = data
    for p in parents:
        node = node[int(p)] if p.isdigit() else node[p]
    if value is None:
        del node[int(last) if last.isdigit() else last]
    else:
        node[int(last) if last.isdigit() else last] = value
    return data


def test_valid_matrix_is_parsed_and_normalized():
    m = parse(VALID)
    assert m.stale_after_days == 30
    assert m.latest.version == Decimal("14.00")
    exploit, hen = m.entries
    assert (exploit.firmware_min, exploit.firmware_max) == (Decimal("7.00"), Decimal("13.60"))
    assert exploit.verified_at == date(2026, 12, 16)
    assert exploit.notes == "Needs several tries."
    assert exploit.repo == "Owner/Exploit"
    assert (hen.firmware_min, hen.firmware_max, hen.repo, hen.notes) == (
        Decimal("10.00"),
        None,
        None,
        None,
    )


@pytest.mark.parametrize(
    ("path", "value", "message"),
    [
        ("entries.1.id", "some-exploit", "entries[1] some-exploit: duplicated id"),
        ("entries.0.id", "Some_Exploit", "entries[0]: id must be kebab-case"),
        ("entries.0.kind", "warez", "entries[0] some-exploit: invalid kind 'warez'"),
        ("entries.0.state", "maybe", "entries[0] some-exploit: invalid state 'maybe'"),
        (
            "entries.0.firmware_min",
            "13.600",
            "entries[0] some-exploit: firmware_min invalid firmware",
        ),
        (
            "entries.0.firmware_min",
            None,
            "entries[0] some-exploit: firmware_min must be a firmware",
        ),
        ("entries.0.firmware_max", "6.00", "firmware_min 7.00 is greater than firmware_max 6.00"),
        ("entries.0.firmware_max", "14.01", "range goes beyond latest_firmware 14.00"),
        (
            "entries.0.verified_at",
            "2026-12-17",
            "entries[0] some-exploit: verified_at 2026-12-17 is in the future",
        ),
        ("entries.0.verified_at", "ayer", "entries[0] some-exploit: verified_at must be a date"),
        (
            "entries.0.source_url",
            "http://github.com/x/y",
            "entries[0] some-exploit: source_url must be an https URL",
        ),
        ("entries.0.source_url", "https://mega.nz/file/abc", "banned domain (mega.nz)"),
        ("entries.0.source_url", "https://www.dlpsgame.com/ps5", "banned domain (dlpsgame.com)"),
        ("entries.0.repo", "owner/untracked", "repo owner/untracked is not tracked"),
        ("entries.0.name", None, "entries[0] some-exploit: name is required"),
        (
            "latest_firmware.source_url",
            "https://1fichier.com/?x",
            "latest_firmware: source_url points to a banned",
        ),
        ("latest_firmware", None, "latest_firmware is required"),
        ("settings.stale_after_days", 0, "settings.stale_after_days must be a positive integer"),
    ],
)
def test_invalid_matrix_names_the_culprit(path, value, message):
    with pytest.raises(ConfigError) as exc:
        parse(broken(path, value))
    assert message in str(exc.value)


def test_entries_must_be_a_list():
    with pytest.raises(ConfigError, match="entries must be a list"):
        parse({**VALID, "entries": {"a": 1}})


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://mega.nz/folder/x", "mega.nz"),
        ("https://sub.MEDIAFIRE.com/file", "mediafire.com"),
        ("https://notmega.nz/x", None),
        ("https://github.com/mega.nz/repo", None),
        ("https://www.playstation.com/", None),
    ],
)
def test_banned_domain_matches_domain_and_subdomains(url, expected):
    assert banned_domain(url) == expected


def test_repository_matrix_is_valid():
    """The real workers/config/firmware_matrix.yaml must always pass --check (CA1)."""
    load_matrix()
