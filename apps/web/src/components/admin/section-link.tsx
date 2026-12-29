"use client";

import type { ComponentProps, MouseEvent } from "react";

/**
 * In-page index link (SPEC022 / RF7). The native `#id` jump keeps the scroll and the focus behaviour, but its
 * history entry has no state, so going back to it would change the URL and not the page. Right after the jump
 * the router state of the current entry is copied to the new one.
 * It waits for `hashchange` because the jump may come after a `setTimeout(0)`; a second click on the same hash
 * fires no `hashchange` but still leaves the entry without state, so that case uses a short timeout.
 */
export function SectionLink({ href, ...props }: Omit<ComponentProps<"a">, "href" | "onClick"> & { href: `#${string}` }) {
  function keepState(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const state: unknown = history.state;
    // Never overwrite a state, nor an entry reached by navigating somewhere else.
    const restore = () => {
      if (location.hash === href && history.state === null) history.replaceState(state, "", location.href);
    };
    if (location.hash !== href) window.addEventListener("hashchange", restore, { once: true });
    else setTimeout(restore, 100);
  }

  return <a {...props} href={href} onClick={keepState} />;
}
