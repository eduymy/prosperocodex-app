"""alerts.yaml validation (SPEC005 / RF4, CA2) and keyword classification (RF8, CA8)."""

import copy
from decimal import Decimal

import pytest

from workers.alerts.classify import TypeRule, classify, matches, normalize
from workers.alerts.config import ALERT_TYPES, ConfigError, load_config, parse_config

VALID = {
    "settings": {
        "alert_ttl_days": 7,
        "half_life_hours": 48,
        "first_run_days": 14,
        "youtube_max_results": 10,
        "release_alert_categories": ["exploit", "hen"],
        "ps5_terms": ["ps5"],
        "other_platform_terms": ["ps4"],
    },
    "alert_types": [
        {"type": t, "label": t.title(), "weight": 1, "keywords": [t]} for t in ALERT_TYPES
    ],
    "youtube_channels": [{"handle": "@chan", "name": "Chan", "review_note": "ok"}],
    "catalog_sources": [
        {
            "id": "store",
            "kind": "prosperostore",
            "name": "Store",
            "repo": "a/b",
            "path": "apps/",
            "review_note": "ok",
        }
    ],
}


def mutate(fn):
    data = copy.deepcopy(VALID)
    fn(data)
    return data


def test_repository_config_is_valid():
    config = load_config()
    assert {t.type for t in config.types} == set(ALERT_TYPES)
    assert all(c.review_note for c in config.channels + config.catalogs)


def test_valid_config_parses():
    config = parse_config(VALID)
    assert config.catalogs[0].path == "apps"
    assert config.types[0].weight == Decimal("1")


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda d: d["catalog_sources"].append(dict(d["catalog_sources"][0])), "duplicated id"),
        (lambda d: d["catalog_sources"][0].update(id="Not_Kebab"), "kebab-case"),
        (lambda d: d["catalog_sources"][0].update(kind="store"), "unknown kind"),
        (lambda d: d["catalog_sources"][0].pop("review_note"), "review_note is required"),
        (lambda d: d["catalog_sources"][0].update(repo="https://mega.nz/x"), "invalid repo"),
        (
            lambda d: d["youtube_channels"].append(dict(d["youtube_channels"][0])),
            "duplicated handle",
        ),
        (lambda d: d["youtube_channels"][0].update(handle="chan"), "invalid handle"),
        (lambda d: d["youtube_channels"][0].pop("review_note"), "review_note is required"),
        (lambda d: d["alert_types"][0].update(type="rumor"), "unknown type"),
        (lambda d: d["alert_types"].append(dict(d["alert_types"][0])), "duplicated type"),
        (lambda d: d["alert_types"][0].update(weight=0), "positive number"),
        (lambda d: d["alert_types"].pop(), "missing types"),
        (lambda d: d["settings"].update(alert_ttl_days=0), "alert_ttl_days"),
        (lambda d: d["settings"].update(youtube_max_results=51), "at most 50"),
        (lambda d: d["settings"].update(release_alert_categories=["warez"]), "unknown categories"),
        (lambda d: d["settings"].update(ps5_terms=[]), "ps5_terms must not be empty"),
    ],
)
def test_invalid_configs_name_the_culprit(change, message):
    with pytest.raises(ConfigError, match=message):
        parse_config(mutate(change))


# ---- classification (CA8) --------------------------------------------------------------------

RULES = (
    TypeRule("warning", Decimal("1.6"), ("should you update", "don't update", "brick")),
    TypeRule("firmware", Decimal("1.5"), ("{fw} released", "{fw} out")),
    TypeRule("exploit", Decimal("1.3"), ("jailbreak", "hen", "kstuff")),
    TypeRule("dns", Decimal("1.3"), ("dns",), enabled=False),
    TypeRule("release", Decimal("1.0"), ("release", "released")),
    TypeRule("video", Decimal("0.8"), ("jailbreak news",)),
)


@pytest.mark.parametrize(
    ("title", "expected"),
    [
        ("PS4/PS5 Jailbreak News: PS5 14.42 & PS4 14.05 Released, JB Status", "firmware"),
        ("NexHEN Released for the PS4 & PS5, The Best HEN project yet?", "exploit"),
        ("PS5 14.42 & PS4 14.05 Out: Jailbreak Status, Should You Update?", "warning"),
        ("Run Windows 11 on a Jailbroken PS5 (13.60 or lower)", None),  # whole words only
        ("PS5 DNS down again", None),  # disabled type
        ("PS5 Don’t Update!", "warning"),  # curly apostrophe
        ("JAILBREAK", "exploit"),  # case
        ("Versión publicada", None),
    ],
)
def test_classify_real_titles(title, expected):
    assert classify(title, RULES) == expected


def test_matches_reports_every_keyword_and_ignores_accents():
    assert normalize("Ácido  ÑANDÚ") == "acido nandu"
    found = matches("PS5 Jailbreak News: kstuff 1.03", RULES)
    assert found["exploit"] == ["jailbreak", "kstuff"]
    assert found["video"] == ["jailbreak news"]
