"use client";

import { useEffect, useId, useRef } from "react";
import { SUGGESTION_LIST } from "./suggestion-classes";

/**
 * SPEC025 / RF1, D5 — Turns the `q` field next to it into a combobox of project names. Only this goes in the
 * first load: the behaviour and the names are fetched on the first focus. Without JavaScript the field is
 * the plain one.
 */
export function SearchSuggestions() {
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const status = statusRef.current;
    const input = list?.closest("[data-suggestions-anchor]")?.querySelector<HTMLInputElement>('input[name="q"]');
    if (!list || !status || !input) return;
    for (const [name, value] of [
      ["role", "combobox"],
      ["aria-autocomplete", "list"],
      ["aria-expanded", "false"],
      ["aria-controls", list.id],
    ]) {
      input.setAttribute(name, value);
    }
    let detach: (() => void) | undefined;
    let loading = false;
    let gone = false;
    const load = () => {
      if (loading) return;
      loading = true;
      const before = input.value;
      import("./suggestion-box").then(
        (box) => {
          if (!gone) detach = box.attachSuggestions(input, list, status, before);
        },
        () => {}, // The field works as it is.
      );
    };
    input.addEventListener("focus", load);
    // `autoFocus` comes before this effect.
    if (document.activeElement === input) load();
    return () => {
      gone = true;
      input.removeEventListener("focus", load);
      detach?.();
    };
  }, []);

  return (
    <>
      <ul ref={listRef} id={id} role="listbox" aria-label="Sugerencias de nombres" hidden className={SUGGESTION_LIST} />
      <p ref={statusRef} role="status" className="sr-only" />
    </>
  );
}
