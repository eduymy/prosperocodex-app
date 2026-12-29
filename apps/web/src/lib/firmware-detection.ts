/**
 * SPEC009 / RF1, D1 — Firmware written inside a search question. Pure: it only decides what to do
 * with it; whoever calls decides whether an explicit `fw` wins (D2). Versions are canonical ("9.00").
 */

import { format, parse } from "./firmware";
import { CONSOLE_CODE_SOURCE } from "./firmware-input";

export type FirmwareDetection =
  | { action: "apply"; firmware: string }
  /** In order of appearance, without repeats; each one is a one click suggestion. */
  | { action: "suggest"; firmwares: string[] }
  | { action: "none" };

/** Lowest version applied without a keyword (D1): below it, numbers are usually tool versions. */
const MIN_BARE_FIRMWARE = 3;

const PS4 = /(?<![\p{L}\p{N}])(?:ps|playstation)[\s-]?4(?!\p{N})/iu;

/**
 * A number with optional decimals that is not a piece of something longer: "1.2.3", "9.000",
 * "13.6a" and "9.xx" do not match, nor "9,00" as "9" (`decimalCommas` reads it before). What precedes
 * it is checked apart.
 */
const NUMBER = /(?<!\p{N}|\p{N}\.)(\d{1,2}\.\d{1,2}(?!\p{L}|\p{N}|\.\p{N})|\d{1,2}(?!\p{L}|\p{N}|[.,][\p{L}\p{N}]))/gu;

const KEYWORD = /(?<![\p{L}\p{N}])(fw|firmware)(?:\s+versi[oó]n)?[\s:=.(-]*(?:v\.?\s?)?$/iu;
/** "versión 1.05", with the word before it, and "versión de ps5 1.05", with the word after it. */
const VERSION_WORD =
  /(?:([\p{L}\p{N}][\p{L}\p{N}_.-]*)\s+)?(?<![\p{L}\p{N}])versi[oó]n(?:\s+(?:de|del|of|for|para)(?:\s+(?:la|el|the))?\s+([\p{L}\p{N}][\p{L}\p{N}_.-]*))?[\s:=.(-]*(?:v\.?\s?)?$/iu;
/** "versión 1.05 de kstuff": the word after the number. */
const VERSION_OF = /^\s*(?:de|del|of)\s+(?:(?:la|el|the)\s+)?([\p{L}\p{N}][\p{L}\p{N}_.-]*)/iu;
/** Words that may go with "versión" and still mean the console. Any other one is read as a program name. */
const NOT_A_PROGRAM = new Set(
  (
    "a al algo con cual de del desde el en es esta esa este ese funciona hasta hay la las lo los mi mis mismo necesito " +
    "nueva otra para por que se sirve sobre su sin tengo ti tu tus un una uso va vale y o " +
    "an and any at do does for from have i in is it my new of on or running the this that to use using with work works your " +
    "actual actualizar actualizado actualizo anterior antigua antiguo bajar cada compatible compatibles cualquier " +
    "estoy hackear juego juegos menor mayor minima maxima misma ninguna nuevo otro siguiente solo subir tener tiene toda todas ultima ultimo vieja " +
    "best current downgrade each every game games hack last latest lower newest next old older previous same supported supports update updated upgrade " +
    "ps5 playstation console consola sistema system software oficial official os " +
    "jailbreak jailbreakear liberar homebrew hen exploit payload payloads kernel webkit instalar install fat slim pro digital"
  ).split(" "),
);
const V_PREFIX = /(?<![\p{L}\p{N}])v\.?\s?$/iu;
/** Glued to a word ("kstuff1.05") or to a dot (".5"): not a version on its own. */
const GLUED = /[\p{L}.]$/u;

const plain = (word: string) => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const isProgram = (word: string | undefined) => word !== undefined && !NOT_A_PROGRAM.has(plain(word));

/**
 * "9,00" → "9.00" (the Spanish numeric keypad writes a comma), same length. Only the full two decimal
 * form, and never a piece of a list of whole numbers ("9,10 y 11", "8, 9,10", "4,50,51").
 */
const DECIMAL_COMMA =
  /(?<!(?![vV])\p{L}|\p{N}|\p{N}[.,]|(?<![\p{N}.,])\d{1,2}\s*(?:,|\sy|\so|\sand|\sor)\s+)(\d{1,2}),(\d{2})(?![\p{L}\p{N}]|[.,]\p{N}|\s*(?:,|y\s|o\s|and\s|or\s)\s*\d{1,2}(?![\p{N}]|[.,]\p{N}))/gu;
const decimalCommas = (text: string) => text.replace(DECIMAL_COMMA, "$1.$2");

/** "versión 1.05" around the number at [start, end): whether it is there, and whose version it is. */
function versionWord(text: string, start: number, end: number): { found: boolean; program: boolean } {
  const version = VERSION_WORD.exec(text.slice(0, start));
  if (version === null) return { found: false, program: false };
  const owners = [version[2] ?? version[1], VERSION_OF.exec(text.slice(end))?.[1]];
  // "kstuff versión 4.10" is a kstuff version, the same as "kstuff v4.10".
  return { found: true, program: owners.some(isProgram) };
}

/** SPEC027 / D6: the console code, firmware for sure. */
const CONSOLE_CODE = new RegExp(
  String.raw`(?<![\p{L}\p{N}]|\p{N}\.)${CONSOLE_CODE_SOURCE}(?!\p{L}|\p{N}|\.\p{N})`,
  "gu",
);
/** "14.20.00" without the dash: it may as well be the version of a program. */
const LONG_NUMBER = /(?<!\p{N}|\p{N}\.|(?![vV])\p{L})(\d{1,2}\.\d{2})\.\d{2}(?!\p{L}|\p{N}|\.\p{N})/gu;
/** "mi firmware es 14.20.00", and "14.20.00 de firmware": what makes a long number a firmware. */
const FIRMWARE_BEFORE =
  /(?<![\p{L}\p{N}])(?:fw|firmware)(?:\s+(?:de|del|en|mi|la|el|es|is|my|of|actual|versi[oó]n|version|ps5|consola|console))*[\s:=.(-]*(?:v\.?\s?)?$/iu;
const FIRMWARE_AFTER = /^\s*de\s+(?:fw|firmware)(?![\p{L}\p{N}]|[\s:=.(-]*v?\.?\s?\d)/iu;

type CodeMention = { start: number; end: number; firmware: string };

/** Console codes written in a question, in order of appearance. */
function codeMentions(text: string): CodeMention[] {
  const mentions: CodeMention[] = [];
  const add = (match: RegExpExecArray) =>
    mentions.push({ start: match.index, end: match.index + match[0].length, firmware: format(parse(match[1])) });
  for (const match of text.matchAll(CONSOLE_CODE)) add(match);
  for (const match of text.matchAll(LONG_NUMBER)) {
    const end = match.index + match[0].length;
    if (mentions.some((m) => match.index < m.end && end > m.start)) continue;
    const before = text.slice(0, match.index);
    const after = text.slice(end);
    if (FIRMWARE_AFTER.test(after)) {
      add(match);
      continue;
    }
    // "la versión 1.05.00 de kstuff" is kstuff's, however the question starts; only "fw 1.05.00" is not.
    const version = versionWord(text, match.index, end);
    const program = version.program || isProgram(VERSION_OF.exec(after)?.[1]);
    if (KEYWORD.test(before) || (!program && (FIRMWARE_BEFORE.test(before) || version.found))) add(match);
  }
  return mentions.sort((a, b) => a.start - b.start);
}

const replaceMentions = (text: string, mentions: CodeMention[], by: (m: CodeMention) => string) =>
  mentions.reduceRight((out, m) => out.slice(0, m.start) + by(m) + out.slice(m.end), text);

/**
 * The question as it is searched: each console code becomes its firmware ("kstuff 26.07-14.20.00" →
 * "kstuff 14.20"), so it works like "kstuff 14.20", and so does "kstuff 14,20". The visitor still sees
 * what was written.
 */
export function searchText(query: string): string {
  const original = query.normalize("NFC");
  if (PS4.test(original)) return query;
  const text = decimalCommas(original);
  const codes = codeMentions(text);
  return codes.length === 0 && text === original ? query : replaceMentions(text, codes, (m) => m.firmware);
}

type Mention = { at: number; code: boolean; keyword: boolean; bare: boolean };

/**
 * `latest` is the last published firmware (`firmware_info`), or null when it is unknown: then only a
 * version after "fw", "firmware" or "versión" is applied, the rest are suggested.
 */
export function detectFirmware(query: string, latest: number | null): FirmwareDetection {
  const text = decimalCommas(query.normalize("NFC"));
  if (PS4.test(text)) return { action: "none" };

  const codes = codeMentions(text);
  // The codes are read; blanked so that their numbers (26.07 is not a firmware) are not read again.
  const rest = replaceMentions(text, codes, (m) => "|".repeat(m.end - m.start));
  const found = new Map<string, Mention>();
  for (const code of codes) {
    found.set(code.firmware, { at: code.start, code: true, keyword: true, bare: false });
  }
  for (const match of rest.matchAll(NUMBER)) {
    const before = rest.slice(0, match.index);
    const firmware = KEYWORD.test(before);
    const version = firmware ? { found: false, program: false } : versionWord(rest, match.index, match.index + match[1].length);
    const program = version.program;
    const keyword = firmware || (version.found && !program);
    const v = V_PREFIX.test(before) || program;
    if (!keyword && !v && GLUED.test(before)) continue;

    const decimals = match[1].split(".")[1]?.length ?? 0;
    // A whole number only reads as a firmware right after "fw" or "firmware", and is never applied.
    if (decimals === 0 && !firmware) continue;

    const value = parse(match[1]);
    const canonical = format(value);
    const mention = found.get(canonical) ?? { at: match.index, code: false, keyword: false, bare: false };
    mention.at = Math.min(mention.at, match.index);
    mention.keyword ||= keyword && decimals > 0;
    // Without a keyword only the full form applies: "usb 3.0" or "bluetooth 5.1" are not firmwares.
    mention.bare ||= decimals === 2 && !v && latest !== null && value >= MIN_BARE_FIRMWARE && value <= latest;
    found.set(canonical, mention);
  }

  const versions = [...found.keys()].sort((a, b) => found.get(a)!.at - found.get(b)!.at);
  if (versions.length === 0) return { action: "none" };
  // A single console code wins over bare numbers, not over another firmware asked for by name.
  const coded = versions.filter((v) => found.get(v)!.code);
  if (coded.length === 1 && versions.every((v) => v === coded[0] || !found.get(v)!.keyword)) {
    return { action: "apply", firmware: coded[0] };
  }
  const only = found.get(versions[0])!;
  if (versions.length === 1 && (only.keyword || only.bare)) return { action: "apply", firmware: versions[0] };
  return { action: "suggest", firmwares: versions };
}
