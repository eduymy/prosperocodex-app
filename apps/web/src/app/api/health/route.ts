import { getHealth } from "@/lib/get-health";
import { healthStatus } from "@/lib/health";

// SPEC014 / D3: public, minimal. Only the global status, never job names or dates.
export async function GET() {
  const health = await getHealth(); // calls connection(): not prerendered
  const status = healthStatus(health, new Date());
  return Response.json(
    { status },
    { status: status === "error" ? 503 : 200, headers: { "Cache-Control": "no-store" } },
  );
}
