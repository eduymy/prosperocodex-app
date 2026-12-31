import { describe, expect, it } from "vitest";
import { buildAlerts, type Alert, type AlertOrigin, type AlertRow, type AlertType, type AlertTypeRow } from "./alerts";
import fixture from "./alerts-groups.fixture.json";
import {
  buildAlertsView as buildView,
  groupAlerts,
  homeUnits,
  todaySummary,
  typeCounts,
  type AlertsView,
  type AlertUnit,
} from "./alerts-groups";

const NOW = new Date("2026-12-29T14:45:00Z"); // 15:45 in Madrid

const TYPES: AlertTypeRow[] = ["warning", "firmware", "patch", "exploit", "new_app", "release", "video"].map(
  (type, i) => ({ type, label: type, priority: i + 1, weight: 1, icon: "tag", tone: "neutral", enabled: true }),
);
const buildAlertsView = (alerts: Alert[], type: AlertType | null, now: Date) => buildView(alerts, type, now, TYPES);

let seq = 0;
function alert(over: Partial<Alert> = {}): Alert {
  seq++;
  return {
    type: "video",
    label: "Vídeo",
    origin: "youtube",
    title: `t${seq}`,
    source: "Canal",
    url: `https://example.test/${seq}`,
    publishedAt: "2026-12-29T10:00:00Z",
    expiresAt: "2027-01-10T00:00:00Z",
    alertScore: 1,
    firmwareMin: null,
    firmwareMax: null,
    imageUrl: null,
    icon: null,
    tone: null,
    summary: null,
    summaryOrigin: null,
    description: null,
    ...over,
  };
}
const release = (source: string, over: Partial<Alert> = {}) =>
  alert({ origin: "github", type: "release", source, ...over });
const app = (source: string, over: Partial<Alert> = {}) =>
  alert({ origin: "catalog", type: "new_app", source, ...over });
/** Each from its own channel, so the limit per channel (D11) stays out of the way. */
const videos = (n: number, over: Partial<Alert> = {}) =>
  Array.from({ length: n }, (_, i) => alert({ source: `Canal ${i}`, ...over }));

const rowsOf = (view: AlertsView) => [...view.days, ...view.olderDays].flatMap((d) => d.units);
/** Every alert once: with a list by days, the featured cards are also there (D3). */
const alertsOf = (view: AlertsView) =>
  (view.mode === "days" ? rowsOf(view) : [...view.cards, ...view.appGroups]).flatMap((u) => u.items);
const sizes = (units: AlertUnit[]) => units.map((u) => [u.kind, u.items.length]);

/*
 * The 64 alerts of production on 29-12-2026, from the data of the design mockup. It has neither type, origin
 * nor score, so they are deduced: type from the label; origin from the URL and source (YouTube watch URL →
 * youtube, "ProsperoStore" → catalog, the rest are GitHub releases); score from the position, because the
 * list comes sorted by score, best first.
 */
const TYPE_BY_LABEL: Record<string, AlertType> = {
  "App homebrew nueva": "new_app",
  "Exploit o HEN": "exploit",
  "Nueva versión": "release",
  "Aviso de riesgo": "warning",
};
const real = buildAlerts(
  fixture.map((x, i): AlertRow => {
    let origin: AlertOrigin = "github";
    if (x.url.startsWith("https://www.youtube.com/")) origin = "youtube";
    else if (x.source === "ProsperoStore") origin = "catalog";
    return {
      type: TYPE_BY_LABEL[x.label],
      label: x.label,
      origin,
      title: x.title,
      source_name: x.source,
      source_url: x.url,
      published_at: x.at,
      expires_at: "2027-01-05T00:00:00Z",
      alert_score: fixture.length - i,
      firmware_min: null,
      firmware_max: null,
    };
  }),
);

describe("groupAlerts", () => {
  it("groups releases by repo (any type, ignoring case) with best score, newest date and risk count", () => {
    const [unit, ...rest] = groupAlerts(
      [
        release("Owner/Repo", { alertScore: 3, publishedAt: "2026-12-27T10:00:00Z", type: "warning" }),
        release("owner/repo", { alertScore: 1, publishedAt: "2026-12-29T10:00:00Z", type: "exploit" }),
        release("OWNER/REPO", { alertScore: 2, publishedAt: "2026-12-28T10:00:00Z", type: "warning" }),
      ],
      NOW,
    );
    expect(rest).toEqual([]);
    expect(unit).toMatchObject({
      kind: "releases",
      source: "owner/repo",
      alertScore: 3,
      publishedAt: "2026-12-29T10:00:00Z",
      riskCount: 2,
      todayCount: 1,
    });
    expect(unit.items.map((a) => a.alertScore)).toEqual([1, 2, 3]);
  });

  it("groups apps by catalog, two catalogs apart", () => {
    const units = groupAlerts([app("A"), app("B"), app("A"), app("B"), app("B")], NOW);
    expect(units.map((u) => [u.kind, "source" in u && u.source, u.items.length])).toEqual([
      ["apps", "A", 2],
      ["apps", "B", 3],
    ]);
  });

  it("does not group a single item, videos, radar alerts nor catalog alerts that are not new apps", () => {
    const units = groupAlerts(
      [
        release("o/one"),
        app("A"),
        ...videos(2),
        alert({ origin: "radar", type: "firmware" }),
        alert({ origin: "radar", type: "firmware" }),
        alert({ origin: "catalog", type: "warning", source: "A" }),
      ],
      NOW,
    );
    expect(units.map((u) => u.kind)).toEqual(Array(7).fill("single"));
    expect(new Set(units.map((u) => u.id)).size).toBe(7);
  });
});

describe("buildAlertsView", () => {
  it("shows only cards with 8 units or fewer, with the app groups apart", () => {
    const alerts = [...videos(7), app("A", { alertScore: 99 }), app("A")];
    const view = buildAlertsView(alerts, null, NOW);
    expect(view.mode).toBe("cards");
    expect(view.cards).toHaveLength(7);
    expect(sizes(view.appGroups)).toEqual([["apps", 2]]);
    expect([view.days, view.olderDays, view.olderCount]).toEqual([[], [], 0]);
  });

  it("with 9 units features 8 and never an app group", () => {
    const alerts = [...videos(8), app("A", { alertScore: 99 }), app("A", { alertScore: 99 })];
    const view = buildAlertsView(alerts, null, NOW);
    expect(view.mode).toBe("days");
    expect(view.cards).toHaveLength(8);
    expect(view.appGroups).toEqual([]);
    // The featured ones are in their day too.
    expect(sizes(view.days[0].units)).toEqual([...Array(8).fill(["single", 1]), ["apps", 2]]);
    expect(rowsOf(view)).toEqual(expect.arrayContaining(view.cards));
  });

  it("breaks score ties of the featured with the newest", () => {
    const old = alert({ publishedAt: "2026-12-28T10:00:00Z" });
    const view = buildAlertsView([old, ...videos(8)], null, NOW);
    expect(view.cards.flatMap((u) => u.items)).not.toContain(old);
    expect(view.days.map((d) => d.label)).toEqual(["Hoy", "Ayer"]);
  });

  it("shows every app as a row, without groups or featured, under the new_app filter", () => {
    const view = buildAlertsView([app("A"), app("A"), app("A"), alert()], "new_app", NOW);
    expect(view).toMatchObject({ mode: "days", shown: 3, total: 4, cards: [], appGroups: [] });
    expect(sizes(rowsOf(view))).toEqual(Array(3).fill(["single", 1]));
  });

  it("keeps the same presentation for the other filters and counts over all alerts", () => {
    const alerts = [release("o/r"), release("o/r"), ...videos(9)];
    const view = buildAlertsView(alerts, "release", NOW);
    expect(view).toMatchObject({ mode: "cards", shown: 2, total: 11 });
    expect(sizes(view.cards)).toEqual([["releases", 2]]);
    expect(view.typeCounts).toEqual(typeCounts(alerts, TYPES));
    expect(view.today?.total).toBe(11);
  });

  it("is empty without alerts", () => {
    expect(buildAlertsView([], null, NOW)).toMatchObject({ shown: 0, cards: [], days: [], today: null });
  });
});

describe("link of today's summary (D7)", () => {
  it("needs a section of today in the page without filter, whatever the filter", () => {
    const old = "2026-12-27T10:00:00Z";
    const many = [...videos(9), release("o/r", { publishedAt: old })];
    expect(buildAlertsView(many, null, NOW).todayListed).toBe(true);
    expect(buildAlertsView(many, "release", NOW).todayListed).toBe(true);
    expect(buildAlertsView(videos(8), null, NOW).todayListed).toBe(false); // only cards
    expect(buildAlertsView(videos(9, { publishedAt: old }), null, NOW).todayListed).toBe(false);
  });
});

describe("limit of videos per channel (D11, CA8)", () => {
  const channel = [9, 8, 7, 6].map((alertScore) => alert({ source: "Prolífico", alertScore }));

  it("features the 2 best of a channel, whatever the case, and lists the rest", () => {
    const view = buildAlertsView([...channel, alert({ source: "PROLÍFICO", alertScore: 5 }), ...videos(8)], null, NOW);
    expect(view.cards).toHaveLength(8);
    expect(view.cards.filter((u) => u.items[0].source === "Prolífico").map((u) => u.alertScore)).toEqual([9, 8]);
    expect(alertsOf(view)).toHaveLength(13);
    expect(rowsOf(view).map((u) => u.alertScore)).toEqual(expect.arrayContaining([9, 8, 7, 6, 5]));
  });

  it("leaves fewer than 8 featured rather than going over the limit", () => {
    const view = buildAlertsView(videos(10, { source: "Único" }), "video", NOW);
    expect(view.cards).toHaveLength(2);
    expect(rowsOf(view)).toHaveLength(10);
  });

  it("does not apply without a list by days", () => {
    const view = buildAlertsView(channel, null, NOW);
    expect(view.mode).toBe("cards");
    expect(view.cards).toHaveLength(4);
  });

  it("does not limit repos: their releases are already one unit", () => {
    const repos = Array.from({ length: 9 }, (_, i) => release(`o/r${i}`));
    expect(buildAlertsView(repos, null, NOW).cards).toHaveLength(8);
  });

  it("on the home page goes over the limit only to fill the gap, before the app groups", () => {
    const apps = [app("A"), app("A")];
    const scores = (alerts: Alert[]) => homeUnits(alerts, NOW).map((u) => (u.kind === "apps" ? "apps" : u.alertScore));
    expect(scores([...channel, ...apps, ...videos(3, { alertScore: 2 })])).toEqual([9, 8, 2, 2, 2]);
    expect(scores([...channel, ...apps, release("o/r", { alertScore: 1 })])).toEqual([9, 8, 1, 7, 6]);
    expect(scores([...channel.slice(0, 3), ...apps])).toEqual([9, 8, 7, "apps"]);
  });
});

describe("days in Europe/Madrid", () => {
  const at = (dates: string[], now: string) => {
    const view = buildAlertsView(
      dates.map((publishedAt) => app("A", { publishedAt })),
      "new_app",
      new Date(now),
    );
    return view;
  };

  it("cuts at midnight in Madrid, not in UTC", () => {
    // 23:30 UTC of the 28th is already the 29th in Madrid.
    const view = at(["2026-12-28T23:30:00Z", "2026-12-28T22:30:00Z"], "2026-12-28T23:45:00Z");
    expect(view.days.map((d) => [d.key, d.label, d.units.length])).toEqual([
      ["2026-12-29", "Hoy", 1],
      ["2026-12-28", "Ayer", 1],
    ]);
    expect(view.today?.total).toBe(1);
  });

  it("keeps labels and order across the new year", () => {
    const view = at(
      ["2026-12-30T12:00:00Z", "2026-12-31T23:30:00Z", "2026-12-31T12:00:00Z"],
      "2027-01-01T08:00:00Z",
    );
    expect(view.days.map((d) => [d.key, d.label, d.fullDate])).toEqual([
      ["2027-01-01", "Hoy", "viernes 1 de enero de 2027"],
      ["2026-12-31", "Ayer", "jueves 31 de diciembre de 2026"],
      ["2026-12-30", "Miércoles 30", "miércoles 30 de diciembre de 2026"],
    ]);
  });

  it("treats a date slightly ahead of now as today", () => {
    const view = at(["2026-12-29T23:05:00Z"], "2026-12-29T22:55:00Z");
    expect(view.days.map((d) => d.label)).toEqual(["Hoy"]);
  });

  it("folds from the fifth day with rows and counts alerts, not rows", () => {
    const day = (d: number) => `2026-12-${d}T10:00:00Z`;
    const alerts = [
      ...videos(8, { alertScore: 10, publishedAt: day(29) }),
      // No 26th: days without rows do not exist, so the fourth visible day is the 25th.
      ...[28, 27, 25, 24, 23].map((d) => alert({ publishedAt: day(d) })),
      release("o/r", { publishedAt: day(22) }),
      release("o/r", { publishedAt: day(21) }),
    ];
    const view = buildAlertsView(alerts, null, NOW);
    expect(view.days.map((d) => d.key.slice(8))).toEqual(["29", "28", "27", "25"]);
    expect(view.olderDays.map((d) => d.key.slice(8))).toEqual(["24", "23", "22"]);
    expect(view.olderCount).toBe(4);
  });
});

describe("todaySummary", () => {
  it("writes the breakdown with singular and plural, and null without news", () => {
    const alerts = [
      ...videos(2),
      release("o/a"),
      app("A"),
      alert({ origin: "radar", type: "firmware" }),
      alert({ origin: "radar", type: "firmware" }),
      alert({ publishedAt: "2026-12-27T10:00:00Z" }),
    ];
    expect(todaySummary(alerts, NOW)).toEqual({
      total: 6,
      videos: 2,
      releases: 1,
      apps: 1,
      others: 2,
      headline: "Hoy hay 6 novedades",
      breakdown: "2 vídeos, 1 release, 1 app y 2 otras",
    });
    expect(todaySummary([app("A")], NOW)).toMatchObject({ headline: "Hoy hay 1 novedad", breakdown: "1 app" });
    expect(todaySummary([alert({ publishedAt: "2026-12-28T10:00:00Z" })], NOW)).toBeNull();
  });
});

describe("homeUnits", () => {
  it("takes the 5 best units and leaves app groups last", () => {
    const alerts = [app("A", { alertScore: 99 }), app("A"), ...videos(5, { alertScore: 2 })];
    expect(homeUnits(alerts, NOW).map((u) => u.kind)).toEqual(Array(5).fill("single"));
  });

  it("fills with the app group when there are not 5 others, one unit per project", () => {
    const alerts = [app("A", { alertScore: 99 }), app("A"), release("o/r"), release("o/r"), release("o/r"), alert()];
    expect(homeUnits(alerts, NOW).map((u) => u.kind)).toEqual(["releases", "single", "apps"]);
  });
});

describe("real data of 29-12-2026 (CA2)", () => {
  const view = buildAlertsView(real, null, NOW);

  it("neither loses nor repeats any alert", () => {
    expect(real).toHaveLength(64);
    const shown = alertsOf(view);
    expect(shown).toHaveLength(64);
    expect(new Set(shown)).toEqual(new Set(real));
  });

  it("features 8, two videos per channel at most and no app group", () => {
    expect(view.cards).toHaveLength(8);
    expect(view.cards.map((u) => u.alertScore)).toEqual([64, 63, 59, 58, 52, 46, 45, 43]);
  });

  it("groups the two repos with several releases and the 26 apps", () => {
    const groups = groupAlerts(real, NOW).filter((u) => u.kind !== "single");
    expect(groups.map((u) => [u.kind, "source" in u && u.source, u.items.length]).sort()).toEqual([
      ["apps", "ProsperoStore", 26],
      ["releases", "drakmor/ShadowMountPlus", 4],
      ["releases", "quer3q/kraken-mount", 4],
    ]);
    expect(groups.find((u) => u.kind === "releases" && u.source.startsWith("drakmor"))).toMatchObject({ riskCount: 3 });
  });

  it("orders days and rows from newest to oldest, without empty days", () => {
    const days = [...view.days, ...view.olderDays];
    const keys = days.map((d) => d.key);
    expect(keys).toEqual([...keys].sort().reverse());
    expect(new Set(keys).size).toBe(keys.length);
    expect(view.days).toHaveLength(4);
    for (const d of days) {
      expect(d.units.length).toBeGreaterThan(0);
      const dates = d.units.filter((u) => u.kind !== "apps").map((u) => Date.parse(u.publishedAt));
      expect(d.units.slice(0, dates.length).every((u) => u.kind !== "apps")).toBe(true); // app groups last
      expect(dates).toEqual([...dates].sort((a, b) => b - a));
    }
    expect(view.olderCount).toBe(view.olderDays.flatMap((d) => d.units).reduce((n, u) => n + u.items.length, 0));
  });

  it("summarizes today and counts alerts per type", () => {
    expect(view.today).toMatchObject({ total: 5, breakdown: "2 vídeos, 2 releases y 1 app" });
    expect(view.typeCounts.map((t) => [t.type, t.count])).toEqual([
      ["warning", 4],
      ["exploit", 26],
      ["new_app", 26],
      ["release", 8],
    ]);
  });

  it("shows the 26 apps as rows under their filter", () => {
    const apps = buildAlertsView(real, "new_app", NOW);
    expect(rowsOf(apps)).toHaveLength(26);
  });

  it("gives the home page 5 units without the app group", () => {
    const home = homeUnits(real, NOW);
    expect(home).toHaveLength(5);
    expect(home.every((u) => u.kind !== "apps")).toBe(true);
  });
});
