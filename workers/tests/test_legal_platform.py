"""legal.py and the PS5-only filter (SPEC005 / RF9, RF14, CA10, CA14)."""

import pytest

from workers.firmware_extract import extract_firmware_range
from workers.legal import banned_domain, find_urls, strip_banned_urls
from workers.platform import is_out_of_scope


def test_banned_domain_is_shared_with_the_firmware_matrix():
    from workers.firmware_matrix import config

    assert config.banned_domain is banned_domain
    assert banned_domain("https://www.mediafire.com/file/x") == "mediafire.com"
    assert banned_domain("https://github.com/a/b") is None
    assert banned_domain("not a url") is None


def test_strip_banned_urls_keeps_legit_links():
    text = (
        "Repo: https://github.com/a/b\nMirror: https://mega.nz/file/xyz and http://1fichier.com/?x"
    )
    clean, removed = strip_banned_urls(text)
    assert removed == 2
    assert "https://github.com/a/b" in clean
    assert "mega.nz" not in clean and "1fichier" not in clean
    assert find_urls(clean) == ["https://github.com/a/b"]


# CA14: real titles from the T1 probe (D14).
@pytest.mark.parametrize(
    ("title", "out"),
    [
        ("PS4 6.xx Exploit Progress: Why noBD Owners Care", True),
        ("Private GoldHEN on PS4 14.04: No Public Release Yet", True),
        ("Nintendo Switch 2 Homebrew Guide! CivSwitch Setup, Features & First Look", True),
        ("PS4/PS5 Jailbreak News: PS5 14.42 & PS4 14.05 Released, JB Status", False),
        ("nexHEN 1.10: PS5 Folders and Crash Fixes", False),
        ("Retro Emulators Inside GTA VI: Digamma 0.3.4", False),
        ("NexHEN Released for the PS4 & PS5, The Best HEN project yet?", False),
        ("Native app for the PlayStation 5", False),
        ("Works on PS4-PS5", False),
    ],
)
def test_platform_filter(title, out):
    assert is_out_of_scope(title) is out


def test_platform_terms_are_configurable():
    assert is_out_of_scope("Homebrew for Xbox", ("ps5",), ("xbox",))
    assert not is_out_of_scope("Homebrew for Xbox", ("ps5",), ())


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("PS5 firmware 14.42 & PS4 firmware 14.05", ("14.42", "14.42")),
        ("PS4 firmware 14.05 only", None),
        ("PS4 system software 9.00 exploit", None),
        ("Works on PS4/PS5 firmware 13.60", ("13.60", "13.60")),
        ("PS4 and PS5 firmware 13.60", ("13.60", "13.60")),
        ("Supports FW 4.03-13.60 on PS5", ("4.03", "13.60")),
    ],
)
def test_firmware_after_another_platform_is_ignored(text, expected):
    fw = extract_firmware_range(text)
    if expected is None:
        assert fw is None
    else:
        assert (str(fw.min), str(fw.max)) == expected
