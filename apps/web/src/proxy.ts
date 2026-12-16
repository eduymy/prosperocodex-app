import { NextResponse, type NextRequest } from "next/server";
import { decideFirmwareRoute, NOT_FOUND_PATH } from "@/lib/firmware-route";

/**
 * SPEC004 / RF6, CA8 — Real HTTP statuses for /firmware/[version]: 308 to the canonical
 * version ("13.6" → "13.60") and 404 for anything that is not a firmware version.
 */
export function proxy(request: NextRequest) {
  const decision = decideFirmwareRoute(request.nextUrl.pathname);
  if (decision.action === "redirect") {
    return NextResponse.redirect(new URL(decision.location, request.url), 308);
  }
  if (decision.action === "not_found") {
    return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/firmware/:version",
};
