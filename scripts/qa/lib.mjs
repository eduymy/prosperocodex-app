// Shared helpers of the qa scripts. Everything here is LOCAL only: the database is reached through the
// local Supabase container and the web through localhost. See README.md.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { openBrowser } from "../browser.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const WEB = path.join(ROOT, "apps", "web");
export const DEFAULT_PORT = "3460";
const CONTAINER = "supabase_db_prosperocodex-app";
const DOCKER_DIR = path.join(os.homedir(), "AppData", "Local", "Programs", "DockerDesktop", "resources", "bin");

/** Folder for logs, pids and counters of the scripts (never inside the repo). */
export const STATE = path.join(os.tmpdir(), "prospero-qa");
fs.mkdirSync(STATE, { recursive: true });

export function fail(message) {
  console.error(message);
  process.exit(1);
}

export function args(options, allowPositionals = true) {
  try {
    return parseArgs({ options, allowPositionals });
  } catch (error) {
    return fail(error.message);
  }
}

/** Runs SQL in the local database and returns the output of psql, one row per line and `|` between columns. */
export function sql(text) {
  const env = { ...process.env, PATH: `${process.env.PATH}${path.delimiter}${DOCKER_DIR}` };
  try {
    return execFileSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-Atq", "-v", "ON_ERROR_STOP=1"], { env, input: text, stdio: "pipe" })
      .toString()
      .trim();
  } catch (error) {
    throw new Error(`local psql failed: ${error.stderr?.toString().trim() || error.message}`);
  }
}

/** `spec024-qa`: own prefix of each agent, so nobody deletes the data of another one. */
export function checkPrefix(prefix) {
  if (!/^spec\d{3}-[a-z0-9]+$/.test(prefix ?? "")) fail('--prefix must look like "spec024-qa"');
  return prefix;
}

export function port(value = DEFAULT_PORT) {
  if (!/^\d{4,5}$/.test(value) || value === "3100" || value === "3101") fail(`port ${value} is not allowed`);
  return value;
}

/** Routes are written without the leading slash ("firmware/13.60", "." for the home): Git Bash rewrites "/firmware". */
export function route(value) {
  if (/^[A-Za-z]:/.test(value)) fail(`Git Bash rewrote the route "${value}": write it without the leading slash`);
  return value === "." ? "/" : `/${value.replace(/^\/+/, "")}`;
}

/** Browser of `scripts/browser.mjs` on the local server; `admin: true` signs in with the local admin. */
export const open = (options = {}) => openBrowser({ baseURL: `http://localhost:${port(options.port)}`, ...options });

/** Loads a page and waits for its content, never for `networkidle` (the prefetches may not reach it). */
export async function go(page, url) {
  const response = await page.goto(url, { waitUntil: "load" });
  await page.locator("main:visible h1:visible").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  return response;
}

/** After a client navigation the previous page stays hidden in the DOM: always take the visible one. */
export const main = (page) => page.locator("main:visible").first();
export const text = async (page) => (await main(page).innerText()).replace(/\n+/g, " | ");

/** Layout shifts of a context: call it before the first navigation and read `window.__cls`. */
export const trackCls = (context) =>
  context.addInitScript(() => {
    window.__cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__cls += entry.value;
    }).observe({ type: "layout-shift", buffered: true });
  });

/** Runs `job` over `items`, a few at a time. */
export async function pool(items, size, job) {
  const queue = [...items.entries()];
  const results = [];
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await job(next[1]);
    }),
  );
  return results;
}
