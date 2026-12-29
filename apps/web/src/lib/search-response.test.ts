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
    const data: SearchData = { ok: true, rows: [row], corrected: null, staleDays: 180, applied: [], warnings: [] };
    const load = vi.fn().mockResolvedValue(data);
    const res = await searchResponse(raw(" kstuff ", "10.01", "5"), load, now);
    expect(load).toHaveBeenCalledWith({ q: "kstuff", fw: 10.01, limit: 5 }, expect.objectContaining({ applied: [] }));
    expect(res.status).toBe(200);
    const body = res.body as Exclude<typeof res.body, { error: string }>;
    expect(body.firmware).toBe("10.01");
    expect(body.results[0].firmware_source).toBe("llm");
    expect(body.warnings).toEqual([]);
  });

  it("keeps degraded as false and adds the corrected query (SPEC009)", async () => {
    const data: SearchData = { ok: true, rows: [{ ...row, corrected_query: "kstuff" }], corrected: null, staleDays: 180, applied: [], warnings: [] };
    const res = await searchResponse(raw("kstuf"), vi.fn().mockResolvedValue(data), now);
    const body = res.body as Exclude<typeof res.body, { error: string }>;
    expect(body.degraded).toBe(false);
    expect(body.query).toBe("kstuf");
    expect(body.corrected_query).toBe("kstuff");
  });

  it("says what was searched even without results (SPEC009)", async () => {
    const data: SearchData = { ok: true, rows: [], corrected: "kstuff", staleDays: 180, applied: [], warnings: [] };
    const res = await searchResponse(raw("kstuf"), vi.fn().mockResolvedValue(data), now);
    expect(res.body).toMatchObject({ results: [], corrected_query: "kstuff" });
  });

  it("adds the channel name to videos and to the channel filter (SPEC009 / RF10)", async () => {
    const id = "UC1234567890abcdefghijkl";
    const unknown = "UCzzzzzzzzzzzzzzzzzzzzzz";
    const data: SearchData = {
      ok: true,
      rows: [{ ...row, source_kind: "youtube", channel_id: id }, { ...row, source_kind: "youtube", channel_id: unknown }, row],
      corrected: null,
      staleDays: 180,
      applied: [{ type: "canal", value: id, label: `Canal: ${id}` }],
      warnings: [],
    };
    const names = vi.fn().mockResolvedValue({ [id]: "Modded Warfare" });
    const res = await searchResponse(
      { ...raw("kstuff"), filters: { canal: id } },
      vi.fn().mockResolvedValue(data),
      now,
      undefined,
      names,
    );
    const body = res.body as Exclude<typeof res.body, { error: string }>;
    expect(names).toHaveBeenCalledTimes(1);
    expect(body.results.map((r) => [r.channel_id, r.channel_name])).toEqual([
      [id, "Modded Warfare"],
      [unknown, null],
      [null, null],
    ]);
    expect(body.filters).toEqual([{ type: "canal", value: id, label: "Canal: Modded Warfare" }]);
  });

  it("still answers when the channel names cannot be read (SPEC009 / RF10)", async () => {
    const data: SearchData = {
      ok: true,
      rows: [{ ...row, source_kind: "youtube", channel_id: "UC1234567890abcdefghijkl" }],
      corrected: null,
      staleDays: 180,
      applied: [],
      warnings: [],
    };
    const failing = vi.fn().mockRejectedValue(new Error("down"));
    const res = await searchResponse(raw("kstuff"), vi.fn().mockResolvedValue(data), now, undefined, failing);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ results: [{ channel_name: null }] });
  });

  it("answers 503 when the database fails", async () => {
    const res = await searchResponse(raw("kstuff"), vi.fn().mockResolvedValue({ ok: false }), now);
    expect(res).toEqual({ status: 503, body: { error: "búsqueda no disponible" } });
  });

  describe("SPEC009 detected_firmware", () => {
    const ok: SearchData = { ok: true, rows: [], corrected: null, staleDays: 180, applied: [], warnings: [] };
    const run = async (q: string, fw: string | null, latest: () => Promise<number | null>) => {
      const load = vi.fn().mockResolvedValue(ok);
      const res = await searchResponse(raw(q, fw), load, now, latest);
      return { load, status: res.status, body: res.body as Exclude<typeof res.body, { error: string }> };
    };

    it("reports the detected firmware without applying it", async () => {
      const { load, body } = await run("jailbreak 9.00", null, async () => 14.42);
      expect(load.mock.calls[0][0].fw).toBeNull();
      expect(body.firmware).toBeNull();
      expect(body.detected_firmware).toEqual({ action: "apply", firmware: "9.00" });
    });

    it("says none and does not ask for the latest firmware when fw is sent", async () => {
      const latest = vi.fn().mockResolvedValue(14.42);
      const { body } = await run("jailbreak 9.00", "10.01", latest);
      expect(body.firmware).toBe("10.01");
      expect(body.detected_firmware).toEqual({ action: "none" });
      expect(latest).not.toHaveBeenCalled();
    });

    it("keeps searching when the latest firmware cannot be read", async () => {
      const { status, body } = await run("jailbreak 9.00", null, async () => {
        throw new Error("down");
      });
      expect(status).toBe(200);
      expect(body.detected_firmware).toEqual({ action: "suggest", firmwares: ["9.00"] });
    });
  });

  describe("SPEC015 contract", () => {
    const ok = (rows: SearchRow[]): SearchData => ({ ok: true, rows, corrected: null, staleDays: 180, applied: [], warnings: [] });
    const body = async (r: ReturnType<typeof raw> & { filters?: Record<string, string | string[]> }, rows = [row]) => {
      const load = vi.fn().mockResolvedValue(ok(rows));
      const res = await searchResponse(r, load, now);
      return { load, body: res.body as Exclude<typeof res.body, { error: string }> };
    };
    const release = (n: number, day: string, score: number): SearchRow => ({
      ...row,
      chunk_id: `r${n}`,
      title: `Release ${n}`,
      source_url: `https://github.com/x/y/releases/tag/v${n}`,
      published_at: `2026-12-${day}T00:00:00Z`,
      score,
    });

    it("keeps the old fields and adds only order, filters and groups without parameters", async () => {
      const { body: b } = await body(raw("kstuff"));
      expect(Object.keys(b).sort()).toEqual(["corrected_query", "degraded", "detected_firmware", "filters", "firmware", "groups", "order", "query", "results", "warnings"]);
      expect(b.order).toBe("relevancia");
      expect(b.filters).toEqual([]);
      expect(Object.keys(b.results[0]).sort()).toEqual(
        [
          "firmware_match", "firmware_max", "firmware_min", "firmware_source", "last_verified_at", "published_at", "score",
          "snippet", "source_kind", "source_url", "start_seconds", "status", "title", "url_at", "channel_id", "channel_name",
        ].sort(),
      );
      expect(b.groups).toHaveLength(1);
    });

    it("exposes channel_id (null by default, the UC id on video and transcript rows)", async () => {
      const channel = "UC" + "a".repeat(22);
      const video = { ...row, chunk_id: "v", source_kind: "youtube", source_url: "https://www.youtube.com/watch?v=abcdefghijk", channel_id: channel };
      const { body: b } = await body(raw("kstuff"), [row, video]);
      expect(b.results.map((r) => r.channel_id)).toEqual([null, channel]);
    });

    it("reads each new parameter and reports the applied filters", async () => {
      const { load, body: b } = await body({
        ...raw("kstuff"),
        filters: { orden: "fecha", fuente: ["release", "video,readme"], desde: "año", estado: "activo", repo: "x/y", canal: "UC" + "a".repeat(22) },
      });
      const parsed = load.mock.calls[0][1];
      expect(parsed.filters.order).toBe("fecha");
      expect(parsed.filters.sources).toEqual(["readme", "release", "video"]);
      expect(parsed.filters.statuses).toEqual(["active"]);
      expect(b.order).toBe("fecha");
      expect(b.filters.map((f) => f.type)).toEqual(["fuente", "fuente", "fuente", "desde", "estado", "repo", "canal"]);
      expect(b.warnings).toEqual([]);
    });

    it("ignores invalid values with 200 and reports them in warnings", async () => {
      const { body: b } = await body({
        ...raw("kstuff"),
        filters: { orden: "x", fuente: "foo", desde: "ayer", estado: "z", repo: "nope", canal: "bad" },
      });
      expect(b.order).toBe("relevancia");
      expect(b.filters).toEqual([]);
      expect(b.warnings.filter((w) => w.kind === "filter")).toHaveLength(6);
    });

    it("puts older_releases on a grouped release card and keeps every fragment in results", async () => {
      const rows = [release(2, "10", 2), release(1, "01", 1)];
      const { body: b } = await body(raw("kstuff"), rows);
      expect(b.results).toHaveLength(2);
      const main = b.results.find((r) => r.older_releases);
      expect(main?.title).toBe("Release 2");
      expect(main?.older_releases?.map((o) => o.title)).toEqual(["Release 1"]);
      expect(b.results.filter((r) => r.older_releases)).toHaveLength(1);
      expect(b.groups).toHaveLength(1);
      expect(b.groups[0].older_releases?.[0].url).toBe("https://github.com/x/y/releases/tag/v1");
    });

    it("orders results and groups by date with orden=fecha", async () => {
      const a = { ...row, chunk_id: "a", source_url: "https://github.com/a/a", title: "A", published_at: "2026-01-01T00:00:00Z", score: 9 };
      const c = { ...row, chunk_id: "c2", source_url: "https://github.com/c/c", title: "C", published_at: "2026-12-01T00:00:00Z", score: 1 };
      const { body: b } = await body({ ...raw("kstuff"), filters: { orden: "fecha" } }, [c, a]);
      expect(b.groups.map((g) => g.title)).toEqual(["C", "A"]);
    });
  });
});
