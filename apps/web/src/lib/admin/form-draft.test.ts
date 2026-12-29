import { describe, expect, it } from "vitest";
import {
  checkedOf,
  decodeDraft,
  draftValues,
  encodeDraft,
  errorOf,
  fieldId,
  formKey,
  formState,
  hasError,
  valueOf,
  type Draft,
} from "./form-draft";

const form = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

const draft: Draft = { nonce: "abc", form: "search", field: "decay_floor", error: "Suelo de la antigüedad: debe ser un número", values: { decay_floor: ["x"] } };

describe("draft cookie", () => {
  it("keeps what was typed, repeated names included, without React's own fields", () => {
    expect(draftValues(form([["$ACTION_ID_1", ""], ["a", "1"], ["a", "2"], ["b", ""]]))).toEqual({ a: ["1", "2"], b: [""] });
  });

  it("round-trips and only answers to its own attempt", () => {
    const raw = encodeDraft(draft);
    expect(decodeDraft(raw, "abc")).toEqual(draft);
    expect(decodeDraft(raw, "other")).toBeNull();
    expect(decodeDraft(raw, undefined)).toBeNull();
    expect(decodeDraft(undefined, "abc")).toBeNull();
    expect(decodeDraft("not a draft", "abc")).toBeNull();
  });

  it("drops the values, not the error, when they do not fit in a cookie", () => {
    let seed = 1;
    const noise = Array.from({ length: 12_000 }, () => String.fromCharCode(33 + ((seed = (seed * 48271) % 2147483647) % 90))).join("");
    const raw = encodeDraft({ ...draft, values: { keywords: [noise] } });
    expect(raw.length).toBeLessThanOrEqual(3800);
    const read = decodeDraft(raw, "abc");
    expect(read?.values).toBeNull();
    expect(read?.field).toBe("decay_floor");
    expect(read?.error).toMatch(/^Suelo de la antigüedad.*conservar/);
  });
});

describe("form state", () => {
  const state = formState(draft, "search");

  it("applies the draft to its own form only", () => {
    expect(formState(draft, "ranking").draft).toBeNull();
    expect(valueOf(formState(draft, "ranking"), "decay_floor", 0.5)).toBe(0.5);
    expect(valueOf(state, "decay_floor", 0.5)).toBe("x");
    // A field that was not sent stays empty, it does not go back to the saved value.
    expect(valueOf(state, "other", 3)).toBe("");
    expect(errorOf(state, "decay_floor")).toMatch(/^Suelo/);
    expect(errorOf(state, "stale_warning_days")).toBeUndefined();
    expect(hasError(state, ["stale_warning_days", "decay_floor"])).toBe(true);
    expect(hasError(state, ["stale_warning_days"])).toBe(false);
  });

  it("reads checkboxes: absent means unticked", () => {
    const sent = formState({ ...draft, values: { cats: ["hen"] } }, "search");
    expect(checkedOf(sent, "enabled", true)).toBe(false);
    expect(checkedOf(sent, "cats", false)).toBe(true);
    expect(checkedOf(sent, "cats", false, "hen")).toBe(true);
    expect(checkedOf(sent, "cats", true, "store")).toBe(false);
    expect(checkedOf(formState(null, "search"), "enabled", true)).toBe(true);
  });

  it("builds keys and ids", () => {
    expect(formKey("group")).toBe("group");
    expect(formKey("group", "")).toBe("group");
    expect(formKey("group", "a-b")).toBe("group:a-b");
    expect(fieldId("alert-type:new_app", "weight")).toBe("alert-type-new_app-weight");
  });
});
