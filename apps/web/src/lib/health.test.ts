import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { checkHealth } from "./health";

function fakeClient(result: { data: unknown; error: unknown }): SupabaseClient {
  const query = {
    select: () => query,
    order: () => query,
    limit: async () => result,
  };
  return { from: () => query } as unknown as SupabaseClient;
}

describe("checkHealth", () => {
  it("returns ok with the latest run", async () => {
    const run = { job: "healthcheck", status: "success", finished_at: "2026-12-15T10:00:00Z" };
    expect(await checkHealth(fakeClient({ data: [run], error: null }))).toEqual({
      db: "ok",
      lastRun: run,
    });
  });

  it("returns ok with no runs yet", async () => {
    expect(await checkHealth(fakeClient({ data: [], error: null }))).toEqual({
      db: "ok",
      lastRun: null,
    });
  });

  it("returns error when the query fails", async () => {
    expect(await checkHealth(fakeClient({ data: null, error: { message: "x" } }))).toEqual({
      db: "error",
      lastRun: null,
    });
  });
});
