import { describe, expect, it } from "vitest";
import { launchAge, launcherView, type LaunchStatus, type LauncherWarning } from "./launcher";

const now = new Date("2026-12-29T12:00:00Z");
const ago = (minutes: number, extraMs = 0) => new Date(now.getTime() - minutes * 60_000 - extraMs).toISOString();

const row = (workflow: string, over: Partial<LaunchStatus> = {}): LaunchStatus => ({
  workflow,
  last_launched_at: ago(20),
  last_result: "accepted",
  last_http_status: 204,
  last_message: "GitHub ha aceptado la ejecución.",
  last_accepted_at: ago(20),
  token_configured: true,
  token_saved_at: ago(60 * 24 * 30),
  ...over,
});
const view = (alerts: Partial<LaunchStatus> = {}, github: Partial<LaunchStatus> = {}) =>
  launcherView([row("ingest-alerts.yml", alerts), row("ingest-github.yml", { last_launched_at: ago(180), ...github })], now);

const full = (w: LauncherWarning) => [w.title, w.detail, w.action].filter(Boolean).join(" ");

const never: Partial<LaunchStatus> = { last_launched_at: null, last_result: null, last_message: null, last_accepted_at: null, token_saved_at: ago(10) };
const rejected: Partial<LaunchStatus> = { last_result: "rejected", last_http_status: 401, last_message: "GitHub rechaza el token." };
const failed: Partial<LaunchStatus> = { last_result: "failed", last_message: "GitHub ha devuelto un error interno." };

describe("launchAge", () => {
  it("picks the unit", () => {
    expect(launchAge(ago(0), now)).toBe("hace menos de 1 min");
    expect(launchAge(ago(59), now)).toBe("hace 59 min");
    expect(launchAge(ago(60), now)).toBe("hace 1 h");
    expect(launchAge(ago(47 * 60), now)).toBe("hace 47 h");
    expect(launchAge(ago(48 * 60), now)).toBe("hace 2 días");
  });

  it("does not go negative with a skewed clock", () => {
    expect(launchAge(ago(-5), now)).toBe("hace menos de 1 min");
  });
});

describe("launcherView", () => {
  it("shows both launches and no warnings when all is well", () => {
    expect(view()).toEqual({ readable: true, states: ["Alertas: lanzada hace 20 min", "GitHub: lanzada hace 3 h"], warnings: [] });
  });

  it("does not depend on the order of the rows", () => {
    const rows = [row("ingest-github.yml"), row("ingest-alerts.yml")];
    expect(launcherView(rows, now).states).toEqual([expect.stringMatching(/^Alertas: /), expect.stringMatching(/^GitHub: /)]);
  });

  it("says it could not be read, without warnings", () => {
    for (const rows of [null, [], [row("ingest-alerts.yml")]]) {
      expect(launcherView(rows, now)).toEqual({ readable: false, states: ["No se ha podido leer el estado del lanzador de ingestas."], warnings: [] });
    }
  });

  it("is not an error that nothing has been launched yet", () => {
    expect(view(never, never)).toEqual({ readable: true, states: ["todavía no ha lanzado ninguna"], warnings: [] });
    expect(view({}, never).states).toEqual(["Alertas: lanzada hace 20 min", "GitHub: todavía sin lanzar"]);
    expect(view({}, never).warnings).toEqual([]);
  });

  it("warns once when the token is missing, launched or not", () => {
    const noToken: Partial<LaunchStatus> = { last_result: "no_token", token_configured: false };
    for (const v of [view(noToken, noToken), view({ ...never, token_configured: false }, { ...never, token_configured: false })]) {
      expect(v.states).toEqual(["Alertas: sin lanzar (falta el token)", "GitHub: sin lanzar (falta el token)"]);
      expect(v.warnings).toHaveLength(1);
      expect(v.warnings[0]).toMatchObject({ tone: "warning", guide: true });
      expect(full(v.warnings[0])).toMatch(/^Falta el token.*alertas cada 6 h, GitHub una vez al día/);
    }
  });

  it("does not say the token is missing once it has been saved", () => {
    const v = view({ last_result: "no_token" }, { last_result: "no_token" });
    expect(v.states).toContainEqual(expect.stringContaining("Alertas: pendiente, el token guardado se usará en el próximo lanzamiento"));
    expect(v.warnings).toEqual([]);
  });

  it("does not warn while waiting for the answer", () => {
    const v = view({ last_result: "sent", last_launched_at: ago(2) });
    expect(v.states).toContainEqual(expect.stringContaining("Alertas: enviada hace 2 min, esperando respuesta"));
    expect(v.warnings).toEqual([]);
  });

  it("shows the message of a rejection and asks to renew the token", () => {
    const v = view(rejected);
    expect(v.states).toContainEqual(expect.stringContaining("Alertas: rechazada hace 20 min"));
    expect(v.warnings).toHaveLength(1);
    expect(v.warnings[0]).toMatchObject({ tone: "warning", guide: true });
    expect(full(v.warnings[0])).toBe(
      "El lanzador no puede lanzar las alertas. GitHub rechaza el token. Renueva el token; si ya lo has hecho, se usará en el próximo lanzamiento.",
    );
  });

  it("merges the same problem of both ingests, and keeps different messages apart", () => {
    const same = view(rejected, rejected).warnings;
    expect(same).toHaveLength(1);
    expect(full(same[0])).toContain("las dos ingestas");
    const different = view(rejected, { ...rejected, last_message: "GitHub no encuentra el workflow." }).warnings;
    expect(different).toHaveLength(2);
    expect(new Set(different.map((w) => w.key)).size).toBe(2);
  });

  it("treats a failure softly", () => {
    const v = view(failed);
    expect(v.states).toContainEqual(expect.stringContaining("Alertas: falló al lanzarse hace 20 min"));
    expect(v.warnings).toEqual([expect.objectContaining({ tone: "info", guide: false })]);
    expect(full(v.warnings[0])).toBe(
      "El último lanzamiento de las alertas ha fallado. GitHub ha devuelto un error interno. Se reintenta solo en el siguiente lanzamiento.",
    );
  });

  it("flags the launcher as stopped only past the threshold of each ingest", () => {
    expect(view({ last_launched_at: ago(120) }, { last_launched_at: ago(420) }).warnings).toEqual([]);
    const alerts = view({ last_launched_at: ago(120, 1) }).warnings;
    expect(alerts.map(full)).toEqual([
      "El lanzador está parado. Último lanzamiento de las alertas, hace 2 h (toca cada hora). Comprueba en Supabase, en Integrations → Cron, que la tarea ingest-launcher-alerts está activa y revisa su historial.",
    ]);
    expect(full(view({}, { last_launched_at: ago(420, 1) }).warnings[0])).toContain("la ingesta de GitHub, hace 7 h (toca cada 6 h)");
  });

  it("warns once when both are stopped", () => {
    const { warnings } = view({ last_launched_at: ago(600) }, { last_launched_at: ago(600) });
    expect(warnings).toHaveLength(1);
    expect(full(warnings[0])).toContain("las alertas, hace 10 h (toca cada hora); de la ingesta de GitHub, hace 10 h (toca cada 6 h)");
    expect(full(warnings[0])).toContain("las tareas ingest-launcher-alerts e ingest-launcher-github están activas");
  });

  it("prefers stopped over an old failure or rejection", () => {
    expect(view({ ...failed, last_launched_at: ago(600) }).warnings.map((w) => w.key)).toEqual(["launcher-stalled-ingest-alerts.yml"]);
    expect(view({ ...rejected, last_launched_at: ago(600) }).warnings.map((w) => w.key)).toEqual(["launcher-stalled-ingest-alerts.yml"]);
  });

  it("lists different problems of the two ingests", () => {
    const { warnings } = view(failed, rejected);
    expect(warnings.map((w) => w.tone)).toEqual(["warning", "info"]);
    expect(full(warnings[0])).toContain("la ingesta de GitHub");
    expect(full(warnings[1])).toContain("las alertas");
  });

  it("does not blame the token for other rejections", () => {
    const [warning] = view({ ...rejected, last_http_status: 422, last_message: "GitHub no acepta los datos de la petición." }).warnings;
    expect(warning.guide).toBe(false);
    expect(full(warning)).toContain("No parece un problema del token");
    expect(full(warning)).not.toContain("Renueva");
  });

  it("warns when a job never fires, counting from the day the token was saved", () => {
    const early = view({ ...never, token_saved_at: ago(120) }, { ...never, token_saved_at: ago(120) });
    expect(early.warnings).toEqual([]);
    const late = view({ ...never, token_saved_at: ago(121) }, { ...never, token_saved_at: ago(121) });
    expect(late.warnings.map((w) => w.key)).toEqual(["launcher-stalled-ingest-alerts.yml"]);
    expect(full(late.warnings[0])).toContain("ninguno todavía (toca cada hora)");
  });

  it("turns repeated failures into a real warning", () => {
    expect(view({ ...failed, last_accepted_at: ago(120) }).warnings.map((w) => w.tone)).toEqual(["info"]);
    const [warning] = view({ ...failed, last_accepted_at: ago(60 * 72) }).warnings;
    expect(warning.tone).toBe("warning");
    expect(full(warning)).toContain("El último lanzamiento aceptado fue hace 3 días");
    const [none] = view({ ...failed, last_accepted_at: null }).warnings;
    expect(full(none)).toContain("Todavía no se ha aceptado ninguno");
  });
});
