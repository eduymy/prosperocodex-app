import { describe, expect, it } from "vitest";
import { anchorRow, cleanedUrl, errorField, keptNotes, noteHolder, rowAnswer } from "./row-result";
import { placeOf } from "./saved-rows";

const redirect = (url: string) => ({ digest: `NEXT_REDIRECT;replace;${url};307;` });

describe("rowAnswer", () => {
  it("reads the message of the redirect of an action", () => {
    expect(rowAnswer(redirect("/admin/firmware?ok=Entrada+borrada."))).toEqual({ ok: "Entrada borrada." });
    expect(rowAnswer(redirect("/admin/repos?estado=ignored&q=a&error=No%3B+nada"))).toEqual({ error: "No; nada" });
  });
  it.each(["/admin/login", "/admin"])("leaves the redirect to %s to be followed", (url) => expect(rowAnswer(redirect(url))).toBeNull());
  it.each([new Error("fetch failed"), null, { digest: "NEXT_NOT_FOUND" }])("takes %o as no answer", (error) => expect(rowAnswer(error)).toBeNull());
});

describe("noteHolder", () => {
  const rows = [{ key: "", label: "", rows: [{ id: "a" }, { id: "b" }, { id: "c" }] }];
  const place = (id: string) => placeOf(rows, id)!;

  it("says it in the row while it is listed", () => expect(noteHolder(["c", "b", "a"], place("b"))).toEqual({ row: "b", at: "end" }));
  it("says it at the start of the next one once gone", () => expect(noteHolder(["a", "c"], place("b"))).toEqual({ row: "c", at: "start" }));
  it("says it at the end of the previous one without a next one", () => expect(noteHolder(["a", "b"], place("c"))).toEqual({ row: "b", at: "end" }));
  it("has no row to say it in when the list is empty", () => expect(noteHolder([], place("a"))).toBeNull());
});

describe("errorField", () => {
  it("names the field an error is about", () => {
    expect(errorField("Categoría: elige una de la lista")).toBe("category");
    expect(errorField("Motivo: elige uno de la lista para ignorar.")).toBe("reason_choice");
    expect(errorField("Otro motivo: escríbelo para ignorar con «Otro».")).toBe("reason_other");
    expect(errorField("No se ha cambiado nada: el candidato ya estaba resuelto.")).toBeUndefined();
  });
});

describe("keptNotes", () => {
  const notes = [
    { row: "a", outcome: { ok: "Hecho." } },
    { row: "b", outcome: { error: "No." } },
    { row: "c", outcome: { failure: "unknown" } },
  ];
  it("never takes away a failure with another action", () => expect(keptNotes(notes).map((n) => n.row)).toEqual(["b", "c"]));
  it("takes away the note of the row acted on again", () => expect(keptNotes(notes, "b").map((n) => n.row)).toEqual(["a", "c"]));
});

describe("anchorRow", () => {
  const before = [
    { id: "a", top: -200, bottom: -100 },
    { id: "b", top: 10, bottom: 110 },
    { id: "c", top: 120, bottom: 220 },
    { id: "d", top: 900, bottom: 1000 },
  ];
  const all = new Set(["a", "b", "c", "d"]);
  it("takes the acted row when in sight", () => expect(anchorRow(before, all, 800, new Set(["c"]))).toBe("c"));
  it("takes the first one in sight otherwise", () => expect(anchorRow(before, all, 800, new Set(["a"]))).toBe("b"));
  it("skips the ones that are gone", () => expect(anchorRow(before, new Set(["a", "c"]), 800, new Set(["b"]))).toBe("c"));
  it("has none with the list out of sight", () => expect(anchorRow(before, new Set(["a", "d"]), 800, new Set())).toBeNull());
});

describe("cleanedUrl", () => {
  it("drops the outcome of an earlier visit and keeps the rest", () => {
    expect(cleanedUrl("/admin/repos", "?estado=pending&q=a&pagina=2&lote=x&ok=Hecho&error=No", "id")).toBe("/admin/repos?estado=pending&q=a&pagina=2&lote=x");
    expect(cleanedUrl("/admin/ajustes/fuentes", "?intento=1&error=No", "id")).toBe("/admin/ajustes/fuentes?intento=1");
    expect(cleanedUrl("/admin/ajustes/alertas", "?ok=Hecho", "id")).toBe("/admin/ajustes/alertas");
  });
  it("leaves a clean URL and other pages alone", () => {
    expect(cleanedUrl("/admin/repos", "?estado=held&q=a", "id")).toBeNull();
    expect(cleanedUrl("/admin/revisar/candidatos", "?ok=Hecho", "id")).toBeNull();
  });
  it("drops the form of the entry acted on", () =>
    expect(cleanedUrl("/admin/firmware", "?editar=etahen&escrito=1&nombre=x&error=No", "etahen")).toBe("/admin/firmware"));
  it("keeps the form of another entry, with the error of its rejected save", () => {
    expect(cleanedUrl("/admin/firmware", "?editar=etahen&error=No&ok=Hecho", "other")).toBe("/admin/firmware?editar=etahen&error=No");
    expect(cleanedUrl("/admin/firmware", "?nuevo=&nombre=x", "other")).toBeNull();
  });
});
