/** SPEC006 / RF1–RF2 — Pure access decisions for `/admin` (shared by the proxy and tests). */

export const LOGIN_PATH = "/admin/login";

/** `next` after login: only internal `/admin…` paths (no open redirects). */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/admin")) return "/admin";
  if (next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f]/.test(next)) return "/admin";
  try {
    const url = new URL(next, "http://local");
    if (url.origin !== "http://local" || !url.pathname.startsWith("/admin")) return "/admin";
    if (url.pathname === LOGIN_PATH) return "/admin";
    return url.pathname + url.search;
  } catch {
    return "/admin";
  }
}

export type ProxyDecision = { action: "next" } | { action: "redirect"; location: string };

/**
 * Before rendering: without a session every `/admin` page except the login redirects (307) to
 * the login with `next`; with one, the login page sends the user on to the panel. Whether the
 * user is an admin is checked by the pages and, for writes, by the database (RLS).
 */
export function decideAdminRoute(pathname: string, search: string, hasUser: boolean): ProxyDecision {
  if (!pathname.startsWith("/admin")) return { action: "next" };
  const isLogin = pathname === LOGIN_PATH;
  if (!hasUser && !isLogin) {
    return { action: "redirect", location: `${LOGIN_PATH}?next=${encodeURIComponent(pathname + search)}` };
  }
  if (hasUser && isLogin) {
    return { action: "redirect", location: safeNext(new URLSearchParams(search).get("next")) };
  }
  return { action: "next" };
}

export type AdminAccess =
  | { status: "anonymous" }
  | { status: "forbidden"; email: string }
  | { status: "admin"; email: string; id: string };
