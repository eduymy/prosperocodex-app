import { describe, expect, it } from "vitest";
import { detectedDismissalItems, signalDismissalItems, type DetectedDismissalRow, type DismissedDoc } from "./dismissals";

const doc: DismissedDoc = {
  external_id: "o/r:release:1",
  source_url: "https://github.com/o/r/releases/tag/v1.2",
  title: "Loader 1.2",
  published_at: "2026-12-01T00:00:00Z",
  firmware_min: 9,
  firmware_max: null,
};

describe("signal dismissals", () => {
  const row = { entry_id: "kstuff", source_url: doc.source_url, reason: "falso positivo", dismissed_at: "2026-12-02T00:00:00Z" };

  it("names the entry and the release, with its source and date", () => {
    const [item] = signalDismissalItems([row], new Map([["kstuff", "kstuff-ng"]]), [doc]);
    expect(item.name).toBe("kstuff-ng");
    expect(item.what).toBe("Señal de la release Loader 1.2 (declara 9.00 en adelante)");
    expect(item.source).toEqual({ href: doc.source_url, label: "release", publishedAt: doc.published_at });
    expect(item.restoreLabel).toBe("la señal Loader 1.2 de kstuff-ng");
    expect(item.fields).toEqual({ entry_id: "kstuff", source_url: doc.source_url });
  });

  it("falls back to the tag when the document is gone", () => {
    const [item] = signalDismissalItems([row], new Map(), []);
    expect(item.name).toBe("kstuff");
    expect(item.what).toBe("Señal de la release v1.2");
    expect(item.source.publishedAt).toBeNull();
  });
});

describe("detected dismissals", () => {
  const row: DetectedDismissalRow = {
    id: "1",
    repo_full_name: "o/r",
    document_id: "0f8fad5b-d9cb-469f-a165-70867728950e",
    reason: "no es de PS5",
    dismissed_at: "2026-12-02T00:00:00Z",
    documents: doc,
  };
  const one = (patch: Partial<DetectedDismissalRow>) => detectedDismissalItems([{ ...row, ...patch }])[0];

  it("describes a release", () => {
    const item = one({});
    expect(item.what).toBe("Rango de la release Loader 1.2 (declara 9.00 en adelante)");
    expect(item.restoreLabel).toBe("lo detectado de o/r (release Loader 1.2)");
    expect(item.fields).toEqual({ repo_full_name: "o/r", document_id: row.document_id });
  });

  it("describes a README range", () => {
    const item = one({ documents: { ...doc, external_id: "o/r:readme" } });
    expect(item.what).toMatch(/^Rango del README/);
    expect(item.source.label).toBe("README");
  });

  it("links the repository for a repo without range or a hidden document", () => {
    const unranged = one({ document_id: null, documents: null });
    expect(unranged.what).toMatch(/sin rango/);
    expect(unranged.source.href).toBe("https://github.com/o/r");
    expect(unranged.fields.document_id).toBe("");
    expect(one({ documents: null }).what).toMatch(/no está disponible/);
  });
});
