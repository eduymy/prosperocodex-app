import type { FIRMWARE_STATES } from "@/lib/admin/validation";

/** Rows of the firmware tables, as the panel reads them. */
export type Entry = {
  id: string;
  name: string;
  kind: string;
  repo_full_name: string | null;
  firmware_min: number | null;
  firmware_max: number | null;
  state: (typeof FIRMWARE_STATES)[number];
  source_url: string;
  verified_at: string;
  notes: string | null;
};
