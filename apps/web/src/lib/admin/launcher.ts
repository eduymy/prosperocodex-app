/** SPEC024 / T5 — Pure logic of the ingest launcher on `/admin`: the status line and its warnings. */

export const LAUNCHER_GUIDE_URL =
  "https://github.com/eduymy/prosperocodex-app/blob/main/docs/SPEC024-lanzador-ingestas/guia-token.md";

export type LaunchResult = "no_token" | "sent" | "accepted" | "rejected" | "failed";

/** A row of `admin_ingest_launch_status()`. */
export type LaunchStatus = {
  workflow: string;
  last_launched_at: string | null;
  last_result: LaunchResult | null;
  last_http_status: number | null;
  last_message: string | null;
  last_accepted_at: string | null;
  token_configured: boolean;
  /** When the secret was created; `null` without a token. */
  token_saved_at: string | null;
};

const HOUR = 60 * 60 * 1000;
/** Answers of GitHub that a new token can fix: invalid, without permission or without access. */
const TOKEN_STATUSES = [401, 403, 404];

const INGESTS = [
  { workflow: "ingest-alerts.yml", label: "Alertas", name: "las alertas", every: "cada hora", job: "ingest-launcher-alerts", staleAfter: 2 * HOUR },
  { workflow: "ingest-github.yml", label: "GitHub", name: "la ingesta de GitHub", every: "cada 6 h", job: "ingest-launcher-github", staleAfter: 7 * HOUR },
] as const;

type Ingest = (typeof INGESTS)[number];
type Entry = { ingest: Ingest; row: LaunchStatus };

export type LauncherWarning = {
  key: string;
  /** `info` for what fixes itself. */
  tone: "warning" | "info";
  /** What happened. */
  title: string;
  /** Cause or consequence. */
  detail: string;
  /** What the administrator has to do; `null` when nothing. */
  action: string | null;
  /** Whether the token guide is linked. */
  guide: boolean;
};

export type LauncherView = {
  /** `false` when the status could not be read. */
  readable: boolean;
  /** One entry per ingest, or a single sentence about both. */
  states: string[];
  warnings: LauncherWarning[];
};

export function launchAge(from: string, now: Date): string {
  const ms = Math.max(0, now.getTime() - Date.parse(from));
  if (ms < 60_000) return "hace menos de 1 min";
  if (ms < HOUR) return `hace ${Math.floor(ms / 60_000)} min`;
  if (ms < 48 * HOUR) return `hace ${Math.floor(ms / HOUR)} h`;
  return `hace ${Math.floor(ms / (24 * HOUR))} días`;
}

function lineState(row: LaunchStatus, now: Date): string {
  const { last_result: result, last_launched_at: at } = row;
  if (!row.token_configured && (result === null || result === "no_token")) return "sin lanzar (falta el token)";
  if (result === null || at === null) return "todavía sin lanzar";
  if (result === "no_token") return "pendiente, el token guardado se usará en el próximo lanzamiento";
  const age = launchAge(at, now);
  if (result === "sent") return `enviada ${age}, esperando respuesta`;
  if (result === "rejected") return `rechazada ${age}`;
  if (result === "failed") return `falló al lanzarse ${age}`;
  return `lanzada ${age}`;
}

/** One problem per ingest, the most useful one first. */
function problem({ ingest, row }: Entry, now: Date): "no_token" | "rejected" | "stalled" | "failing" | "failed" | null {
  if (!row.token_configured) return "no_token";
  const late = (from: string | null) => from !== null && now.getTime() - Date.parse(from) > ingest.staleAfter;
  // Never launched: it counts from the moment the token was saved.
  if (late(row.last_launched_at ?? row.token_saved_at)) return "stalled";
  if (row.last_result === "rejected") return "rejected";
  // One failure fixes itself in the next launch; without an accepted one for too long, it does not.
  if (row.last_result === "failed") return late(row.last_accepted_at ?? row.token_saved_at) ? "failing" : "failed";
  return null;
}

const names = (entries: Entry[]) => (entries.length > 1 ? "las dos ingestas" : entries[0].ingest.name);

/** Entries that share the text of GitHub's answer go in one warning. */
function byMessage(entries: Entry[]): Entry[][] {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const message = e.row.last_message ?? "";
    groups.set(message, [...(groups.get(message) ?? []), e]);
  }
  return [...groups.values()];
}

function warningsFor(entries: Entry[], now: Date): LauncherWarning[] {
  const of = (kind: ReturnType<typeof problem>) => entries.filter((e) => problem(e, now) === kind);
  const warnings: LauncherWarning[] = [];
  const key = (kind: string, group: Entry[]) => `launcher-${kind}-${group[0].ingest.workflow}`;
  const message = (group: Entry[]) => group[0].row.last_message ?? "";

  const noToken = of("no_token");
  if (noToken.length > 0) {
    warnings.push({
      key: key("no-token", noToken),
      tone: "warning",
      title: "Falta el token de GitHub: Supabase no lanza ninguna ingesta.",
      detail: "Mientras tanto GitHub las ejecuta con menos frecuencia (alertas cada 6 h, GitHub una vez al día).",
      action: "Crea el token y guárdalo en Supabase Vault.",
      guide: true,
    });
  }

  for (const group of byMessage(of("rejected"))) {
    const tokenProblem = TOKEN_STATUSES.includes(group[0].row.last_http_status ?? 0);
    const fix = tokenProblem
      ? "Renueva el token; si ya lo has hecho, se usará en el próximo lanzamiento."
      : "Comprueba en GitHub, en Actions, que el workflow existe y está activo.";
    warnings.push({
      key: key("rejected", group),
      tone: "warning",
      title: `El lanzador no puede lanzar ${names(group)}.`,
      detail: tokenProblem ? message(group) : `${message(group)} No parece un problema del token.`.trim(),
      action: fix,
      guide: tokenProblem,
    });
  }

  const stalled = of("stalled");
  if (stalled.length > 0) {
    const ages = stalled.map(
      ({ ingest, row }) => `${ingest.name}, ${row.last_launched_at ? launchAge(row.last_launched_at, now) : "ninguno todavía"} (toca ${ingest.every})`,
    );
    const jobs = stalled.map((e) => e.ingest.job);
    const check = jobs.length > 1 ? `las tareas ${jobs.join(" e ")} están activas` : `la tarea ${jobs[0]} está activa`;
    warnings.push({
      key: key("stalled", stalled),
      tone: "warning",
      title: "El lanzador está parado.",
      detail: `Último lanzamiento de ${ages.join("; de ")}.`,
      action: `Comprueba en Supabase, en Integrations → Cron, que ${check} y revisa su historial.`,
      guide: false,
    });
  }

  for (const group of byMessage(of("failing"))) {
    const accepted = group.map((e) => e.row.last_accepted_at).filter((at) => at !== null).sort().at(-1);
    warnings.push({
      key: key("failing", group),
      tone: "warning",
      title: `El lanzador falla una y otra vez con ${names(group)}.`,
      detail: `${accepted ? `El último lanzamiento aceptado fue ${launchAge(accepted, now)}` : "Todavía no se ha aceptado ninguno"}. ${message(group)}`.trim(),
      action: "Comprueba si GitHub tiene una incidencia y si pg_net funciona en Supabase.",
      guide: false,
    });
  }

  for (const group of byMessage(of("failed"))) {
    warnings.push({
      key: key("failed", group),
      tone: "info",
      title: `El último lanzamiento de ${names(group)} ha fallado.`,
      detail: `${message(group)} Se reintenta solo en el siguiente lanzamiento.`.trim(),
      action: null,
      guide: false,
    });
  }
  return warnings;
}

/** `rows` is `null` when the query failed. */
export function launcherView(rows: LaunchStatus[] | null, now: Date): LauncherView {
  const entries: Entry[] = INGESTS.flatMap((ingest) => {
    const row = rows?.find((r) => r.workflow === ingest.workflow);
    return row ? [{ ingest, row }] : [];
  });
  if (entries.length < INGESTS.length) {
    return { readable: false, states: ["No se ha podido leer el estado del lanzador de ingestas."], warnings: [] };
  }
  const neverLaunched = entries.every((e) => e.row.token_configured && e.row.last_result === null);
  const states = neverLaunched
    ? ["todavía no ha lanzado ninguna"]
    : entries.map(({ ingest, row }) => `${ingest.label}: ${lineState(row, now)}`);
  return { readable: true, states, warnings: warningsFor(entries, now) };
}
