import { describe, expect, it } from "vitest";
import type { SearchResult } from "./search";
import { fragmentNotes, snippetWithoutTitle } from "./search-fragment-note";

const card: SearchResult = {
  title: "Vídeo",
  snippet: "x",
  source_url: "https://www.youtube.com/watch?v=abcdefghijk",
  source_kind: "youtube",
  published_at: "2026-12-01T00:00:00Z",
  last_verified_at: "2026-12-20T00:00:00Z",
  firmware_min: "9.00",
  firmware_max: null,
  firmware_source: "heuristic",
  status: "active",
  firmware_match: true,
  score: 1,
  start_seconds: null,
  url_at: null,
  channel_id: null,
  channel_name: null,
};

describe("fragmentNotes (SPEC009 / D4)", () => {
  it("says nothing when the fragment agrees with the card", () => {
    expect(fragmentNotes({ ...card, source_kind: "youtube_transcript", start_seconds: 30 }, card)).toEqual([]);
  });

  it("keeps every difference of the other document", () => {
    const notes = fragmentNotes(
      { ...card, firmware_min: "10.01", firmware_max: "10.01", firmware_source: "llm", status: "warning", last_verified_at: "2026-12-25T00:00:00Z" },
      card,
    );
    expect(notes).toHaveLength(3);
    expect(notes[0]).toBe("Firmware de este fragmento: solo 10.01, estimado por IA");
    expect(notes[1]).toBe("Estado de este fragmento: Versión de prueba");
    expect(notes[2]).toMatch(/^Verificado: /);
  });

  it("flags a fragment of another firmware", () => {
    expect(fragmentNotes({ ...card, firmware_match: false }, card)).toEqual([
      "Firmware de este fragmento: 9.00 en adelante (otro firmware)",
    ]);
  });
});

describe("snippetWithoutTitle", () => {
  it("drops the title a description starts with", () => {
    expect(snippetWithoutTitle("Guide 14.42 Guide 14.42 for beginners", "Guide 14.42")).toBe("Guide 14.42 for beginners");
    expect(snippetWithoutTitle("# kstuff\n\nPayload loader", "kstuff")).toBe("Payload loader");
    expect(snippetWithoutTitle("Only the title", "Only the title")).toBe("");
  });

  it("leaves other snippets alone, also a longer name that starts like the title", () => {
    expect(snippetWithoutTitle("kstuff-ng is a fork", "kstuff")).toBe("kstuff-ng is a fork");
    expect(snippetWithoutTitle("…a fragment from the middle", "kstuff")).toBe("…a fragment from the middle");
  });
});
