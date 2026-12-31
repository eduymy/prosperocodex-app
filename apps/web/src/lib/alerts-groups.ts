import { HOME_LIMIT, presentTypes, type Alert, type AlertType, type AlertTypeRow } from "./alerts";

/**
 * Grouping of the active alerts for `/alertas` and the home page (SPEC026). Nothing is stored: it is all
 * derived from the output of `buildAlerts`, and `now` is always a parameter.
 */

/** Featured cards, and the most units the page shows as cards only, without the list by days. */
export const FEATURED_LIMIT = 8;
/** Videos of one channel among the featured cards or on the home page (D11). */
export const CHANNEL_LIMIT = 2;
/** Days with rows that are not folded (D6). */
export const VISIBLE_DAYS = 4;

type UnitBase = {
  /** Stable key, unique in a list. */
  id: string;
  /** Newest first; `items[0]` is the one in view. A single unit has exactly one. */
  items: Alert[];
  /** Date of the newest item. */
  publishedAt: string;
  /** Best score of the items. */
  alertScore: number;
  /** Items published today (Europe/Madrid). */
  todayCount: number;
};

export type SingleUnit = UnitBase & { kind: "single" };
/** Releases of one GitHub repo, of any type. `riskCount` must stay visible with the group closed (D4). */
export type ReleasesUnit = UnitBase & { kind: "releases"; source: string; riskCount: number };
/** New apps of one catalog. Never featured (D2). */
export type AppsUnit = UnitBase & { kind: "apps"; source: string };
export type AlertUnit = SingleUnit | ReleasesUnit | AppsUnit;
export type CardUnit = SingleUnit | ReleasesUnit;

export type AlertDay = {
  /** YYYY-MM-DD in Europe/Madrid. */
  key: string;
  /** "Hoy", "Ayer" or "Domingo 27". */
  label: string;
  /** "domingo 27 de diciembre de 2026". */
  fullDate: string;
  isToday: boolean;
  /** Rows, newest first and app groups last: open, they are too long to have anything below. Never empty. */
  units: AlertUnit[];
};

export type TodaySummary = {
  total: number;
  videos: number;
  releases: number;
  apps: number;
  others: number;
  /** "Hoy hay 5 novedades" */
  headline: string;
  /** "2 vídeos, 2 releases y 1 app" */
  breakdown: string;
};

export type TypeCount = { type: AlertType; label: string; icon: string; tone: string; count: number };

/** Everything `/alertas` renders. */
export type AlertsView = {
  /** All active alerts, whatever the filter. */
  total: number;
  /** Alerts of the current filter: the ones by day or, in "cards" mode, the cards and app groups. */
  shown: number;
  typeCounts: TypeCount[];
  /** Whether an alert of the current filter shows an automatic sentence, which the page has to say (SPEC035 / D6). */
  aiSummaries: boolean;
  /** Over all active alerts, not only the filtered ones. Null without news today. */
  today: TodaySummary | null;
  /** Whether today has its own section in the page without filter, for the link of the summary (D7). */
  todayListed: boolean;
  /** "cards": no list by days. "days": featured cards (none for `new_app`) and rows by day. */
  mode: "cards" | "days";
  /** Best score first. In "days" mode these are the "Destacadas", which are also in their day (D3). */
  cards: CardUnit[];
  /** App groups shown as a block under the cards; only in "cards" mode. */
  appGroups: AppsUnit[];
  /** The newest days with rows. */
  days: AlertDay[];
  /** The rest, folded. */
  olderDays: AlertDay[];
  /** Alerts (not rows) inside `olderDays`. */
  olderCount: number;
};

const madridDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
// The key is already a Madrid calendar day: its names are formatted in UTC so they cannot shift.
const weekdayName = new Intl.DateTimeFormat("es-ES", { weekday: "long", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" });

export const dayKey = (date: Date | string) => madridDate.format(new Date(date));

/** Day of an alert; a date ahead of `now` (clock skew) counts as today, as in `formatAge`. */
export function alertDay(date: string, todayKey: string): string {
  const key = dayKey(date);
  return key > todayKey ? todayKey : key;
}

export const isToday = (date: string, now: Date) => alertDay(date, dayKey(now)) === dayKey(now);

const newestFirst = (a: { publishedAt: string; alertScore: number }, b: { publishedAt: string; alertScore: number }) =>
  Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || b.alertScore - a.alertScore;

const bestFirst = (a: { publishedAt: string; alertScore: number }, b: { publishedAt: string; alertScore: number }) =>
  b.alertScore - a.alertScore || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

const alertCount = (units: AlertUnit[]) => units.reduce((n, u) => n + u.items.length, 0);

/** `key` of an animated list: `Stagger` only watches the items it mounts with, so a later one would stay hidden. */
export const listKey = (units: AlertUnit[]) => units.map((u) => u.id).join("|");

const isCard = (unit: AlertUnit): unit is CardUnit => unit.kind !== "apps";

/** Which group an alert can join; null for the ones that are never grouped (videos and the rest). */
function groupKind(a: Alert): "releases" | "apps" | null {
  if (a.origin === "github") return "releases";
  if (a.origin === "catalog" && a.type === "new_app") return "apps";
  return null;
}

/** Alerts → units (D1): a group from two alerts of the same repo or catalog; in no particular order. */
export function groupAlerts(alerts: Alert[], now: Date): AlertUnit[] {
  const buckets = new Map<string, Alert[]>();
  alerts.forEach((a, i) => {
    const kind = groupKind(a);
    const key = kind === null ? `single:${i}` : `${kind}:${a.source.toLowerCase()}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(a);
    else buckets.set(key, [a]);
  });

  return [...buckets].map(([key, bucket]): AlertUnit => {
    const items = [...bucket].sort(newestFirst);
    const [latest] = items;
    const base = {
      id: key,
      items,
      publishedAt: latest.publishedAt,
      alertScore: Math.max(...items.map((a) => a.alertScore)),
      todayCount: items.filter((a) => isToday(a.publishedAt, now)).length,
    };
    const kind = groupKind(latest);
    if (kind === null || items.length < 2) return { ...base, id: `single:${latest.url}:${latest.title}`, kind: "single" };
    if (kind === "apps") return { ...base, kind, source: latest.source };
    return { ...base, kind, source: latest.source, riskCount: items.filter((a) => a.type === "warning").length };
  });
}

/** Names of a day ("2026-12-27") as seen from today. */
export function describeDay(key: string, todayKey: string) {
  const yesterday = new Date(`${todayKey}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const date = new Date(`${key}T00:00:00Z`);
  const weekday = weekdayName.format(date);
  const number = date.getUTCDate();
  const isToday = key === todayKey;
  const isYesterday = key === yesterday.toISOString().slice(0, 10);
  let label = `${weekday[0].toUpperCase()}${weekday.slice(1)} ${number}`;
  if (isToday) label = "Hoy";
  else if (isYesterday) label = "Ayer";
  return {
    label,
    fullDate: `${weekday} ${number} de ${monthName.format(date)} de ${date.getUTCFullYear()}`,
    isToday,
    isYesterday,
  };
}

/** Rows by day, newest day first (D3). */
function byDay(units: AlertUnit[], now: Date): AlertDay[] {
  const todayKey = dayKey(now);
  const days = new Map<string, AlertUnit[]>();
  for (const unit of [...units].sort((a, b) => Number(!isCard(a)) - Number(!isCard(b)) || newestFirst(a, b))) {
    const key = alertDay(unit.publishedAt, todayKey);
    const rows = days.get(key);
    if (rows) rows.push(unit);
    else days.set(key, [unit]);
  }

  return [...days]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([key, rows]) => {
      const { label, fullDate, isToday } = describeDay(key, todayKey);
      return { key, label, fullDate, isToday, units: rows };
    });
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const list = new Intl.ListFormat("es-ES", { type: "conjunction" });

/** The line of today's news (D7); null when there are none. */
export function todaySummary(alerts: Alert[], now: Date): TodaySummary | null {
  const counts = { videos: 0, releases: 0, apps: 0, others: 0 };
  for (const a of alerts) {
    if (!isToday(a.publishedAt, now)) continue;
    if (a.origin === "youtube") counts.videos++;
    else if (a.type === "new_app") counts.apps++;
    else if (a.origin === "github") counts.releases++;
    else counts.others++;
  }
  const { videos, releases, apps, others } = counts;
  const total = videos + releases + apps + others;
  if (total === 0) return null;
  const parts = [
    videos && plural(videos, "vídeo", "vídeos"),
    releases && plural(releases, "release", "releases"),
    apps && plural(apps, "app", "apps"),
    others && plural(others, "otra", "otras"),
  ].filter((p): p is string => Boolean(p));
  return {
    total,
    ...counts,
    headline: `Hoy hay ${plural(total, "novedad", "novedades")}`,
    breakdown: list.format(parts),
  };
}

/** Alerts (not groups) per type, in the order of `types`, for the filter (RF3). */
export function typeCounts(alerts: Alert[], types: readonly AlertTypeRow[]): TypeCount[] {
  return presentTypes(alerts, types).map(({ type, label, icon, tone }) => ({
    type,
    label,
    icon,
    tone,
    count: alerts.filter((a) => a.type === type).length,
  }));
}

/** Splits ranked units (D11): the ones within the limit of videos per channel, and the rest. Both keep the order. */
function limitChannels<T extends AlertUnit>(ranked: T[]): { within: T[]; over: T[] } {
  const seen = new Map<string, number>();
  const within: T[] = [];
  const over: T[] = [];
  for (const unit of ranked) {
    const [{ origin, source }] = unit.items;
    const channel = source.toLowerCase();
    const count = seen.get(channel) ?? 0;
    if (origin === "youtube" && count >= CHANNEL_LIMIT) {
      over.push(unit);
      continue;
    }
    if (origin === "youtube") seen.set(channel, count + 1);
    within.push(unit);
  }
  return { within, over };
}

/** The whole page for a filter: `alerts` are all the active ones (`buildAlerts` without type). */
export function buildAlertsView(
  alerts: Alert[],
  type: AlertType | null,
  now: Date,
  types: readonly AlertTypeRow[],
): AlertsView {
  const filtered = type === null ? alerts : alerts.filter((a) => a.type === type);
  // "App homebrew nueva" shows every app as a row: no groups and no featured cards (RF3).
  const flat = type === "new_app";
  const units: AlertUnit[] = flat
    ? filtered.flatMap((a) => groupAlerts([a], now))
    : groupAlerts(filtered, now);
  const ranked = units.filter(isCard).sort(bestFirst);
  const cardsOnly = !flat && units.length <= FEATURED_LIMIT;
  let cards: CardUnit[] = [];
  // Without a list by days there is nowhere else to show the rest of a channel.
  if (cardsOnly) cards = ranked;
  else if (!flat) cards = limitChannels(ranked).within.slice(0, FEATURED_LIMIT);
  const days = cardsOnly ? [] : byDay(units, now);
  const olderDays = days.slice(VISIBLE_DAYS);
  const today = todaySummary(alerts, now);

  return {
    total: alerts.length,
    shown: filtered.length,
    typeCounts: typeCounts(alerts, types),
    aiSummaries: filtered.some((a) => a.summaryOrigin === "ai"),
    today,
    todayListed: today !== null && groupAlerts(alerts, now).length > FEATURED_LIMIT,
    mode: cardsOnly ? "cards" : "days",
    cards,
    appGroups: cardsOnly ? units.filter((u): u is AppsUnit => u.kind === "apps").sort(bestFirst) : [],
    days: days.slice(0, VISIBLE_DAYS),
    olderDays,
    olderCount: olderDays.reduce((n, d) => n + alertCount(d.units), 0),
  };
}

/** The first units of the home page (RF4, D8): best score first; more of a channel (D11) and then app groups only fill the gap. */
export function homeUnits(alerts: Alert[], now: Date): AlertUnit[] {
  const ranked = groupAlerts(alerts, now).sort(bestFirst);
  const { within, over } = limitChannels(ranked.filter(isCard));
  return [...within, ...over, ...ranked.filter((u) => !isCard(u))].slice(0, HOME_LIMIT);
}
