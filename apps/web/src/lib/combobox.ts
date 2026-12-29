/**
 * SPEC025 / T3 — Pure decisions of the suggestion list (`components/search/suggestion-box.ts`): keyboard,
 * what fits in the field, what to underline and what to announce. Loaded with that module, not before.
 */
import { applySuggestion, foldName, type NameSuggestion, type ProjectName } from "./name-suggestions";

/** `active` is the index of the active option, or -1: nothing is preselected. */
export type ListState = { open: boolean; active: number; count: number };

export type KeyPress = {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
};

/**
 * What a key does to the list, or null to leave it to the browser. `open`, `move`, `choose` and `close`
 * replace the default action of the key (`open`, only if there is something to show); `dismiss` never does.
 */
export type KeyAction =
  | { type: "open"; active: number }
  | { type: "move"; active: number }
  | { type: "choose" }
  | { type: "close" }
  | { type: "dismiss" }
  | null;

export function keyAction(state: ListState, press: KeyPress): KeyAction {
  // While an IME composes, the keys belong to it (229 is how some browsers report them).
  if (press.isComposing || press.keyCode === 229) return null;
  const { open, active, count } = state;
  const { key } = press;
  // Tab leaves the field without choosing.
  if (key === "Tab") return open ? { type: "dismiss" } : null;
  if (press.ctrlKey || press.metaKey || press.shiftKey) return null;
  if (key === "ArrowDown" || key === "ArrowUp") {
    const down = key === "ArrowDown";
    if (!open) return { type: "open", active: press.altKey ? -1 : down ? 0 : -2 };
    if (press.altKey || count === 0) return null;
    const next = down ? active + 1 : (active < 0 ? count : active) - 1;
    return { type: "move", active: (next + count) % count };
  }
  if (!open) return null;
  // Enter without an active option sends the form.
  if (key === "Enter") return active >= 0 ? { type: "choose" } : { type: "dismiss" };
  if (key === "Escape") return { type: "close" };
  // The caret moves: the suggestions were for the word it was in.
  if (key === "ArrowLeft" || key === "ArrowRight" || key === "Home" || key === "End") return { type: "dismiss" };
  return null;
}

/** Index asked by an `open` action, once the number of options is known (-2 is the last one). */
export function openingIndex(active: number, count: number): number {
  return active === -2 ? count - 1 : Math.min(active, count - 1);
}

/** Only the suggestions that can be applied without going over `maxLength` (negative: no limit). */
export function fittingSuggestions(text: string, suggestions: NameSuggestion[], maxLength: number): NameSuggestion[] {
  if (maxLength < 0) return suggestions;
  return suggestions.filter((s) => applySuggestion(text, s).text.length <= maxLength);
}

/** Part of `name` that matches what was typed (accents and hyphens ignored), as `[start, end]`. */
export function matchRange(name: string, typed: string): [number, number] | null {
  const needle = foldName(typed);
  let folded = "";
  const from: number[] = [];
  let index = 0;
  for (const char of name) {
    for (const unit of foldName(char).split("")) {
      folded += unit;
      from.push(index);
    }
    index += char.length;
  }
  const at = needle ? folded.indexOf(needle) : -1;
  if (at < 0) return null;
  const last = from[at + needle.length - 1];
  return [from[at], last + String.fromCodePoint(name.codePointAt(last)!).length];
}

export function countMessage(count: number): string {
  if (count === 0) return "Sin sugerencias";
  return count === 1 ? "1 sugerencia" : `${count} sugerencias`;
}

/** The names of the answer of `/api/search/names`; anything unexpected is left out. */
export function parseNames(body: unknown): ProjectName[] {
  const names = (body as { names?: unknown } | null)?.names;
  if (!Array.isArray(names)) return [];
  return names.filter((n): n is ProjectName => typeof (n as ProjectName | null)?.name === "string");
}
