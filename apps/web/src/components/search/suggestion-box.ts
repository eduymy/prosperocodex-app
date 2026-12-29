/**
 * SPEC025 / T3 — ARIA combobox behaviour of the search field, in plain DOM. Imported on the first focus of
 * the field (`search-suggestions.tsx`), so none of this is in the first load. The field stays uncontrolled.
 */
import { countMessage, fittingSuggestions, keyAction, matchRange, openingIndex, parseNames } from "@/lib/combobox";
import { applySuggestion, suggestNames, type NameSuggestion, type ProjectName } from "@/lib/name-suggestions";
import {
  SUGGESTION_CATEGORY,
  SUGGESTION_MATCH,
  SUGGESTION_NAME,
  SUGGESTION_OPTION,
} from "./suggestion-classes";

/** One request per page load, also when it fails: the field then works as without suggestions. */
let namesRequest: Promise<ProjectName[]> | null = null;

const loadNames = () =>
  (namesRequest ??= fetch("/api/search/names")
    .then((response) => (response.ok ? response.json() : null))
    .then(parseNames)
    .catch(() => []));

function element(tag: string, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** `before` is the value the field had when it got the focus. Returns the function that undoes it all. */
export function attachSuggestions(input: HTMLInputElement, list: HTMLElement, status: HTMLElement, before: string) {
  let names: ProjectName[] = [];
  let found: NameSuggestion[] = [];
  let active = -1;
  // Typed since the last time the list was dealt with: only then it opens by itself when the names arrive.
  let typed = input.value !== before;
  const listeners = new AbortController();

  const close = () => {
    list.hidden = true;
    found = [];
    active = -1;
    typed = false;
    status.textContent = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };

  const setActive = (index: number) => {
    active = index;
    Array.from(list.children).forEach((option, i) => option.setAttribute("aria-selected", String(i === index)));
    const option = list.children[index];
    if (!option) return input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-activedescendant", option.id);
    option.scrollIntoView({ block: "nearest" });
  };

  // Where the list goes (see `suggestion-classes.ts`) and how tall it can be: the keyboard of a phone covers
  // the page without resizing it, so the list ends where the visible part does.
  const fit = () => {
    const anchor = list.parentElement;
    const segment = input.parentElement;
    if (list.hidden || !anchor || !segment) return;
    const box = anchor.getBoundingClientRect();
    const rest = box.bottom - segment.getBoundingClientRect().bottom;
    const attached = rest > 24; // More than the padding of the capsule: something sits under the segment.
    list.toggleAttribute("data-attached", attached);
    list.style.top = `${attached ? box.height - rest : box.height + 8}px`;
    list.style.minHeight = attached ? `${Math.ceil(rest)}px` : "";
    const view = window.visualViewport;
    if (!view) return;
    const room = () => view.offsetTop + view.height - list.getBoundingClientRect().top - 8;
    // Less than two options in sight: bring the field up, not under the fixed header.
    const missing = Math.min(list.scrollHeight, 100) - room();
    const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const spare = segment.getBoundingClientRect().top - view.offsetTop - header;
    if (missing > 0 && spare > 0) window.scrollBy(0, Math.min(missing, spare));
    list.style.maxHeight = `min(19rem, 40dvh, ${Math.max(88, Math.round(room()))}px)`;
  };

  const show = () => {
    const text = input.value;
    const caret = input.selectionStart ?? text.length;
    const wasOpen = !list.hidden;
    const next = fittingSuggestions(text, suggestNames(names, text, caret), input.maxLength);
    if (next.length === 0) {
      close();
      if (wasOpen) status.textContent = countMessage(0);
      return;
    }
    found = next;
    list.replaceChildren(
      ...found.map((suggestion, index) => {
        const option = element("li", SUGGESTION_OPTION);
        option.id = `${list.id}-${index}`;
        option.setAttribute("role", "option");
        const name = element("span", SUGGESTION_NAME);
        const range = matchRange(suggestion.name, text.slice(suggestion.start, caret));
        if (range) {
          const [from, to] = range;
          name.append(
            suggestion.name.slice(0, from),
            element("mark", SUGGESTION_MATCH, suggestion.name.slice(from, to)),
            suggestion.name.slice(to),
          );
        } else name.textContent = suggestion.name;
        option.append(name);
        if (suggestion.category) option.append(element("span", SUGGESTION_CATEGORY, suggestion.category));
        return option;
      }),
    );
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
    setActive(-1);
    status.textContent = countMessage(found.length);
    fit();
  };

  const choose = (suggestion: NameSuggestion | undefined) => {
    if (!suggestion) return;
    const { text, caret } = applySuggestion(input.value, suggestion);
    close();
    input.value = text;
    input.focus();
    input.setSelectionRange(caret, caret);
  };

  const { signal } = listeners;
  input.addEventListener(
    "input",
    () => {
      show();
      typed = true; // `show` closes, and resets it, while the names are not here yet.
    },
    { signal },
  );
  input.addEventListener(
    "keydown",
    (event) => {
      const action = keyAction({ open: !list.hidden, active, count: found.length }, event);
      if (!action) return;
      if (action.type === "dismiss") return close();
      if (action.type === "open") {
        show();
        // Nothing to open: the arrows still move the caret.
        if (list.hidden) return;
        setActive(openingIndex(action.active, found.length));
      }
      // Also keeps Escape from emptying a `type="search"` field while the list is open.
      event.preventDefault();
      if (action.type === "close") close();
      else if (action.type === "choose") choose(found[active]);
      else if (action.type === "move") setActive(action.active);
    },
    { signal },
  );
  input.addEventListener("click", close, { signal });
  input.addEventListener("blur", close, { signal });
  input.form?.addEventListener("submit", close, { signal });
  window.addEventListener("popstate", close, { signal });
  window.visualViewport?.addEventListener("resize", fit, { signal });
  // The field keeps the focus (and the phone its keyboard) while an option is pressed or the list scrolled.
  list.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
  list.addEventListener(
    "click",
    (event) => {
      const option = (event.target as Element).closest('[role="option"]');
      if (option) choose(found[Array.prototype.indexOf.call(list.children, option)]);
    },
    { signal },
  );

  void loadNames().then((loaded) => {
    if (signal.aborted) return;
    names = loaded;
    if (typed && document.activeElement === input) show();
  });

  return () => {
    close();
    list.replaceChildren();
    listeners.abort();
  };
}
