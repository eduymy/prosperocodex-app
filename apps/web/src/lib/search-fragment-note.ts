/**
 * SPEC009 / D4 — A card can hold two documents (a video and its transcript) and shows the dates,
 * status and firmware of its best fragment. These are the ways another fragment differs from that. Pure.
 */

import { formatDate } from "./format";
import { firmwareRangeLabel, type SearchResult } from "./search";
import { VALIDITY_STATUS } from "./status";

export function fragmentNotes(fragment: SearchResult, card: SearchResult): string[] {
  const notes: string[] = [];
  if (!fragment.firmware_match || fragment.firmware_min !== card.firmware_min || fragment.firmware_max !== card.firmware_max) {
    const estimated = fragment.firmware_source === "llm" ? ", estimado por IA" : "";
    const other = fragment.firmware_match ? "" : " (otro firmware)";
    notes.push(`Firmware de este fragmento: ${firmwareRangeLabel(fragment.firmware_min, fragment.firmware_max)}${estimated}${other}`);
  }
  if (fragment.status !== card.status) notes.push(`Estado de este fragmento: ${VALIDITY_STATUS[fragment.status].label}`);
  const published = formatDate(fragment.published_at);
  if (published !== formatDate(card.published_at)) notes.push(`Publicado: ${published}`);
  const verified = formatDate(fragment.last_verified_at);
  if (verified !== formatDate(card.last_verified_at)) notes.push(`Verificado: ${verified}`);
  return notes;
}

/**
 * Indexed descriptions often start with the title of their document, which the card already shows.
 * Returns the snippet without that repetition (empty when the title was all of it). Pure.
 */
export function snippetWithoutTitle(snippet: string, title: string): string {
  const text = snippet.trimStart().replace(/^#+\s*/, "");
  if (title === "" || !text.startsWith(title)) return snippet;
  const rest = text.slice(title.length);
  // "Kstuff" must not cut "Kstuff-ng is…".
  if (rest !== "" && !/^[\s.:|!?–—]/.test(rest)) return snippet;
  return rest.replace(/^[\s.:|–—-]+/, "");
}
