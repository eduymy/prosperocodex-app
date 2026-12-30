import { cleanedUrl } from "./row-result";

/** A request the router has dropped never settles: it stops counting after this long. */
const FORGET_MS = 60_000;

let inFlight = 0;

/** A plain form being sent (a batch, a new channel) says so in its `SubmitButton`. */
const plainFormInFlight = () => document.querySelector('button[type="submit"][aria-busy="true"]') !== null;

/**
 * SPEC031 — Called before sending an action that stays on the page: the answer draws the page of the URL it
 * was sent from. The router takes a `replaceState` as its own URL, without moving or navigating. The `#…` goes
 * too, or the page would jump to it again.
 *
 * Not with another one still in flight: the router treats the new URL as a navigation and drops the action it
 * is waiting for, whose answer would never arrive: the report of a batch, or why a form was rejected.
 * Returns what to call once the answer is here.
 */
export function dropStaleParams(acted: string): () => void {
  const url = inFlight === 0 && !plainFormInFlight() ? cleanedUrl(window.location.pathname, window.location.search, acted) : null;
  if (url !== null) window.history.replaceState(null, "", url);
  inFlight += 1;
  let counted = true;
  const done = () => {
    if (!counted) return;
    counted = false;
    inFlight -= 1;
  };
  setTimeout(done, FORGET_MS);
  return done;
}
