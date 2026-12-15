import { getHealth } from "@/lib/get-health";

export async function GET() {
  const health = await getHealth();
  return Response.json(health, { status: health.db === "ok" ? 200 : 503 });
}
