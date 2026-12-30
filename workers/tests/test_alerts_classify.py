"""SPEC033 / T2 — priority, leading phrases and weight (CA2, CA3). No database."""

from dataclasses import replace
from decimal import Decimal

import pytest

from workers.alerts.classify import TypeRule, best_type, classify, matches


def rule(type_, priority, weight, keywords=(), phrases=(), enabled=True):
    return TypeRule(
        type=type_,
        weight=Decimal(weight),
        keywords=tuple(keywords),
        phrases=tuple(phrases),
        priority=priority,
        enabled=enabled,
    )


# Seed keywords plus the ones added in production, with the SPEC033 priorities and new types.
RULES = (
    rule(
        "warning",
        1,
        "1.6",
        ["should you update", "don't update", "do not update", "brick", "bricked",
         "avoid updating", "stay on your firmware", "console ban", "ban risk"],
    ),
    rule(
        "firmware",
        2,
        "1.5",
        ["{fw} released", "{fw} out", "firmware update", "system software", "new ps5 firmware",
         "new ps5 update", "system update"],
    ),
    rule(
        "patch",
        3,
        "1.4",
        ["patched", "patched by sony", "fixed by sony", "blocked by sony", "no longer works",
         "stopped working"],
    ),
    rule(
        "guide",
        4,
        "0.9",
        ["guide", "how to", "tutorial", "setup", "explained", "walkthrough", "step by step"],
    ),
    rule("games", 5, "1.0", ["emulator", "emulation", "ps5sx3", "native port", "recomp", "decomp"]),
    rule("hen", 6, "1.1", [
        "hen", "kstuff", "etahen", "nexhen", "onionhen", "aniketoshen", "homebrew enabler",
    ]),
    rule("dns", 7, "1.3", ["dns"]),
    rule(
        "exploit",
        8,
        "1.3",
        ["jailbreak", "exploit", "hen", "kernel exploit", "kstuff", "jailbroken", "hypervisor",
         "userland", "etahen", "nexhen", "onionhen"],
        ["jailbreak released", "jailbreak has arrived", "jailbreak is out", "jailbreak is here",
         "jailbreak {fw} is out", "jailbreak {fw} is here", "exploit is public"],
    ),
    rule("new_app", 9, "1.0"),
    rule(
        "release",
        10,
        "1.0",
        ["release", "released", "new version", "now available", "big update", "major update"],
    ),
    rule(
        "video",
        11,
        "0.8",
        ["jailbreak news", "homebrew news", "homebrew", "emulator", "emulation", "ps5sx3",
         "linux", "cheats", "save", "saves", "mods", "themes", "payload", "payloads",
         "launcher", "itemzflow", "shadowmount", "shadowmountplus", "frame generation", "psvr2"],
    ),
)  # fmt: skip

NEW_TYPES = ("guide", "games", "hen")
NEW_OFF = tuple(replace(r, enabled=r.type not in NEW_TYPES) for r in RULES)
# What the database gives before the migration: no priority, no phrases, no new types.
LEGACY = tuple(replace(r, priority=None, phrases=()) for r in RULES if r.type not in NEW_TYPES)

GUIDE = "PS5 Jailbreak 14.42 Guide"
KSTUFF = "kstuff-ng-14.23 0.1.9"
PUBLIC = "PS5 Jailbreak 14.10 Exploit Is Public: Setup, What It Does & Limits"
RELEASED = "PS5 14.42 Jailbreak Released! (Early Setup Guide)"
RISK = "PS5 14.42 Kstuff-NG Explained (Should You Update?)"


@pytest.mark.parametrize(
    ("title", "expected"),
    [
        (GUIDE, "guide"),
        (KSTUFF, "hen"),
        (PUBLIC, "exploit"),
        (RELEASED, "exploit"),
        (RISK, "warning"),
        ("PS4 Jailbreak 14.04 Is Here: GoldHEN 2.4b19 + 14.05 & PS5 14.42 Explained", "exploit"),
        ("PS5 firmware update has arrived", "firmware"),
        ("Kraken with AniketosHEN", "hen"),
        ("PS5 emulator setup", "guide"),
        ("PS5SX3 emulator now available", "games"),
    ],
)
def test_types_with_the_new_ones_enabled(title, expected):
    assert classify(title, RULES) == expected


@pytest.mark.parametrize(
    "title",
    [
        GUIDE,
        KSTUFF,
        PUBLIC,
        RELEASED,
        RISK,
        "PS5 DNS to block the jailbreak patch",
        "Homebrew release",
        "PS5 14.42 Out, jailbreak patched",
        "PS5 emulator released",
        "Nothing to see here",
    ],
)
def test_with_the_new_types_disabled_the_result_is_the_old_one(title):
    assert classify(title, NEW_OFF) == classify(title, LEGACY)


@pytest.mark.parametrize("title", [GUIDE, KSTUFF, PUBLIC, RELEASED, RISK, "PS5 DNS jailbreak"])
def test_changing_weights_never_changes_the_type(title):
    swapped = tuple(replace(r, weight=Decimal(100 - (r.priority or 0))) for r in RULES)
    reversed_ = tuple(replace(r, weight=Decimal(r.priority or 0)) for r in RULES)
    assert classify(title, swapped) == classify(title, reversed_) == classify(title, RULES)


def test_without_priority_the_heaviest_wins_and_ties_go_by_identifier():
    assert classify("PS5 DNS jailbreak", LEGACY) == "dns"  # exploit and dns weigh 1.3
    assert classify("Jailbreak release", LEGACY) == "exploit"


def test_ties_by_priority_then_weight_then_identifier():
    a, b = rule("b-type", 2, "1.0", ["x"]), rule("a-type", 2, "1.0", ["x"])
    assert classify("x", [a, b]) == "a-type"
    assert classify("x", [replace(a, weight=Decimal("2")), b]) == "b-type"
    assert classify("x", [replace(a, priority=1), b]) == "b-type"


def test_a_phrase_matches_on_its_own_and_accepts_fw():
    lead = rule("lead", 9, "0.5", ["zzz"], ["{fw} is out"])
    other = rule("other", 1, "2.0", ["jailbreak"])
    assert matches("14.42 is out", [lead]) == {"lead": ["{fw} is out"]}
    assert classify("Jailbreak 14.42 is out", [other, lead]) == "lead"
    assert classify("Jailbreak is out", [other, lead]) == "other"


def test_warning_beats_a_phrase_and_a_disabled_type_never_wins():
    assert classify("PS5 jailbreak has arrived: do not update", RULES) == "warning"
    off = tuple(replace(r, enabled=r.type != "exploit") for r in RULES)
    assert classify("PS5 jailbreak has arrived", off) is None
    assert best_type({"missing"}, RULES) is None
