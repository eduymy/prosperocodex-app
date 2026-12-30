import { afterEach, describe, expect, it, vi } from "vitest";
import { editorParams, isPlainClick, isRedirect, isSignedOut, rejectedParams, savedMessage, withTimeout } from "./entry-dialog";
import { applyHref, confirmHref, rejectedEditHref, rejectedEditValues, type Detected } from "./firmware";
import { fromQueue } from "./firmware-queue";

const click = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false };

describe("isPlainClick", () => {
  it("takes a plain left click", () => expect(isPlainClick(click)).toBe(true));
  it.each([{ button: 1 }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }])(
    "leaves the link alone with %o",
    (extra) => expect(isPlainClick({ ...click, ...extra })).toBe(false),
  );
});

describe("isRedirect", () => {
  it("recognizes the redirect of a server action", () => expect(isRedirect({ digest: "NEXT_REDIRECT;push;/admin;307;" })).toBe(true));
  it.each([new Error("fetch failed"), null, undefined, "NEXT_REDIRECT", { digest: 1 }])("takes %o as a failure", (error) =>
    expect(isRedirect(error)).toBe(false),
  );
});

describe("isSignedOut", () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([["opaqueredirect", true], ["basic", false]])("with a %s answer says %s", async (type, expected) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ type }));
    expect(await isSignedOut()).toBe(expected);
  });
  it("does not blame the session when there is no connection", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await isSignedOut()).toBe(false);
  });
});

describe("rejectedParams", () => {
  it("gives the form what was typed, the error and the queue", () => {
    const typed: Record<string, string> = { firmware_max: "1.00", firmware_min: "2.00", source_url: "https://example.com/a?b=1&c=2", notes: "a\nb" };
    const path = fromQueue(rejectedEditHref("tool", (name) => typed[name] ?? ""), "sin-soporte", "/admin/revisar/sin-soporte");
    const params = rejectedParams(path, "Firmware: mal.");
    expect(params).toMatchObject({ editar: "tool", escrito: "1", cola: "sin-soporte", volver: "/admin/revisar/sin-soporte", error: "Firmware: mal." });
    expect(rejectedEditValues(params)).toMatchObject(typed);
  });
});

describe("withTimeout", () => {
  afterEach(() => vi.useRealTimers());
  it("gives an answer in time", async () => expect(await withTimeout(Promise.resolve(3), 10)).toEqual({ late: false, value: 3 }));
  it("fails as the request does", async () => await expect(withTimeout(Promise.reject(new Error("offline")), 10)).rejects.toThrow("offline"));
  it("says when it is late, and the request still arrives", async () => {
    vi.useFakeTimers();
    let answer!: (value: number) => void;
    const request = new Promise<number>((resolve) => (answer = resolve));
    const first = withTimeout(request, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await first).toEqual({ late: true });
    answer(5);
    expect(await request).toBe(5);
  });
});

describe("editorParams", () => {
  it("takes the query of the link, without its anchor", () => expect(editorParams("/admin/firmware?editar=a%20b#editar")).toEqual({ editar: "a b" }));
  it("asks for a blank new entry", () => expect(editorParams("/admin/firmware?nuevo=#editar")).toEqual({ nuevo: "" }));
  it("keeps the data of a signal and the queue to go back to", () => {
    const href = fromQueue(applyHref({ entry_id: "kstuff", firmware_min: null, firmware_max: 13.6, source_url: "https://x.test/r?a=1&b=2" }), "senales", "/admin/revisar/senales?pos=1");
    expect(editorParams(href)).toEqual({
      editar: "kstuff",
      max: "13.60",
      fuente: "https://x.test/r?a=1&b=2",
      cola: "senales",
      volver: "/admin/revisar/senales?pos=1",
    });
  });
  it("keeps the proposed data of something detected", () => {
    const detected = { repo_full_name: "o/tool", name: "tool", kind: "tools", firmware_min: 7, firmware_max: null, source_url: "https://x.test/r" } as Detected;
    expect(editorParams(fromQueue(confirmHref(detected), "detectado", "/admin/revisar/detectado"))).toMatchObject({
      nuevo: "tool",
      nombre: "tool",
      tipo: "tools",
      repo: "o/tool",
      min: "7.00",
      max: "",
      cola: "detectado",
    });
  });
});

describe("savedMessage", () => {
  it("says what was done", () => {
    expect(savedMessage(false, "kstuff")).toBe("Entrada actualizada: kstuff.");
    expect(savedMessage(true, "kstuff")).toBe("Entrada creada: kstuff.");
  });
});
