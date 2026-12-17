import { describe, expect, it, vi } from "vitest";
import { createGeminiEmbeddingProvider, EMBEDDING_DIMENSION, EmbeddingError, normalizeVector } from "./embedding";

const vector = (n = EMBEDDING_DIMENSION) => Array.from({ length: n }, (_, i) => (i % 7) + 1);
const ok = (values: unknown) => new Response(JSON.stringify({ embedding: { values } }), { status: 200 });

describe("normalizeVector", () => {
  it("scales to norm 1", () => {
    const v = normalizeVector([3, 4]);
    expect(v[0]).toBeCloseTo(0.6);
    expect(v[1]).toBeCloseTo(0.8);
  });

  it("rejects a zero vector", () => {
    expect(() => normalizeVector([0, 0])).toThrow(EmbeddingError);
  });
});

describe("Gemini embedding provider", () => {
  it("sends the key in a header, never in the URL, with the query task type", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok(vector()));
    const provider = createGeminiEmbeddingProvider("secret-key", { fetchImpl });
    const result = await provider.embedQuery("kstuff");

    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("gemini-embedding-001:embedContent");
    expect(url).not.toContain("secret-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-key");
    expect(JSON.parse(init.body as string)).toEqual({
      model: "models/gemini-embedding-001",
      content: { parts: [{ text: "kstuff" }] },
      taskType: "RETRIEVAL_QUERY",
      outputDimensionality: 768,
    });
    expect(result).toHaveLength(768);
    expect(Math.hypot(...result)).toBeCloseTo(1);
  });

  it("fails on an HTTP error without leaking the key", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("quota", { status: 429 }));
    const provider = createGeminiEmbeddingProvider("secret-key", { fetchImpl });
    const error = await provider.embedQuery("x").catch((e: Error) => e);
    expect(error).toBeInstanceOf(EmbeddingError);
    expect((error as Error).message).not.toContain("secret-key");
  });

  it("fails on a network error or timeout", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    const provider = createGeminiEmbeddingProvider("k", { fetchImpl });
    await expect(provider.embedQuery("x")).rejects.toBeInstanceOf(EmbeddingError);
  });

  it("passes an abort signal for the timeout", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok(vector()));
    await createGeminiEmbeddingProvider("k", { fetchImpl, timeoutMs: 50 }).embedQuery("x");
    expect((fetchImpl.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it("rejects a vector with the wrong dimension", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok(vector(10)));
    await expect(createGeminiEmbeddingProvider("k", { fetchImpl }).embedQuery("x")).rejects.toBeInstanceOf(
      EmbeddingError,
    );
  });

  it("rejects a malformed body", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    await expect(createGeminiEmbeddingProvider("k", { fetchImpl }).embedQuery("x")).rejects.toBeInstanceOf(
      EmbeddingError,
    );
  });
});
