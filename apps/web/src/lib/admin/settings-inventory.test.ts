import { describe, expect, it } from "vitest";
import {
  parseAlertSettings,
  parseAlertType,
  parseCatalog,
  parseCategoryForm,
  parseCategorySlug,
  parseChannelRequest,
  parseDiscoverySettings,
  parseFirmwareInfo,
  parseScoreSettings,
  parseSearchSettings,
  parseTextQuery,
  parseTopicGroup,
  type Result,
} from "./validation";

/** SPEC020 / CA6 — Every setting of the inventory in `tasks.md` is read by its parser, and no other. */

type Form = { get(name: string): FormDataEntryValue | null; getAll(name: string): FormDataEntryValue[] };

function read(parse: (form: Form) => Result<unknown>, values: Record<string, string>) {
  const names = new Set<string>();
  const result = parse({
    get: (name) => (names.add(name), values[name] ?? null),
    getAll: (name) => (names.add(name), name in values ? [values[name]] : []),
  });
  return { result, names: [...names].sort() };
}

const same = (values: string, names: string) => Object.fromEntries(names.split(" ").map((n) => [n, values]));

const CASES: [name: string, parse: (form: Form) => Result<unknown>, values: Record<string, string>][] = [
  ["category slug", parseCategorySlug, { slug: "hen" }],
  [
    "category",
    (f) => parseCategoryForm(f, ["tag"]),
    { label: "HEN", icon: "tag", keywords: "", enabled: "on", hue: "1", sort_order: "1" },
  ],
  ["topic group", parseTopicGroup, { name: "ps5", topics: "ps5", sensitive: "on", enabled: "on" }],
  ["text query", parseTextQuery, { query: "ps5", enabled: "on" }],
  [
    "discovery",
    parseDiscoverySettings,
    {
      ...same("1", "max_age_days max_results_per_query min_stars summary_limit queue_min_stars"),
      sensitive_terms: "store",
      lure_phrases: "pre-configured setup",
    },
  ],
  [
    "alert type",
    parseAlertType,
    { label: "A", icon: "bell", tone: "neutral", enabled: "on", keywords: "", phrases: "", priority: "1", weight: "1" },
  ],
  [
    "alert settings",
    (f) => parseAlertSettings(f, ["hen"]),
    {
      ...same("1", "alert_ttl_days half_life_hours first_run_days youtube_max_results"),
      release_alert_categories: "hen",
      // Not in the inventory list of tasks.md, but it is a setting and it stays.
      ps5_terms: "ps5",
      other_platform_terms: "ps4",
    },
  ],
  ["channel", parseChannelRequest, { handle: "@canal", name: "Canal", review_note: "ok" }],
  [
    "catalog",
    parseCatalog,
    { id: "a", kind: "prosperostore", name: "A", repo: "a/b", path: "apps", enabled: "on", review_note: "ok" },
  ],
  [
    "ranking",
    parseScoreSettings,
    { w_stars: "1", w_commits: "0", w_recency: "0", recency_half_life_days: "1", fallback_factor: "1", trend_window_days: "1" },
  ],
  [
    "search",
    parseSearchSettings,
    {
      ...same("1", "stale_warning_days max_chunks_per_doc decay_half_life_days decay_floor"),
      ...same("1", "llm_firmware_max_calls_per_run transcript_max_minutes_per_day"),
      ...same("1", "transcript_max_video_minutes transcript_max_attempts"),
      transcripts_enabled: "on",
      chunk_max_tokens: "2",
      chunk_overlap_tokens: "1",
    },
  ],
  [
    "latest firmware",
    (f) => parseFirmwareInfo(f, "2026-12-28"),
    { latest_firmware: "13.60", latest_source_url: "https://example.com", latest_verified_at: "2026-12-01", stale_after_days: "1" },
  ],
];

/**
 * SPEC009 / RF9 — Retired: they only affected the embeddings. Their columns stay in `search_settings`
 * with their value, but the panel neither shows nor saves them.
 */
const RETIRED_SEARCH_SETTINGS = "w_text w_vector rrf_k index_max_calls_per_run transcript_max_embeddings_per_day".split(" ");

describe("settings inventory", () => {
  it("search does not read nor save the retired settings, even if they are sent", () => {
    const [, parse, values] = CASES.find(([name]) => name === "search")!;
    const { result, names } = read(parse, { ...values, ...Object.fromEntries(RETIRED_SEARCH_SETTINGS.map((n) => [n, "1"])) });
    expect(result.ok).toBe(true);
    for (const name of RETIRED_SEARCH_SETTINGS) {
      expect(names).not.toContain(name);
      if (result.ok) expect(result.value).not.toHaveProperty(name);
    }
  });

  it.each(CASES)("%s reads exactly its fields", (_, parse, values) => {
    const { result, names } = read(parse, values);
    expect(result).toMatchObject({ ok: true });
    expect(names).toEqual(Object.keys(values).sort());
  });

  it.each(CASES)("%s points at one of its fields when it is empty", (_, parse) => {
    const { result, names } = read(parse, {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(names).toContain(result.field);
  });
});
