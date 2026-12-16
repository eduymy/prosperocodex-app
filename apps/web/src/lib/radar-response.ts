import { buildRadar, normalizeVersion, type Radar } from "./radar";
import type { RadarData } from "./get-radar";

export type RadarResponse =
  | {
      status: 200;
      body: Pick<Radar, "fw" | "latestFirmware" | "staleAfterDays" | "patched" | "signals"> & {
        items: Radar["groups"][number]["items"];
      };
    }
  | { status: 400 | 503; body: { error: string } };

/** SPEC004 / RF7 — Contract of GET /api/firmware, independent of Next for unit tests. */
export async function radarResponse(
  fwParam: string | null,
  load: (fw: string) => Promise<RadarData>,
): Promise<RadarResponse> {
  const fw = normalizeVersion(fwParam);
  if (fw === null) return { status: 400, body: { error: "versión de firmware no válida" } };

  const data = await load(fw);
  if (!data.ok || data.info === null) {
    return { status: 503, body: { error: "radar no disponible" } };
  }

  const radar = buildRadar(fw, data.info, data.entries, data.signals);
  return {
    status: 200,
    body: {
      fw: radar.fw,
      latestFirmware: radar.latestFirmware,
      staleAfterDays: radar.staleAfterDays,
      items: radar.groups.flatMap((g) => g.items),
      patched: radar.patched,
      signals: radar.signals,
    },
  };
}
