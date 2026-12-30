/**
 * SPEC029 / D6 — Pure logic of editing a matrix entry in a dialog over the list it comes from.
 */

/** A click that opens the dialog; with a modifier (or another button) the link works as a link. */
export const isPlainClick = (e: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }) =>
  e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !e.defaultPrevented;

/** `redirect()` of a server action called from code: the router already navigates, it is not a failure. */
export const isRedirect = (error: unknown) => String((error as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_REDIRECT");

/**
 * The form a link to the matrix page asks for: the same params the page takes from its URL, so the window and
 * the page without JS show the same one.
 */
export const editorParams = (href: string): Record<string, string> => Object.fromEntries(new URL(href, "http://local").searchParams);

/** What is said next to the row once its window has closed. */
export const savedMessage = (creates: boolean, name: string) => `Entrada ${creates ? "creada" : "actualizada"}: ${name}.`;

/** The query of the URL the matrix page would get after a rejected save: the dialog renders the form from it. */
export function rejectedParams(path: string, error: string): Record<string, string> {
  const params = new URLSearchParams(path.split("?")[1] ?? "");
  params.set("error", error);
  return Object.fromEntries(params);
}

/**
 * Without a session the proxy answers an action with the login page, so its call just fails. Asked only then:
 * `false` also when there is no connection.
 */
export async function isSignedOut(): Promise<boolean> {
  try {
    const response = await fetch("/admin", { method: "HEAD", redirect: "manual", cache: "no-store" });
    return response.type === "opaqueredirect";
  } catch {
    return false;
  }
}

/** How long the window waits for an answer before saying so and letting itself be closed. */
export const ANSWER_LIMIT_MS = 20_000;

/** The answer of `request`, or `late` if it takes longer than `ms`; the request itself goes on. */
export async function withTimeout<T>(request: Promise<T>, ms: number): Promise<{ late: true } | { late: false; value: T }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<{ late: true }>((resolve) => (timer = setTimeout(() => resolve({ late: true }), ms)));
  try {
    return await Promise.race([request.then((value) => ({ late: false as const, value })), limit]);
  } finally {
    clearTimeout(timer);
  }
}
