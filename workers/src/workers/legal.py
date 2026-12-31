"""Legal rule 5 (AGENTS.md) helpers shared by every job (SPEC004 / RF2, SPEC005 / RF9).

Sources and links must never point to sites that distribute firmware images, PKGs or games,
nor to anonymous file lockers / torrent indexes where those usually live. Domains match
themselves and any subdomain. Extend the list through a reviewed PR.
"""

import re
import unicodedata
from urllib.parse import urlsplit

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

# Words a generated sentence may not carry (SPEC035 / RF3), matched without accents. Not the
# discovery `sensitive_terms` of the panel: those include "store", which is legitimate homebrew.
# The web keeps a copy for the original descriptions (`EXCLUDED` in `lib/alerts-summary.ts`).
_BANNED_TERMS = re.compile(
    r"\b(pirat\w*|pirac\w*|crack(s|ed|ing|ead[oa]s?|ear)?|warez|torrents?|\w*debrid|"
    r"(descargar?|descargas|download(s|ing)?) (de )?(juegos|games)|"
    r"(juegos|games) (gratis|free|completos)|(free|full) games|"
    r"juegos\b.*\bsin (la )?firma\w*|sin (la )?firma\w*\b.*\bjuegos|"
    r"dlpsgame|nopaystation|psndl|mediafire|1fichier|rutracker|pirate ?bay)\b"
)


def banned_term(text: str) -> str | None:
    """Return the first excluded term found in `text`, if any."""
    folded = unicodedata.normalize("NFKD", text.casefold()).encode("ascii", "ignore").decode()
    match = _BANNED_TERMS.search(folded)
    return match.group(0) if match else None


_URL = re.compile(r"https?://[^\s<>\"')\]]+", re.IGNORECASE)


def banned_domain(url: str) -> str | None:
    """Return the banned domain `url` belongs to, if any."""
    try:
        host = (urlsplit(url).hostname or "").lower().rstrip(".")
    except ValueError:
        return None
    for domain in BANNED_DOMAINS:
        if host == domain or host.endswith("." + domain):
            return domain
    return None


def find_urls(text: str | None) -> list[str]:
    return _URL.findall(text or "")


def strip_banned_urls(text: str | None) -> tuple[str, int]:
    """Remove links to banned domains from `text`. Returns (clean text, links removed)."""
    removed = 0

    def _drop(match: re.Match) -> str:
        nonlocal removed
        if banned_domain(match.group(0)):
            removed += 1
            return "[enlace eliminado]"
        return match.group(0)

    return _URL.sub(_drop, text or ""), removed
