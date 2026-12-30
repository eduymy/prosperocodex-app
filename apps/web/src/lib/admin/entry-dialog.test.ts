import { afterEach, describe, expect, it, vi } from "vitest";
import { isPlainClick, isRedirect, isSignedOut, rejectedParams, withTimeout } from "./entry-dialog";
import { rejectedEditHref, rejectedEditValues } from "./firmware";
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
