import { describe, expect, it } from "vitest";
import { inboxTasks, inboxWarnings, unsupportedTask } from "./inbox";

const none = { candidatos: 0, detectado: 0, senales: 0, "sin-rango": 0, desfasadas: 0 };

describe("unsupportedTask", () => {
  it("is left out at zero", () => {
    expect(unsupportedTask(0, 14.42)).toBeNull();
  });

  it("counts what does not reach the latest firmware", () => {
    expect(unsupportedTask(25, 14.42)).toMatchObject({ href: "/admin/revisar/sin-soporte", heading: "25 herramientas no llegan al último firmware (14.42)" });
    expect(unsupportedTask(1, 14.4)?.heading).toBe("1 herramienta no llega al último firmware (14.40)");
  });

  it("is kept when it cannot be read", () => {
    expect(unsupportedTask(null, null)).toMatchObject({ count: null, heading: "No llegan al último firmware", sentence: expect.stringContaining("No se ha podido leer") });
  });
});

describe("inboxTasks", () => {
  it("is empty when nothing is pending", () => {
    expect(inboxTasks(none)).toEqual([]);
  });

  it("follows the order of RF2 and links each queue", () => {
    const tasks = inboxTasks({ desfasadas: 1, "sin-rango": 2, senales: 3, detectado: 4, candidatos: 5 });
    expect(tasks.map((t) => [t.href, t.count])).toEqual([
      ["/admin/revisar/candidatos", 5],
      ["/admin/revisar/detectado", 4],
      ["/admin/revisar/senales", 3],
      ["/admin/revisar/sin-rango", 2],
      ["/admin/revisar/desfasadas", 1],
    ]);
  });

  it("leaves out the queues at zero", () => {
    expect(inboxTasks({ ...none, senales: 2 }).map((t) => t.slug)).toEqual(["senales"]);
  });

  it("uses singular and plural", () => {
    expect(inboxTasks({ ...none, candidatos: 1 })[0].heading).toBe("1 candidato");
    expect(inboxTasks({ ...none, candidatos: 2 })[0].heading).toBe("2 candidatos");
    expect(inboxTasks({ ...none, desfasadas: 1 })[0].heading).toBe("1 entrada desfasada en la matriz");
    expect(inboxTasks({ ...none, senales: 3 })[0].heading).toBe("3 señales de firmware");
  });

  it("says how many candidates are sensitive, only when there are", () => {
    expect(inboxTasks({ ...none, candidatos: 3 }, 0)[0].sentence).not.toContain("sensible");
    expect(inboxTasks({ ...none, candidatos: 3 }, 1)[0].sentence).toContain("1 es sensible: comprueba que no enlaza ");
    expect(inboxTasks({ ...none, candidatos: 3 }, 2)[0].sentence).toContain("2 son sensibles: comprueba que no enlazan ");
  });

  it("keeps a queue that could not be read, without a number", () => {
    const [task, ...rest] = inboxTasks({ ...none, detectado: null });
    expect(rest).toEqual([]);
    expect(task).toMatchObject({ slug: "detectado", count: null, heading: "Firmware detectado" });
    expect(task.sentence).toMatch(/^No se ha podido leer/);
  });
});

describe("inboxWarnings", () => {
  const ok = { repos: 0, channels: 0, requests: 0, catalogs: 0 };

  it("is empty without errors", () => {
    expect(inboxWarnings(ok)).toEqual([]);
  });

  it("links each error to where it is fixed, with plurals", () => {
    expect(inboxWarnings({ repos: 1, channels: 2, requests: 1, catalogs: 3 }).map((w) => [w.text, w.href])).toEqual([
      ["1 repo con error de sincronización.", "/admin/repos?estado=seguidos"],
      ["2 canales de YouTube con error.", "/admin/ajustes/fuentes#canales"],
      ["1 canal pedido que no se ha podido resolver.", "/admin/ajustes/fuentes#canales"],
      ["3 catálogos con error.", "/admin/ajustes/fuentes#catalogos"],
    ]);
  });

  it("says when a count could not be read", () => {
    expect(inboxWarnings({ ...ok, catalogs: null }).map((w) => w.text)).toEqual(["No se ha podido comprobar si hay errores en los catálogos."]);
  });
});
