// Headless browser helper for manual UI checks (SPEC012): the system Edge driven by playwright-core,
// so no browser download is needed. Used by the agents to check keyboard, focus, contrast and widths
// against `next start`, never against production.
//
//   import { openBrowser } from "file:///C:/Dev/Proyectos/Personales/prosperocodex-app/scripts/browser.mjs";
//   const { page, close } = await openBrowser({ baseURL: "http://localhost:3400", admin: true, width: 375 });
//   await page.goto("/admin/candidatos");
//   ...
//   await close();
//
// admin: true signs in with the LOCAL admin (admin@local.test) against the local Supabase from
// apps/web/.env.local and sets the @supabase/ssr session cookie. It refuses non-local Supabase URLs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ADMIN = { email: "admin@local.test", password: "local-pass-1234" };

function readEnv() {
  const file = path.join(ROOT, "apps", "web", ".env.local");
  return Object.fromEntries(
    fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]),
  );
}

async function sessionCookies(baseURL) {
  const env = readEnv();
  const supabase = new URL(env.SUPABASE_URL);
  if (!["127.0.0.1", "localhost"].includes(supabase.hostname)) {
    throw new Error("browser.mjs only signs in against a local Supabase");
  }
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env.SUPABASE_ANON_KEY, "content-type": "application/json" },
    body: JSON.stringify(ADMIN),
  });
  const session = await res.json();
  if (!session.access_token) throw new Error(`local admin sign-in failed: HTTP ${res.status}`);
  const name = `sb-${supabase.hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const url = new URL(baseURL);
  const chunks = [];
  for (let i = 0; i * 3000 < value.length; i++) {
    chunks.push({ name: `${name}.${i}`, value: value.slice(i * 3000, (i + 1) * 3000), domain: url.hostname, path: "/" });
  }
  return chunks;
}

export async function openBrowser({ baseURL, admin = false, width = 1280, height = 800, colorScheme = "light", reducedMotion = "no-preference" } = {}) {
  if (!baseURL) throw new Error("baseURL is required, e.g. http://localhost:3400");
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({ baseURL, viewport: { width, height }, colorScheme, reducedMotion, locale: "es-ES" });
  if (admin) await context.addCookies(await sessionCookies(baseURL));
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (msg) => msg.type() === "error" && consoleErrors.push(msg.text()));
  page.on("pageerror", (err) => consoleErrors.push(String(err)));
  return { browser, context, page, consoleErrors, close: () => browser.close() };
}
