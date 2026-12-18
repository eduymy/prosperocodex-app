import { describe, expect, it, vi } from "vitest";
import type { SearchData } from "./get-search";
import { searchResponse } from "./search-response";
import type { SearchRow } from "./search";

const now = new Date("2026-12-17T12:00:00Z");
const raw = (q: string | null, fw: string | null = null, limit: string | null = null) => ({ q, fw, limit });

const row: SearchRow = {
  chunk_id: "c",
  document_id: "d",
  content: "kstuff on 10.01",
  title: "kstuff",
  source_url: "https://github.com/x/y",
  source_kind: "github",
  published_at: "2026-12-10T00:00:00Z",
  last_verified_at: "2026-12-16T00:00:00Z",
  firmware_min: 4.03,
  firmware_max: null,
  firmware_source: "llm",
  status: "active",
  firmware_match: true,
  score: 1,
  start_seconds: null,
};

describe("searchResponse", () => {
  it("answers 400 with a Spanish message and does not load", async () => {
    const load = vi.fn();
    const res = await searchResponse(raw("a"), load, now);
    expect(res.status).toBe(400);
    expect((res.body as { error: string }).error).toMatch(/al menos 2/);
    expect(load).not.toHaveBeenCalled();
  });

  it("answers 400 for a bad firmware or limit", async () => {
    expect((await searchResponse(raw("kstuff", "x"), vi.fn(), now)).status).toBe(400);
    expect((await searchResponse(raw("kstuff", null, "99"), vi.fn(), now)).status).toBe(400);
  });

  it("passes the parsed params to the loader and shapes the contract", async () => {
    const data: SearchData = { ok: true, rows: [row], degraded: false, staleDays: 180 };
    const load = vi.fn().mockResolvedValue(data);
    const res = await searchResponse(raw(" kstuff ", "10.01", "5"), load, now);
    expect(load).toHaveBeenCalledWith({ q: "kstuff", fw: 10.01, limit: 5 });
    expect(res.status).toBe(200);
    const body = res.body as Exclude<typeof res.body, { error: string }>;
    expect(body.firmware).toBe("10.01");
    expect(body.results[0].firmware_source).toBe("llm");
    expect(body.warnings).toEqual([]);
  });

  it("answers 200 with degraded: true when the provider failed", async () => {
    const data: SearchData = { ok: true, rows: [], degraded: true, staleDays: 180 };
    const res = await searchResponse(raw("kstuff"), vi.fn().mockResolvedValue(data), now);
    expect(res.status).toBe(200);
    const body = res.body as Exclude<typeof res.body, { error: string }>;
    expect(body.degraded).toBe(true);
    expect(body.warnings.map((w) => w.kind)).toEqual(["degraded"]);
  });

  it("answers 503 when the database fails", async () => {
    const res = await searchResponse(raw("kstuff"), vi.fn().mockResolvedValue({ ok: false }), now);
    expect(res).toEqual({ status: 503, body: { error: "búsqueda no disponible" } });
  });
});
