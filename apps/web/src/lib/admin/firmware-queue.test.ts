import { describe, expect, it } from "vitest";
import { applyHref, confirmHref, type Detected } from "./firmware";
import {
  backToQueue,
  canUndoEntry,
  confirmedMessage,
  appliedMessage,
  detectedEntryFields,
  detectedFingerprint,
  editSignalsWarning,
  reverifyBlocked,
  appliedReason,
  applyResultMessage,
  editFingerprint,
  newerSignal,
  pendingSignalsText,
  returnItem,
  entryFingerprint,
  fieldsForm,
  fromQueue,
  isMoreFieldsError,
  signalEntryFields,
  signalFingerprint,
  unseenHiddenSignals,
  type MatrixRow,
} from "./firmware-queue";
import { UNDO_WINDOW_MS } from "./review";
import { parseFirmwareEntry } from "./validation";

const TODAY = "2026-12-28";
const KINDS = ["exploit", "hen", "payload", "emuladores"];

const detected: Detected = {
  repo_full_name: "Owner/My_HEN",
  name: "My_HEN",
  kind: "hen",
  firmware_min: 7,
  firmware_max: 13.6,
  source_url: "https://github.com/Owner/My_HEN/releases/tag/v1",
  published_at: "2026-12-01T00:00:00+00:00",
  firmware_source: null,
  document_id: "3f2b1c9e-1111-4222-8333-444455556666",
  origin: "release",
  kind_label: "HEN",
  kind_order: 2,
  latest_release_tag: "v1",
  latest_release_at: "2026-12-01T00:00:00+00:00",
  from_latest_release: true,
};

const entry: MatrixRow = {
  id: "kstuff",
  name: "kstuff",
  kind: "payload",
  repo_full_name: "Owner/kstuff",
  firmware_min: 3,
  firmware_max: 10.01,
  state: "partial",
  source_url: "https://example.com/old",
  verified_at: "2026-11-01",
  notes: "nota",
};

const params = (href: string) => new URL(href, "http://local").searchParams;

describe("detectedEntryFields", () => {
  it("saves what the prefilled form would save untouched", () => {
    const fields = detectedEntryFields(detected, [], TODAY);
    const prefill = params(confirmHref(detected, []));
    expect([fields.id, fields.name, fields.kind, fields.repo_full_name, fields.source_url, fields.firmware_min, fields.firmware_max]).toEqual(
      ["nuevo", "nombre", "tipo", "repo", "fuente", "min", "max"].map((p) => prefill.get(p)),
    );
    expect(parseFirmwareEntry(fieldsForm(fields), TODAY, KINDS)).toEqual({
      ok: true,
      value: {
        id: "my-hen",
        name: "My_HEN",
        kind: "hen",
        repo_full_name: "Owner/My_HEN",
        firmware_min: 7,
        firmware_max: 13.6,
        state: "works",
        source_url: detected.source_url,
        verified_at: TODAY,
        notes: null,
      },
    });
  });
  it("adds the owner when the identifier is taken and keeps an open maximum", () => {
    const fields = detectedEntryFields({ ...detected, firmware_max: null }, ["my-hen"], TODAY);
    expect(fields.id).toBe("owner-my-hen");
    expect(fields.firmware_max).toBe("");
  });
  it('saves an "up to" range as shown, without a minimum', () => {
    const upTo: Detected = { ...detected, kind: "emuladores", firmware_min: null, firmware_max: 13.6 };
    const fields = detectedEntryFields(upTo, [], TODAY);
    expect(params(confirmHref(upTo)).get("min")).toBe("");
    expect(params(confirmHref(upTo)).get("max")).toBe("13.60");
    expect(parseFirmwareEntry(fieldsForm(fields), TODAY, KINDS)).toMatchObject({ ok: true, value: { kind: "emuladores", firmware_min: null, firmware_max: 13.6 } });
    expect(confirmedMessage("x", null, 13.6)).toBe("Confirmado: x (hasta 13.60).");
  });
  it("is not valid without a range, and points at the repo page", () => {
    const fields = detectedEntryFields({ ...detected, firmware_min: null, firmware_max: null, source_url: null, origin: "none" }, [], TODAY);
    expect(fields.source_url).toBe("https://github.com/Owner/My_HEN");
    expect(parseFirmwareEntry(fieldsForm(fields), TODAY, KINDS).ok).toBe(false);
  });
});

describe("signalEntryFields", () => {
  const signal = { entry_id: "kstuff", firmware_min: 4, firmware_max: null, source_url: "https://github.com/Owner/kstuff/releases/tag/v2" };
  const ends = (f: { firmware_min: string; firmware_max: string }) => [f.firmware_min, f.firmware_max];
  it("widens the range, changes source and date and keeps the rest", () => {
    const fields = signalEntryFields(entry, signal, TODAY);
    expect(fields.source_url).toBe(params(applyHref(signal)).get("fuente"));
    expect(ends(fields)).toEqual(["3.00", ""]);
    expect(fields).toMatchObject({ id: "kstuff", name: "kstuff", state: "partial", notes: "nota", verified_at: TODAY });
  });
  it("never takes a firmware away (CA3)", () => {
    const fields = signalEntryFields({ ...entry, firmware_min: 13.6, firmware_max: 14.42 }, { ...signal, firmware_min: 14, firmware_max: 14.6 }, TODAY);
    expect(ends(fields)).toEqual(["13.60", "14.60"]);
    expect(parseFirmwareEntry(fieldsForm(fields), TODAY, KINDS).ok).toBe(true);
  });
  it("keeps the current source when the one of the signal is not https", () => {
    const fields = signalEntryFields(entry, { firmware_min: null, firmware_max: 11, source_url: "http://example.com/x" }, TODAY);
    expect(ends(fields)).toEqual(["", "11.00"]);
    expect(fields.source_url).toBe(entry.source_url);
  });
  it("can be saved when the result covers every firmware", () => {
    const fields = signalEntryFields({ ...entry, firmware_min: null, firmware_max: 13.6 }, { ...signal, firmware_min: 13.6 }, TODAY);
    expect(ends(fields)).toEqual(["1.00", ""]);
    expect(parseFirmwareEntry(fieldsForm(fields), TODAY, KINDS).ok).toBe(true);
  });
  it("leaves the range as it is when there is a gap", () => {
    const fields = signalEntryFields(entry, { ...signal, firmware_min: 13, firmware_max: 14 }, TODAY);
    expect(ends(fields)).toEqual(["3.00", "10.01"]);
  });
});

describe("fingerprints", () => {
  it("change with the range, the source and the identifier", () => {
    const base = detectedFingerprint(detected, "my-hen");
    expect(detectedFingerprint({ ...detected }, "my-hen")).toBe(base);
    for (const change of [{ firmware_min: 8 }, { firmware_max: null }, { document_id: null }, { source_url: "https://x.test" }]) {
      expect(detectedFingerprint({ ...detected, ...change }, "my-hen")).not.toBe(base);
    }
    expect(detectedFingerprint(detected, "owner-my-hen")).not.toBe(base);
  });
  it("cover the signal and the current entry", () => {
    const signal = { source_url: "https://x.test", firmware_min: 4, firmware_max: null };
    const base = signalFingerprint(entry, signal);
    expect(signalFingerprint({ ...entry, firmware_max: 11 }, signal)).not.toBe(base);
    expect(signalFingerprint(entry, { ...signal, firmware_min: 5 })).not.toBe(base);
    expect(entryFingerprint({ ...entry, verified_at: TODAY })).not.toBe(entryFingerprint(entry));
  });
});

describe("canUndoEntry", () => {
  const at = "2026-12-28T10:00:00.123456+00:00";
  const row = { repo_full_name: "Owner/My_HEN", updated_at: at };
  const change = { action: "insert", user_id: "u1", at };
  const context = { userId: "u1", repo: "owner/my_hen", now: Date.parse(at) + 1000 };
  it("allows the recent, untouched creation", () => expect(canUndoEntry(row, change, context)).toBe(true));
  it("refuses anything else", () => {
    expect(canUndoEntry(null, change, context)).toBe(false);
    expect(canUndoEntry(row, null, context)).toBe(false);
    expect(canUndoEntry({ ...row, updated_at: "2026-12-28T10:05:00+00:00" }, change, context)).toBe(false);
    expect(canUndoEntry(row, { ...change, action: "update" }, context)).toBe(false);
    expect(canUndoEntry(row, { ...change, user_id: "u2" }, context)).toBe(false);
    expect(canUndoEntry(row, change, { ...context, repo: "other/repo" })).toBe(false);
    expect(canUndoEntry(row, change, { ...context, now: Date.parse(at) + UNDO_WINDOW_MS + 1000 })).toBe(false);
  });
});

describe("messages and links", () => {
  it("names what was saved", () => {
    expect(confirmedMessage("x", 7, null)).toBe("Confirmado: x (7.00 en adelante).");
    expect(appliedMessage("x", 7, 13.6)).toBe("Señal aplicada: x queda en 7.00 – 13.60.");
  });
  it("opens the folded fields only for their errors", () => {
    for (const e of ["Identificador: …", "Nombre: …", "Fecha de verificación: no puede ser futura.", "Identificador: ya existe una entrada con ese identificador en la matriz."]) {
      expect(isMoreFieldsError(e)).toBe(true);
    }
    for (const e of ["Firmware mínimo: …", "Fuente: …", "Estado: …", null]) expect(isMoreFieldsError(e)).toBe(false);
  });
  it("marks the form link with the queue and only returns to it", () => {
    const href = fromQueue("/admin/firmware?editar=x#editar", "senales", "/admin/revisar/senales?pos=1");
    expect(href.endsWith("#editar")).toBe(true);
    expect(params(href).get("cola")).toBe("senales");
    expect(params(href).get("volver")).toBe("/admin/revisar/senales?pos=1");
    expect(backToQueue("senales", "https://evil.test")).toBe("/admin/revisar/senales");
    expect(backToQueue("senales", "/admin/revisar/senales?pos=1")).toBe("/admin/revisar/senales?pos=1");
  });
});

describe("pending signals", () => {
  const s = (entry_id: string, published_at: string) => ({ entry_id, published_at });
  const all = [s("a", "2026-12-01"), s("a", "2026-12-20"), s("a", "2026-12-10"), s("b", "2026-12-28")];
  it("finds the newest one of the same entry", () => {
    expect(newerSignal(all[0], all)).toBe(all[1]);
    expect(newerSignal(all[2], all)).toBe(all[1]);
    expect(newerSignal(all[1], all)).toBeNull();
    expect(newerSignal(all[3], all)).toBeNull();
  });
  it("words what applying closed", () => {
    expect(applyResultMessage("Ok.", { closedOlder: 0, stillPending: false })).toBe("Ok.");
    expect(applyResultMessage("Ok.", { closedOlder: 2, stillPending: false })).toBe("Ok. Se han cerrado también 2 señales anteriores.");
    expect(applyResultMessage("Ok.", { closedOlder: 0, stillPending: true })).toContain("sigue pendiente");
    expect(applyResultMessage("Ok.", { closedOlder: 1, stillPending: null })).toContain("No se ha podido comprobar");
    expect(appliedReason("2026-12-28")).toBe("Aplicada a la matriz (28-12-2026)");
    expect(pendingSignalsText(1)).toBe("Tiene 1 señal pendiente");
  });
});

describe("warning of the edit form", () => {
  const signal = (source_url: string, published_at: string) => ({ entry_id: "kstuff", source_url, published_at });
  const signals = [signal("https://x.test/2", "2026-12-28T09:00:00+00:00"), signal("https://x.test/1", "2026-12-10T12:00:00+00:00")];
  it("says nothing without pending signals", () => {
    expect(editSignalsWarning([], TODAY)).toBeNull();
    expect(editSignalsWarning([signals[1]], TODAY, signals[1].source_url)).toBeNull();
  });
  it("counts what the date of the form would hide and links the newest", () => {
    const warning = editSignalsWarning(signals, TODAY)!;
    expect(warning.text).toContain("(28-12-2026, en «Más campos»), 1 señal pendiente dejará de verse");
    expect(warning.newest).toBe(signals[0]);
    expect(warning.link).toBe("Revisa antes la señal más reciente");
    expect(editSignalsWarning(signals, "2026-12-29")!.text).toContain("2 señales pendientes dejarán de verse");
  });
  it("is conditional when the old date hides nothing", () => {
    expect(editSignalsWarning(signals, "2026-12-01")!.text).toMatch(/^Tiene 2 señales pendientes\. Cada una dejará de verse si guardas/);
    expect(editSignalsWarning([signals[1]], "2026-12-10")!.text).toMatch(/^Tiene 1 señal pendiente\. Dejará de verse si/);
  });
  it("does not count the signal being applied", () => {
    const warning = editSignalsWarning(signals, "2026-12-29", signals[0].source_url)!;
    expect(warning.text).toContain("1 señal pendiente dejará de verse");
    expect(warning.newest).toBe(signals[1]);
    expect(warning.link).toBe("Ver la otra señal pendiente");
  });
  it("finds the ones a save would hide without having shown them", () => {
    const all = signals.map((s) => s.source_url);
    expect(unseenHiddenSignals(signals, all, "2026-12-29")).toEqual([]);
    expect(unseenHiddenSignals(signals, [all[1]], "2026-12-29")).toEqual([signals[0]]);
    // An old date hides nothing, so there is nothing to stop.
    expect(unseenHiddenSignals(signals, [], "2026-12-01")).toEqual([]);
    expect(unseenHiddenSignals([{ source_url: "https://x", published_at: null }], [], "2026-12-29")).toEqual([]);
  });
  it("words why it cannot be reverified", () => {
    expect(reverifyBlocked(1)).toBe("Tiene 1 señal pendiente: revísala antes de reverificar. No se ha guardado nada.");
    expect(reverifyBlocked(3)).toBe("Tiene 3 señales pendientes: revísalas antes de reverificar. No se ha guardado nada.");
  });
});

describe("editing from a queue", () => {
  it("notices any change of the entry", () => {
    const base = editFingerprint(entry);
    expect(editFingerprint({ ...entry })).toBe(base);
    for (const change of [{ notes: "otra" }, { name: "x" }, { repo_full_name: null }, { verified_at: TODAY }]) {
      expect(editFingerprint({ ...entry, ...change })).not.toBe(base);
    }
  });
  it("reads the item of the queue", () => {
    expect(returnItem("/admin/revisar/detectado?pos=0&item=o%2Fr")).toBe("o/r");
    expect(returnItem("/admin/revisar/detectado?pos=0")).toBeNull();
  });
});
