import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { decideAdminRoute } from "@/lib/admin/access";
import { isUnknownReviewPath } from "@/lib/admin/review";
import { decideFirmwareRoute, NOT_FOUND_PATH } from "@/lib/firmware-route";

/**
 * SPEC004 / RF6, CA8 — Real HTTP statuses for /firmware/[version]: 308 to the canonical
 * version ("13.6" → "13.60") and 404 for anything that is not a firmware version.
 */
function firmware(request: NextRequest) {
  const decision = decideFirmwareRoute(request.nextUrl.pathname);
  if (decision.action === "redirect") {
    return NextResponse.redirect(new URL(decision.location, request.url), 308);
  }
  if (decision.action === "not_found") {
    return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  }
  return NextResponse.next();
}

/**
 * SPEC006 / RF1 — Refreshes the Supabase session on every /admin request and decides, before
 * rendering, the 307 to the login (pages are served from a prerendered shell, so a redirect
 * decided while streaming would arrive as 200).
 */
async function admin(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });
  const { data } = await supabase.auth.getUser();

  const decision = decideAdminRoute(request.nextUrl.pathname, request.nextUrl.search, data.user !== null);
  if (decision.action === "redirect") {
    const redirect = NextResponse.redirect(new URL(decision.location, request.url), 307);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set("Cache-Control", "private, no-store");
    return redirect;
  }
  // SPEC020 / RF3 — An unknown review queue is a real 404, for the same reason.
  if (isUnknownReviewPath(request.nextUrl.pathname)) {
    const missing = NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
    for (const cookie of response.cookies.getAll()) missing.cookies.set(cookie);
    response = missing;
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function proxy(request: NextRequest) {
  return request.nextUrl.pathname.startsWith("/admin") ? admin(request) : firmware(request);
}

export const config = {
  matcher: ["/firmware/:version", "/admin", "/admin/:path*"],
};
