import type { Alert } from "./alerts";
import type { AlertUnit } from "./alerts-groups";
import { cleanMarkup } from "./snippet-text";

/**
 * SPEC035 — The line under the title of an alert. The view already puts the hand-written sentence before
 * the automatic one; without any, the original description of the repo or the app (D5), and then nothing.
 */

export const DESCRIPTION_LIMIT = 140;

/** Addresses with a scheme, `www.`, a path or an ending that is only of addresses: "agar.io" or "README.me" are names. */
const ADDRESS =
  /(?:[a-z][a-z\d+.-]*:\/\/|www\.|mailto:)\S*?(?=[.,;:!?)\]]*(?:\s|$))|(?<![\w@.-])(?:[\w-]+\.)+(?:(?:com|net|org|io|nz|to|me|gg|co|dev|app|ru|es|xyz|site|ly|be|tv|info|cc|sh|link|online|top)\/\S*?(?=[.,;:!?)\]]*(?:\s|$))|(?:com|net|org|gg|xyz|site|info|link|online|top)(?![\w-]|\.\w))/gi;

/**
 * The same terms that discard an automatic sentence (`_BANNED_TERMS` in `workers/legal.py`; keep both alike).
 * Without this, the original text would show what the job refused to write.
 */
const EXCLUDED =
  /\b(?:pirat\w*|pirac\w*|crack(?:s|ed|ing|ead[oa]s?|ear)?|warez|torrents?|\w*debrid|(?:descargar?|descargas|download(?:s|ing)?) (?:de )?(?:juegos|games)|(?:juegos|games) (?:gratis|free|completos)|(?:free|full) games|juegos\b.*\bsin (?:la )?firma\w*|sin (?:la )?firma\w*\b.*\bjuegos|dlpsgame|nopaystation|psndl|mediafire|1fichier|rutracker|pirate ?bay)\b/;

const isExcluded = (text: string) => EXCLUDED.test(text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, ""));

/** Their content is code, not text: it goes with the tags. */
const CODE_BLOCKS = /<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi;

const comparable = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Cuts on a whole word, the "…" included in the limit. An endless word, or a language without spaces, is cut where it falls. */
function truncate(text: string): string {
  const chars = [...text];
  if (chars.length <= DESCRIPTION_LIMIT) return text;
  const head = chars.slice(0, DESCRIPTION_LIMIT);
  const space = head.lastIndexOf(" ");
  const cut = head.slice(0, space > DESCRIPTION_LIMIT * 0.6 ? space : -1).join("");
  return `${cut.replace(/[\s.,;:!?¡¿(\-–—|·•]+$/u, "")}…`;
}

/** Third-party text as one plain line without markup or addresses; null when nothing new is left. */
export function cleanDescription(description: string | null, title: string): string | null {
  const plain = cleanMarkup((description ?? "").replace(CODE_BLOCKS, " "));
  if (isExcluded(plain.replace(/\s+/g, " "))) return null;
  const text = plain
    .replace(ADDRESS, "")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/\(\s*\)|\[\s*\]|<\s*>/g, "")
    .replace(/\s+/g, " ")
    .replace(/ (?=[.,;:!?](?:\s|$))/g, "")
    .replace(/[\s:;,(\-–—|·•]+$/u, "")
    .trim();
  const words = comparable(text);
  return words === "" || words === comparable(title) ? null : truncate(text);
}

export function alertSummary(alert: Pick<Alert, "title" | "summary" | "description">): string | null {
  return alert.summary ?? cleanDescription(alert.description, alert.title);
}

/** One per unit: the releases of a group are of one project and share it (D2). */
export function unitSummary(unit: Pick<AlertUnit, "items">): string | null {
  return alertSummary(unit.items.find((a) => a.summary) ?? unit.items[0]);
}
