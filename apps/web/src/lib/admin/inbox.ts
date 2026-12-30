/** SPEC020 / RF2 — Pure logic of the inbox (`/admin`): which tasks and warnings are shown, and their texts. */

import { format } from "../firmware";
import { QUEUE_SLUGS, queuePath, UNSUPPORTED_SLUG, type QueueSlug, type ReturnSlug } from "./review";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const TASKS: Record<QueueSlug, { name: string; one: string; many: string; sentence: string }> = {
  candidatos: { name: "Candidatos", one: "candidato", many: "candidatos", sentence: "Decide qué repos encontrados se siguen y cuáles se ignoran." },
  detectado: {
    name: "Firmware detectado",
    one: "firmware detectado por confirmar",
    many: "firmwares detectados por confirmar",
    sentence: "Confirma, corrige o descarta el rango detectado.",
  },
  senales: {
    name: "Señales de firmware",
    one: "señal de firmware",
    many: "señales de firmware",
    sentence: "Una release declara otro rango que la matriz: decide si se aplica.",
  },
  "sin-rango": { name: "Repos sin rango", one: "repo sin rango", many: "repos sin rango", sentence: "Indica en qué firmware funciona o descártalo." },
  desfasadas: {
    name: "Entradas desfasadas",
    one: "entrada desfasada en la matriz",
    many: "entradas desfasadas en la matriz",
    sentence: "La verificación ha caducado: comprueba que sigue igual.",
  },
};

export type InboxTask = {
  slug: ReturnSlug;
  href: string;
  /** Queue name: it completes the accessible name of "Revisar". */
  name: string;
  heading: string;
  sentence: string;
  /** `null` when the queue could not be read. */
  count: number | null;
};

/**
 * Tasks in the order of RF2 (the order of the queues). Empty queues are left out; a queue that could
 * not be read stays, so it never looks like zero. `sensitive` counts the sensitive pending candidates.
 */
export function inboxTasks(counts: Record<QueueSlug, number | null>, sensitive = 0): InboxTask[] {
  return QUEUE_SLUGS.flatMap((slug) => {
    const count = counts[slug];
    if (count === 0) return [];
    const { name, one, many, sentence } = TASKS[slug];
    const base = { slug, href: queuePath(slug), name, count };
    if (count === null) return [{ ...base, heading: name, sentence: "No se ha podido leer esta cola: puede haber pendientes." }];
    const warning =
      slug === "candidatos" && sensitive > 0
        ? ` ${plural(sensitive, "es sensible", "son sensibles")}: comprueba que no ${sensitive === 1 ? "enlaza" : "enlazan"} juegos ni PKGs.`
        : "";
    return [{ ...base, heading: plural(count, one, many), sentence: sentence + warning }];
  });
}

/** Name of the SPEC029 list, with the version when it could be read. */
export const unsupportedTitle = (latest: number | null) => `No llegan al último firmware${latest === null ? "" : ` (${format(latest)})`}`;

/**
 * SPEC029 / RF3 — How many tools do not reach the latest firmware. A normal task, not a warning: left
 * out at zero, and kept when it cannot be read (the web may be published before its migration).
 */
export function unsupportedTask(count: number | null, latest: number | null): InboxTask | null {
  if (count === 0) return null;
  const base = { slug: UNSUPPORTED_SLUG, href: queuePath(UNSUPPORTED_SLUG), name: unsupportedTitle(latest), count } as const;
  if (count === null) return { ...base, heading: base.name, sentence: "No se ha podido leer esta cola: puede haber pendientes." };
  const version = latest === null ? "el último firmware" : format(latest);
  return {
    ...base,
    heading: `${plural(count, "herramienta no llega", "herramientas no llegan")} al último firmware${latest === null ? "" : ` (${format(latest)})`}`,
    sentence: `Nadie ha declarado que ${count === 1 ? "funcione" : "funcionen"} en ${version}: revisa si alguna ya lo admite.`,
  };
}

/** Errors to fix; `null` when the count could not be read. */
export type ErrorCounts = {
  /** Tracked repos with `sync_error`. */
  repos: number | null;
  /** YouTube channels with `last_error`. */
  channels: number | null;
  /** Channel requests that `youtube-sync` could not resolve. */
  requests: number | null;
  /** Catalogs with `last_error`. */
  catalogs: number | null;
};

const WARNINGS: Record<keyof ErrorCounts, { one: string; many: string; unknown: string; href: string; link: string }> = {
  repos: {
    one: "repo con error de sincronización",
    many: "repos con error de sincronización",
    unknown: "los repos",
    href: "/admin/repos?estado=seguidos",
    link: "Ver en Repos",
  },
  channels: {
    one: "canal de YouTube con error",
    many: "canales de YouTube con error",
    unknown: "los canales de YouTube",
    href: "/admin/ajustes/fuentes#canales",
    link: "Ver en Fuentes",
  },
  requests: {
    one: "canal pedido que no se ha podido resolver",
    many: "canales pedidos que no se han podido resolver",
    unknown: "los canales pendientes de resolver",
    href: "/admin/ajustes/fuentes#canales",
    link: "Ver en Fuentes",
  },
  catalogs: {
    one: "catálogo con error",
    many: "catálogos con error",
    unknown: "los catálogos",
    href: "/admin/ajustes/fuentes#catalogos",
    link: "Ver en Fuentes",
  },
};

export type InboxWarning = { key: keyof ErrorCounts; text: string; href: string; link: string; /** Completes the accessible name of the link. */ about: string };

export function inboxWarnings(errors: ErrorCounts): InboxWarning[] {
  return (Object.keys(WARNINGS) as (keyof ErrorCounts)[]).flatMap((key) => {
    const count = errors[key];
    if (count === 0) return [];
    const { one, many, unknown, href, link } = WARNINGS[key];
    const text = count === null ? `No se ha podido comprobar si hay errores en ${unknown}.` : `${plural(count, one, many)}.`;
    return [{ key, text, href, link, about: unknown }];
  });
}
