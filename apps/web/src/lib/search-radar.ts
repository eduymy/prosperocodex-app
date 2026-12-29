/**
 * SPEC009 / RF3, D3 — What the block above the `/buscar` results says about one firmware, taken only
 * from the verified matrix of the radar. Pure.
 */

import type { RadarData } from "./get-radar";
import { buildRadar, normalizeVersion, statusMessage, type RadarEntry, type State } from "./radar";

export const MAX_RADAR_ANSWER_ITEMS = 4;

export type RadarAnswerData = {
  fw: string;
  /** What the radar warns about this version, or that it has nothing verified for it. */
  message: string | null;
  items: RadarEntry[];
  /** Verified rows of the version, patched included: what `/firmware/[version]` lists. */
  total: number;
  staleAfterDays: number;
};

const STATE_RANK: Record<State, number> = { works: 0, partial: 1, patched: 2 };

/** Words of the scene and of a plain question: alone, they never name a project. */
const COMMON_WORDS = new Set(
  (
    "ps4 ps5 playstation console consola firmware system sistema version homebrew jailbreak hen exploit exploits " +
    "payload payloads kernel webkit loader manager store app apps tool tools kit sdk server servidor host web ftp usb " +
    "elf bin jar disc menu game games juego juegos save saves partidas backup dump dumper cheat cheats trainer mod " +
    "mods linux auto new free plus pro lite self install instalar run play how what with for the and not can does " +
    "work works que como para con por del los las una uso usar puedo funciona"
  ).split(" "),
);

const words = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.split(/[^\p{L}\p{N}]+/u).filter(Boolean))
    .filter((parts) => parts.length > 0);

/** What the question may be naming: single words and joined ones ("kstuff-ng", "eta hen"). */
function queryTerms(query: string) {
  const chunks = words(query);
  const singles = new Set(chunks.flat());
  const joined = new Set<string>();
  const flat = chunks.flat();
  for (let size = 2; size <= 3; size++) {
    for (let i = 0; i + size <= flat.length; i++) joined.add(flat.slice(i, i + size).join(""));
  }
  return { singles, joined };
}

function isNamed(entry: RadarEntry, { singles, joined }: ReturnType<typeof queryTerms>): boolean {
  const names = [entry.name, entry.repo_full_name?.split("/")[1] ?? ""];
  return names.some((name) => {
    const parts = words(name).flat();
    const full = parts.join("");
    if (full === "") return false;
    if (joined.has(full)) return true;
    // A word of the name is enough ("kstuff" finds "kstuff-ng"), unless it says nothing by itself.
    return [full, ...parts].some(
      (part) => part.length >= 3 && !/^\p{N}+$/u.test(part) && !COMMON_WORDS.has(part) && singles.has(part),
    );
  });
}

/**
 * Named projects first; then what works before what is partial. Inside each of those, one project per
 * category in turn, so the few rows do not all come from the same one. Patched rows only show up when
 * the question names them: the block answers what works.
 */
function pick(entries: RadarEntry[], query: string): RadarEntry[] {
  const terms = queryTerms(query);
  const turns = new Map<string, number>();
  return entries
    .map((entry) => ({ entry, unnamed: isNamed(entry, terms) ? 0 : 1, rank: STATE_RANK[entry.state] }))
    .filter(({ entry, unnamed }) => unnamed === 0 || entry.state !== "patched")
    .sort(
      (a, b) =>
        a.unnamed - b.unnamed ||
        a.rank - b.rank ||
        Number(a.entry.stale) - Number(b.entry.stale) ||
        a.entry.name.localeCompare(b.entry.name),
    )
    .map((row) => {
      const key = `${row.unnamed}:${row.rank}:${row.entry.kind}`;
      const turn = turns.get(key) ?? 0;
      turns.set(key, turn + 1);
      return { ...row, turn };
    })
    .sort(
      (a, b) =>
        a.unnamed - b.unnamed ||
        a.rank - b.rank ||
        a.turn - b.turn ||
        a.entry.kind_order - b.entry.kind_order ||
        a.entry.kind.localeCompare(b.entry.kind),
    )
    .slice(0, MAX_RADAR_ANSWER_ITEMS)
    .map(({ entry }) => entry);
}

/** Null when there is nothing to paint: the radar failed or the version is not a firmware. */
export function buildRadarAnswer(firmware: string, query: string, data: RadarData): RadarAnswerData | null {
  const fw = normalizeVersion(firmware);
  if (fw === null || !data.ok || data.info === null) return null;
  const radar = buildRadar(fw, data.info, data.entries, data.signals);
  const total = data.entries.length;
  return {
    fw,
    message:
      total === 0 && radar.status !== "beyond_latest"
        ? `El radar no tiene proyectos verificados para ${fw}.`
        : statusMessage(radar),
    items: radar.status === "beyond_latest" ? [] : pick(data.entries, query),
    total: radar.status === "beyond_latest" ? 0 : total,
    staleAfterDays: radar.staleAfterDays,
  };
}
