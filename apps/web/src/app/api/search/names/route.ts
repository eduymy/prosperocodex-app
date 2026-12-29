import { getSearchNames } from "@/lib/get-search-names";
import { searchNamesResponse } from "@/lib/search-names";

/** SPEC025 / D1, D2 — `{ names: [{ name, category? }] }`, downloaded once by the search field. */
export async function GET() {
  const { status, body, headers } = await searchNamesResponse(getSearchNames);
  return Response.json(body, { status, headers });
}
