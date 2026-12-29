// Status codes, without following redirects. Routes without the leading slash; "." is the home.
//   node scripts/qa/http.mjs [--port 3460] [firmware/13.60=200 firmware/13.6=308 ...]
import { args, port as checkPort, route } from "./lib.mjs";

const { values, positionals } = args({ port: { type: "string" } });
const port = checkPort(values.port);
const DEFAULTS =
  ".=200 buscar=200 alertas=200 ranking=200 firmware=200 firmware?fw=13.60=200 firmware/13.60=200 firmware/13.6=308 firmware/abc=404 estado=308 admin=307 admin/login=200 no-existe=404";

const checks = positionals.length ? positionals : DEFAULTS.split(" ");
const results = await Promise.all(
  checks.map(async (check) => {
    const [, target, expected] = /^(.*?)(?:=(\d{3}))?$/.exec(check);
    const url = route(target);
    const response = await fetch(`http://localhost:${port}${url}`, { redirect: "manual" });
    const ok = !expected || response.status === Number(expected);
    const location = response.headers.get("location");
    console.log(`${ok ? "ok   " : "FAIL "} ${response.status} ${url}${location ? ` -> ${location}` : ""}${ok ? "" : ` (expected ${expected})`}`);
    return ok;
  }),
);
process.exit(results.includes(false) ? 1 : 0);
