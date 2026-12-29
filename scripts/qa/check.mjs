// Lint, types and tests at the same time, then the build without stale data, then the JS weight.
//   node scripts/qa/check.mjs [--only-build]
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { args, fail, STATE, WEB } from "./lib.mjs";

const { values } = args({ "only-build": { type: "boolean" } }, false);
const LIMIT_KB = 177.6; // public pages, SPEC013 / D8

const running = fs.readdirSync(STATE).filter((f) => f.startsWith("server-") && f.endsWith(".pid"));
if (running.length) fail(`Stop the server first (node scripts/qa/server.mjs stop): the build replaces .next. ${running.join(", ")}`);

const run = (name) =>
  new Promise((resolve) => {
    const started = Date.now();
    const log = path.join(STATE, `${name}.log`);
    const out = fs.openSync(log, "w");
    const child = spawn(`pnpm ${name}`, { cwd: WEB, shell: true, stdio: ["ignore", out, out] });
    child.on("close", (code) => {
      fs.closeSync(out);
      const lines = fs.readFileSync(log, "utf8").replace(/\u001b\[[0-9;]*m/g, "").trim().split(/\r?\n/);
      const tests = name === "test" ? (lines.find((l) => /^\s*Tests /.test(l)) ?? "").trim() : "";
      console.log(`${code === 0 ? "ok   " : "FAIL "} ${name} ${((Date.now() - started) / 1000).toFixed(0)} s ${tests}`);
      if (code !== 0) console.log(lines.slice(-25).join("\n"), `\nfull log: ${log}`);
      resolve(code === 0);
    });
  });

if (!values["only-build"]) {
  const results = await Promise.all(["lint", "typecheck", "test"].map(run));
  if (results.includes(false)) process.exit(1);
}

// Data cached by an earlier build would hide the rows just seeded.
fs.rmSync(path.join(WEB, ".next", "cache", "fetch-cache"), { recursive: true, force: true });
if (!(await run("build"))) process.exit(1);

const stats = JSON.parse(fs.readFileSync(path.join(WEB, ".next", "diagnostics", "route-bundle-stats.json"), "utf8"));
const sizes = new Map();
const gzip = (file) => {
  if (!sizes.has(file)) sizes.set(file, gzipSync(fs.readFileSync(path.join(WEB, file))).length);
  return sizes.get(file);
};
console.log("First load JS (gzip):");
for (const { route, firstLoadChunkPaths } of stats.sort((a, b) => a.route.localeCompare(b.route))) {
  const kb = firstLoadChunkPaths.reduce((sum, file) => sum + gzip(file), 0) / 1024;
  const over = !route.startsWith("/admin") && kb > LIMIT_KB ? `  OVER ${LIMIT_KB}` : "";
  console.log(`  ${kb.toFixed(1).padStart(6)} KB  ${route}${over}`);
}
