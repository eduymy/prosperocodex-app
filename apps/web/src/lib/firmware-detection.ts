/**
 * SPEC009 / RF1, D1 — Firmware written inside a search question. Pure: it only decides what to do
 * with it; whoever calls decides whether an explicit `fw` wins (D2). Versions are canonical ("9.00").
 */

import { format, parse } from "./firmware";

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
 * "13.6a", "9,00" (as "9") and "9.xx" do not match. What precedes it is checked apart.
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

type Mention = { keyword: boolean; bare: boolean };

/**
 * `latest` is the last published firmware (`firmware_info`), or null when it is unknown: then only a
 * version after "fw", "firmware" or "versión" is applied, the rest are suggested.
 */
export function detectFirmware(query: string, latest: number | null): FirmwareDetection {
  const text = query.normalize("NFC");
  if (PS4.test(text)) return { action: "none" };

  const found = new Map<string, Mention>();
  for (const match of text.matchAll(NUMBER)) {
    const before = text.slice(0, match.index);
    const firmware = KEYWORD.test(before);
    const version = firmware ? null : VERSION_WORD.exec(before);
    const owners = version
      ? [version[2] ?? version[1], VERSION_OF.exec(text.slice(match.index + match[1].length))?.[1]]
      : [];
    // "kstuff versión 4.10" is a kstuff version, the same as "kstuff v4.10".
    const program = owners.some((word) => word !== undefined && !NOT_A_PROGRAM.has(plain(word)));
    const keyword = firmware || (version !== null && !program);
    const v = V_PREFIX.test(before) || program;
    if (!keyword && !v && GLUED.test(before)) continue;

    const decimals = match[1].split(".")[1]?.length ?? 0;
    // A whole number only reads as a firmware right after "fw" or "firmware", and is never applied.
    if (decimals === 0 && !firmware) continue;

    const value = parse(match[1]);
    const canonical = format(value);
    const mention = found.get(canonical) ?? { keyword: false, bare: false };
    mention.keyword ||= keyword && decimals > 0;
    // Without a keyword only the full form applies: "usb 3.0" or "bluetooth 5.1" are not firmwares.
    mention.bare ||= decimals === 2 && !v && latest !== null && value >= MIN_BARE_FIRMWARE && value <= latest;
    found.set(canonical, mention);
  }

  const versions = [...found.keys()];
  if (versions.length === 0) return { action: "none" };
  const only = found.get(versions[0])!;
  if (versions.length === 1 && (only.keyword || only.bare)) return { action: "apply", firmware: versions[0] };
  return { action: "suggest", firmwares: versions };
}
