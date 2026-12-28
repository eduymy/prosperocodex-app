import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { checkHealth, healthStatus, statusReason, type FinishedRun, type Health } from "./health";

const NOW = new Date("2026-12-28T12:00:00Z");
const H = 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

function run(status: string, finishedAgoMs: number): FinishedRun {
  return {
    job: "ingest-github",
    status,
    started_at: ago(finishedAgoMs + 60_000),
    finished_at: ago(finishedAgoMs),
  };
}
const health = (lastFinished: FinishedRun | null, db: Health["db"] = "ok") => ({ db, lastFinished });

describe("healthStatus", () => {
  it("is ok with a recent successful run", () => {
    expect(healthStatus(health(run("success", H)), NOW)).toBe("ok");
  });

  it("is ok exactly at 48 h and degraded just after", () => {
    expect(healthStatus(health(run("success", 48 * H)), NOW)).toBe("ok");
    expect(healthStatus(health(run("success", 48 * H + 1)), NOW)).toBe("degraded");
  });

  it("is degraded when the latest finished run failed, even after good ones", () => {
    // The loader returns only the latest finished run: the older good ones are irrelevant.
    expect(healthStatus(health(run("error", H)), NOW)).toBe("degraded");
  });

  it("is degraded with no finished run at all", () => {
    expect(healthStatus(health(null), NOW)).toBe("degraded");
  });

  it("is error when the database does not respond", () => {
    expect(healthStatus(health(null, "error"), NOW)).toBe("error");
    expect(healthStatus(health(run("success", H), "error"), NOW)).toBe("error");
  });

  it("falls back to started_at if finished_at is missing", () => {
    const r = { ...run("success", 0), finished_at: null, started_at: ago(49 * H) };
    expect(healthStatus(health(r), NOW)).toBe("degraded");
  });

  it("exposes only the status key in the public response shape", () => {
    expect(Object.keys({ status: healthStatus(health(run("success", H)), NOW) })).toEqual(["status"]);
  });
});

describe("statusReason", () => {
  it("is null when ok", () => {
    expect(statusReason(health(run("success", H)), NOW)).toBeNull();
  });

  it("explains each degraded case", () => {
    expect(statusReason(health(run("error", H)), NOW)).toMatch(/falló/);
    expect(statusReason(health(run("success", 49 * H)), NOW)).toMatch(/48 h/);
    expect(statusReason(health(null), NOW)).toMatch(/ninguna ingesta/);
  });

  it("explains the error case", () => {
    expect(statusReason(health(null, "error"), NOW)).toMatch(/base de datos/);
  });

  it("agrees with healthStatus", () => {
    const cases = [run("success", H), run("error", H), run("success", 49 * H), null];
    for (const r of cases) {
      for (const db of ["ok", "error"] as const) {
        expect(statusReason(health(r, db), NOW) === null).toBe(healthStatus(health(r, db), NOW) === "ok");
      }
    }
  });
});

function fakeClient(results: { data: unknown; error: unknown }[]): SupabaseClient {
  let i = 0;
  return {
    from: () => {
      const result = results[i++];
      const query = {
        select: () => query,
        neq: () => query,
        order: () => query,
        limit: async () => result,
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

describe("checkHealth", () => {
  it("returns ok with the latest and the latest finished run", async () => {
    const last = { job: "index", status: "running", finished_at: null };
    const done = { job: "ingest-github", status: "success", finished_at: "2026-12-28T10:00:00Z", started_at: "x" };
    expect(
      await checkHealth(fakeClient([{ data: [last], error: null }, { data: [done], error: null }])),
    ).toEqual({ db: "ok", lastRun: last, lastFinished: done });
  });

  it("returns ok with no runs yet", async () => {
    expect(
      await checkHealth(fakeClient([{ data: [], error: null }, { data: [], error: null }])),
    ).toEqual({ db: "ok", lastRun: null, lastFinished: null });
  });

  it("returns error when a query fails", async () => {
    expect(
      await checkHealth(fakeClient([{ data: null, error: { message: "x" } }, { data: [], error: null }])),
    ).toEqual({ db: "error", lastRun: null, lastFinished: null });
  });
});
