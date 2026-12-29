// Starts and stops the built web. It only stops the process it started.
//   node scripts/qa/server.mjs start|stop [--port 3460]
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { args, fail, port as checkPort, STATE, WEB } from "./lib.mjs";

const { values, positionals } = args({ port: { type: "string" } });
const port = checkPort(values.port);
const pidFile = path.join(STATE, `server-${port}.pid`);
const answers = () => fetch(`http://localhost:${port}/`, { redirect: "manual" }).then(() => true, () => false);

if (positionals[0] === "start") {
  if (await answers()) fail(`Port ${port} is already in use: choose another one, do not stop what you did not start.`);
  const log = path.join(STATE, `server-${port}.log`);
  const out = fs.openSync(log, "w");
  const child = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", port], {
    cwd: WEB,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", out, out],
  });
  child.unref();
  fs.writeFileSync(pidFile, String(child.pid));
  const deadline = Date.now() + 30000;
  while (!(await answers())) {
    if (Date.now() > deadline || child.exitCode !== null) {
      stop();
      fail(`The server did not start:\n${fs.readFileSync(log, "utf8")}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  console.log(`http://localhost:${port} (pid ${child.pid}, log ${log})`);
  process.exit(0);
} else if (positionals[0] === "stop") {
  if (!fs.existsSync(pidFile)) fail(`No server of these scripts on port ${port}.`);
  stop();
  await new Promise((resolve) => setTimeout(resolve, 500));
  console.log((await answers()) ? `Port ${port} still answers: another process uses it.` : `Port ${port} stopped.`);
} else fail("Usage: node scripts/qa/server.mjs start|stop [--port 3460]");

function stop() {
  const pid = fs.readFileSync(pidFile, "utf8");
  fs.rmSync(pidFile);
  // The pid could belong to something else after a reboot: check that it is still our `next start`.
  try {
    if (process.platform === "win32") {
      const command = execFileSync("powershell", ["-NoProfile", "-Command", `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`]).toString();
      if (!command.includes("next") || !command.includes(port)) return;
      execFileSync("taskkill", ["/PID", pid, "/T", "/F"], { stdio: "ignore" });
    } else process.kill(-Number(pid));
  } catch {
    // Already stopped.
  }
}
