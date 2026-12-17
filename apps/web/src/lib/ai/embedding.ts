/**
 * SPEC007 / RF3 — Embedding provider behind an interface (the Python side has the twin in
 * `workers/src/workers/ai`). Server-only by use: the key is read by the caller (`get-search.ts`,
 * which imports `server-only`) and sent in a header, never in the URL. No `server-only` import here
 * so the logic can be unit tested with a mocked `fetch`.
 */

export const EMBEDDING_MODEL = "gemini-embedding-001";
export const EMBEDDING_DIMENSION = 768;
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`;
const DEFAULT_TIMEOUT_MS = 3000;

export interface EmbeddingProvider {
  readonly model: string;
  readonly dimension: number;
  /** Embeds a search query (task type RETRIEVAL_QUERY). Throws `EmbeddingError` on any failure. */
  embedQuery(text: string): Promise<number[]>;
}

export class EmbeddingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingError";
  }
}

/** Scales a vector to unit length (cosine search); a zero vector is invalid. */
export function normalizeVector(values: number[]): number[] {
  const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0));
  if (!Number.isFinite(norm) || norm === 0) throw new EmbeddingError("invalid embedding: zero norm");
  return values.map((v) => v / norm);
}

type Options = { fetchImpl?: typeof fetch; timeoutMs?: number };

export function createGeminiEmbeddingProvider(apiKey: string, options: Options = {}): EmbeddingProvider {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return {
    model: EMBEDDING_MODEL,
    dimension: EMBEDDING_DIMENSION,
    async embedQuery(text: string) {
      let response: Response;
      try {
        response = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            model: `models/${EMBEDDING_MODEL}`,
            content: { parts: [{ text }] },
            taskType: "RETRIEVAL_QUERY",
            outputDimensionality: EMBEDDING_DIMENSION,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        // Never forward the original error: keep the message free of request details.
        throw new EmbeddingError("embedding request failed or timed out");
      }
      if (!response.ok) throw new EmbeddingError(`embedding provider answered ${response.status}`);
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new EmbeddingError("embedding response is not JSON");
      }
      const values = (body as { embedding?: { values?: unknown } } | null)?.embedding?.values;
      if (
        !Array.isArray(values) ||
        values.length !== EMBEDDING_DIMENSION ||
        !values.every((v) => typeof v === "number" && Number.isFinite(v))
      ) {
        throw new EmbeddingError(`embedding must have ${EMBEDDING_DIMENSION} numeric values`);
      }
      return normalizeVector(values as number[]);
    },
  };
}
