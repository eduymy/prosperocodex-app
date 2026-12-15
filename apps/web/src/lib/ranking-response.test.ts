import { describe, expect, it, vi } from "vitest";
import type { RankingRow } from "./ranking";
import { rankingResponse } from "./ranking-response";

const row = (full_name: string, category: RankingRow["category"], rank: number): RankingRow => ({
  full_name,
  html_url: null,
  category,
  description: null,
  archived: false,
  stars: 1,
  forks: 0,
  commits_30d: 0,
  latest_release_tag: null,
  latest_release_at: null,
  last_commit_at: null,
  last_synced_at: "2026-12-15T10:00:00Z",
  score: 10,
  stars_n: 0,
  commits_n: 0,
  recency_n: 0,
  recency_source: "none",
  rank,
  category_rank: 1,
  stars_delta: null,
});

const rows = [row("a/hen", "hen", 2), row("b/emu", "emulator", 1)];

describe("rankingResponse", () => {
  it("rejects an invalid category with 400 without querying", async () => {
    const load = vi.fn();
    expect(await rankingResponse(["xxx"], load)).toEqual({
      status: 400,
      body: { error: "categoría no válida" },
    });
    expect(load).not.toHaveBeenCalled();
  });

  it("returns every app without a category", async () => {
    const r = await rankingResponse([], async () => ({ ok: true, rows }));
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.body.updatedAt).toBe("2026-12-15T10:00:00Z");
    expect(r.body.items.map((i) => i.full_name)).toEqual(["b/emu", "a/hen"]);
    expect(r.body.archived).toEqual([]);
  });

  it("filters by category", async () => {
    const r = await rankingResponse(["hen"], async () => ({ ok: true, rows }));
    expect(r.status === 200 && r.body.items.map((i) => [i.full_name, i.position])).toEqual([["a/hen", 1]]);
  });

  it("answers 503 when the data is unavailable", async () => {
    expect(await rankingResponse([], async () => ({ ok: false }))).toEqual({
      status: 503,
      body: { error: "ranking no disponible" },
    });
  });
});
