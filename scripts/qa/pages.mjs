// Every page at several widths and themes: overflow, layout shifts, contrast, repeated ids and console errors.
//   node scripts/qa/pages.mjs firmware "firmware?fw=13.60" [--widths 320,375,1280] [--themes light,dark]
//     [--admin] [--nojs] [--open] [--shots <folder>] [--port 3460]
// --nojs also loads each page without JavaScript and lists its visible headings. --open unfolds every <details>.
import fs from "node:fs";
import path from "node:path";
import { args, fail, go, open, pool, route, trackCls } from "./lib.mjs";

const { values, positionals } = args({
  widths: { type: "string", default: "320,375,1280" },
  themes: { type: "string", default: "light,dark" },
  admin: { type: "boolean" },
  nojs: { type: "boolean" },
  open: { type: "boolean" },
  shots: { type: "string" },
  port: { type: "string" },
});
if (!positionals.length) fail('Say which pages: node scripts/qa/pages.mjs firmware "firmware?fw=13.60"');
if (values.shots) fs.mkdirSync(values.shots, { recursive: true });

const browser = await open({ port: values.port, admin: values.admin });
const baseURL = `http://localhost:${values.port ?? "3460"}`;
const cookies = await browser.context.cookies();
const newContext = async (options) => {
  const context = await browser.browser.newContext({ baseURL, locale: "es-ES", ...options });
  await context.addCookies(cookies);
  return context;
};
const shot = (page, name) =>
  values.shots && page.screenshot({ path: path.join(values.shots, `${name.replace(/[^\w.-]+/g, "_")}.png`), fullPage: true });

/** Runs in the page. Contrast of the visible text against the backgrounds behind it (images are not measured). */
function audit() {
  const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const paint = (colors) => {
    cv.fillStyle = "#fff";
    cv.fillRect(0, 0, 1, 1);
    for (const color of colors) {
      cv.fillStyle = color;
      cv.fillRect(0, 0, 1, 1);
    }
    const [r, g, b] = [...cv.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const low = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || el.closest("svg, option, :disabled, [aria-disabled=true]")) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").trim();
    const box = el.getBoundingClientRect();
    if (!own || box.width <= 1 || box.height <= 1) continue;
    const backgrounds = [];
    for (let e = el; e; e = e.parentElement) {
      backgrounds.unshift(getComputedStyle(e).backgroundColor);
      // Decoration drawn behind the text by a sibling, such as the pill of the menu.
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) {
        const r = s.getBoundingClientRect();
        const behind = r.left <= box.left && r.right >= box.right && r.top <= box.top && r.bottom >= box.bottom;
        if (behind && getComputedStyle(s).position === "absolute") backgrounds.unshift(getComputedStyle(s).backgroundColor);
      }
    }
    const style = getComputedStyle(el);
    const [a, b] = [paint(backgrounds), paint([...backgrounds, style.color])];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) low.push(`${ratio.toFixed(2)} "${own.slice(0, 40)}"`);
  }
  const ids = [...document.querySelectorAll("[id]")].filter((e) => e.checkVisibility()).map((e) => e.id);
  const root = document.documentElement;
  return {
    low,
    overflow: root.scrollWidth - root.clientWidth,
    repeated: [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))],
    cls: window.__cls,
    height: root.scrollHeight,
  };
}

const jobs = positionals.map(route).flatMap((url) => [
  ...values.themes.split(",").flatMap((theme) => values.widths.split(",").map((width) => ({ url, theme, width: Number(width) }))),
  ...(values.nojs ? [{ url, nojs: true, width: 375 }] : []),
]);

const results = await pool(jobs, 4, async ({ url, theme, width, nojs }) => {
  const name = `${url} ${width} ${nojs ? "no-js" : theme}`;
  const context = await newContext({ viewport: { width, height: 800 }, javaScriptEnabled: !nojs });
  try {
    const page = await context.newPage();
    if (nojs) {
      await page.goto(url, { waitUntil: "load" });
      const titles = [];
      for (const h of await page.locator("h1:visible, h2:visible").all()) titles.push((await h.innerText()).trim());
      await shot(page, name);
      return `info  ${name}: ${titles.join(" · ") || "no visible headings"}`;
    }
    const errors = [];
    let images = 0; // remote images of projects that do not exist: a note, not a failure
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const from = m.location().url;
      if (from.includes("/_next/image") || (from.startsWith("http") && !from.startsWith(baseURL))) images += 1;
      else errors.push(m.text().slice(0, 200));
    });
    page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
    await trackCls(context);
    await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
    await go(page, url);
    const cls = await page.evaluate(() => window.__cls);
    if (values.open) await page.evaluate(() => document.querySelectorAll("main details").forEach((d) => (d.open = true)));
    const r = await page.evaluate(audit);
    await shot(page, name);
    const problems = [
      r.overflow > 0 && `overflow ${r.overflow}px`,
      cls >= 0.1 && `CLS ${cls.toFixed(3)}`,
      r.low.length > 0 && `contrast ${r.low.slice(0, 5).join(", ")}${r.low.length > 5 ? ` and ${r.low.length - 5} more` : ""}`,
      r.repeated.length > 0 && `repeated ids ${r.repeated.join(", ")}`,
      errors.length > 0 && `console ${errors.slice(0, 3).join(" / ")}`,
    ].filter(Boolean);
    return `${problems.length ? "FAIL " : "ok   "} ${name}: CLS ${cls.toFixed(3)}, ${r.height}px high${images ? `, images ${images}` : ""}${problems.length ? ` — ${problems.join("; ")}` : ""}`;
  } catch (error) {
    return `FAIL  ${name}: ${error.message.split("\n")[0]}`;
  } finally {
    await context.close();
  }
});
await browser.close();
console.log(results.join("\n"));
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
