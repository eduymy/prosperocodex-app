/**
 * SPEC025 / RF1, D3 — Name suggestions for the search field. Pure, without dependencies and small: it
 * runs in the browser (the suggestion code has a 5 KB budget).
 */

export type ProjectName = { name: string; category?: string };

/** A project offered for the text being typed; `start`–`end` is the part of the text it replaces. */
export type NameSuggestion = ProjectName & { start: number; end: number };

export const MIN_TYPED = 2;
export const MAX_SUGGESTIONS = 6;

/** Comparable form: no accents, case, hyphens, underscores or spaces. */
export function foldName(value: string): string {
  return value.normalize("NFD").replace(/[\p{M}\s_\-‐-―]/gu, "").toLowerCase();
}

/** Lengths of the folded name at which one of its parts ends ("Shadow|Mount|Plus", "ps5|theme"). */
function partEnds(name: string): Set<number> {
  const ends = new Set<number>();
  let length = 0;
  for (const part of name.split(/[\s_\-‐-―]+|(?<=[\p{Ll}\p{N}])(?=\p{Lu})|(?<=\p{N})(?=\p{Ll})/u)) {
    length += foldName(part).length;
    ends.add(length);
  }
  return ends;
}

/** Words of a question with their positions; punctuation around a word is not part of it. */
function words(text: string): { start: number; end: number }[] {
  return Array.from(text.matchAll(/[^\s¿?¡!,;:()"'«».](?:[^\s¿?¡!,;:()"'«»]*[^\s¿?¡!,;:()"'«».])?/gu), (m) => ({
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/**
 * Projects for the word under the caret: at most six, the names that start like it before the ones that
 * contain it, keeping the order of `names`. A name of several words ("Relapse Exploit") also matches
 * the previous words, and then replaces all of them.
 */
export function suggestNames(names: ProjectName[], text: string, caret: number): NameSuggestion[] {
  const all = words(text);
  const current = all.findIndex((w) => w.start < caret && caret <= w.end);
  if (current < 0) return [];
  const { start, end } = all[current];
  const typed = foldName(text.slice(start, caret));

  const phrase: NameSuggestion[] = [];
  const prefix: NameSuggestion[] = [];
  const inside: NameSuggestion[] = [];
  for (const project of names) {
    const folded = foldName(project.name);
    const ends = partEnds(project.name);
    // Longest run of previous words first. Every word break typed must be a part break of the name,
    // so "de t" does not turn into "det-…".
    let from = -1;
    for (let first = 0; first < current && from < 0; first++) {
      let joined = "";
      let aligned = true;
      for (let i = first; i < current; i++) {
        joined += foldName(text.slice(all[i].start, all[i].end));
        aligned &&= ends.has(joined.length);
      }
      // Only spaces between the words: punctuation ends a name.
      const gaps = all.slice(first, current).every((w, i) => /^\s+$/.test(text.slice(w.end, all[first + i + 1].start)));
      if (aligned && gaps && typed && folded.startsWith(joined + typed)) from = all[first].start;
    }
    if (from >= 0) phrase.push({ ...project, start: from, end });
    else if (typed.length < MIN_TYPED) continue;
    else if (folded.startsWith(typed)) prefix.push({ ...project, start, end });
    else if (folded.includes(typed)) inside.push({ ...project, start, end });
  }
  return [...phrase, ...prefix, ...inside].slice(0, MAX_SUGGESTIONS);
}

/** Replaces the typed words with the chosen name and leaves the caret right after it. */
export function applySuggestion(text: string, suggestion: NameSuggestion): { text: string; caret: number } {
  const { name, start, end } = suggestion;
  return { text: text.slice(0, start) + name + text.slice(end), caret: start + name.length };
}
