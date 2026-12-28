/**
 * Keeps the element of `location.hash` at the top (minus its `scroll-margin-top`) while the page changes.
 * It only scrolls, instantly, and never moves the focus. It gives up as soon as the user does something,
 * after a few seconds without changes, or after a hard limit.
 */
const QUIET_MS = 3000;
const LIMIT_MS = 15000;
const USER_EVENTS = ["wheel", "touchstart", "pointerdown", "mousedown", "keydown"] as const;

export function keepAnchorInView(): (() => void) | undefined {
  let id: string;
  try {
    id = decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return;
  }
  if (!id) return;

  let frame = 0;
  let quiet: ReturnType<typeof setTimeout>;
  // Routes kept hidden by the router may hold the same id: only a rendered element counts.
  const target = () => [...document.querySelectorAll(`[id="${CSS.escape(id)}"]`)].find((el) => el.getClientRects().length > 0);
  const align = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => target()?.scrollIntoView({ block: "start", behavior: "instant" }));
    clearTimeout(quiet);
    quiet = setTimeout(stop, QUIET_MS);
  };
  const mutations = new MutationObserver(align);
  const sizes = new ResizeObserver(align);
  const limit = setTimeout(stop, LIMIT_MS);

  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(quiet);
    clearTimeout(limit);
    mutations.disconnect();
    sizes.disconnect();
    for (const name of USER_EVENTS) window.removeEventListener(name, stop, true);
  }

  for (const name of USER_EVENTS) window.addEventListener(name, stop, { capture: true, passive: true });
  mutations.observe(document.body, { childList: true, subtree: true });
  sizes.observe(document.body);
  align();
  return stop;
}
