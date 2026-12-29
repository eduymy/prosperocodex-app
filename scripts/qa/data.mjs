// Temporary data in the LOCAL database, always under an own prefix.
//   node scripts/qa/data.mjs seed|clean|status --prefix spec024-qa
// `seed` covers the cases of the radar and of the review queues; add to it what a spec needs.
// `clean` deletes only the rows with that prefix, also the ones created from the panel and their history.
import fs from "node:fs";
import path from "node:path";
import { args, checkPrefix, fail, sql, STATE } from "./lib.mjs";

const { values, positionals } = args({ prefix: { type: "string" } });
const p = checkPrefix(values.prefix);
const before = path.join(STATE, `${p}.counts`);
const TABLES = ["github_repos", "github_candidates", "documents", "repo_categories", "firmware_compat", "firmware_detected_dismissals", "firmware_signal_dismissals", "alerts", "admin_audit"];
const counts = () => sql(TABLES.map((t) => `select '${t} ' || count(*) from ${t}`).join(" union all ") + " order by 1;");
const mine = `(t.row_key like '${p}%' or t.before::text like '%${p}%' or t.after::text like '%${p}%')`;

// name, category, latest release, its date, and the document with the firmware: kind, tag, min, max, date.
const REPOS = [
  ["det-latest", "emulator", "v2.0", "2026-12-20", ["release:1", "v2.0", 9.0, 12.0, "2026-12-20"]],
  ["det-earlier", "tools", "v3.0", "2026-12-22", ["release:1", "v2.0", 10.0, 13.6, "2026-11-05"]],
  ["det-readme", "network", "n-1.4", "2026-12-10", ["readme", null, 12.0, 13.6, "2026-12-09"]],
  ["det-readme-norelease", "store", null, null, ["readme", null, 11.0, 13.6, "2026-12-09"]],
  ["det-upto", "emulator", "u1.0", "2026-12-18", ["release:1", "u1.0", null, 13.6, "2026-12-18"]],
  ["det-upto-2", "emulator", "u2.0", "2026-12-17", ["release:1", "u2.0", null, 13.6, "2026-12-17"]],
  ["det-onwards-slash-tag", "tools", "release/1.0 final", "2026-12-19", ["release:1", "release/1.0 final", 7.0, null, "2026-12-19"]],
  ["det-long-tag", "payload", `v1.0.0-nightly-${"abcdef0123456789-".repeat(4)}end`, "2026-12-20", ["release:1", `v1.0.0-nightly-${"abcdef0123456789-".repeat(4)}end`, 7.0, 13.6, "2026-12-20"]],
  ["det-new-category", `${p}-cat`, "c1", "2026-12-11", ["release:1", "c1", 5.0, 13.6, "2026-12-11"]],
  ["ver-upto", "tools", "t9", "2026-12-12"],
  ["ver-signal", "emulator", "s2", "2026-12-20", ["release:2", "s2", null, 14.0, "2026-12-20"]],
  ["ver-stale", "themes", null, null],
  ["none-release", "store", "st1", "2026-12-01"],
  ["none", "network", null, null],
  [`none-long-name-${"a".repeat(50)}`, "exploit", "v".repeat(60), "2026-12-03"],
];

const q = (value) => (value === null || value === undefined ? "null" : typeof value === "number" ? String(value) : `'${String(value).replaceAll("'", "''")}'`);
const row = (...cells) => `(${cells.map(q).join(", ")})`;

function seed() {
  const repos = REPOS.map(([name, category, tag, at]) => row(`${p}/${name}`, category, tag, at));
  const documents = REPOS.filter((r) => r[4]).map(([name, , , , [kind, tag, min, max, at]]) => {
    const repo = `${p}/${name}`;
    const url = `https://github.com/${repo}${tag ? `/releases/tag/${encodeURIComponent(tag)}` : "#readme"}`;
    return `('github', ${[`${repo}:${kind}`, url, tag ?? "README", p, at].map(q).join(", ")}, now(), ${q(min)}, ${q(max)}, 'heuristic', ${tag ? `jsonb_build_object('tag_name', ${q(tag)})` : "null"})`;
  });
  const entry = (id, name, kind, repo, min, max, state, verified) => row(`${p}-${id}`, `QA ${name}`, kind, repo && `${p}/${repo}`, min, max, state, `https://github.com/${p}/${repo ?? id}`, verified, `${p} note`);
  sql(`begin;
insert into repo_categories (slug, label, icon, hue, sort_order) values (${q(`${p}-cat`)}, 'QA categoría nueva', 'tag', 300, 35);
insert into github_repos (full_name, category, latest_release_tag, latest_release_at) values ${repos.join(",\n")};
insert into documents (source_kind, external_id, source_url, title, content_hash, published_at, last_verified_at, firmware_min, firmware_max, firmware_source, raw) values ${documents.join(",\n")};
insert into firmware_compat (id, name, kind, repo_full_name, firmware_min, firmware_max, state, source_url, verified_at, notes) values
${entry("upto", "verificada hasta 13.60", "tools", "ver-upto", null, 13.6, "works", "2026-12-20")},
${entry("norepo", "sin repo", "payload", null, 5.0, 6.0, "partial", "2026-12-20")},
${entry("signal", "con señal", "emulator", "ver-signal", null, 13.6, "works", "2026-12-01")},
${entry("stale", "desfasada", "themes", "ver-stale", 9.0, 13.6, "patched", "2026-01-01")};
commit;`);
}

function clean() {
  sql(`begin;
delete from firmware_signal_dismissals where entry_id like '${p}%' or entry_id in (select id from firmware_compat where repo_full_name like '${p}/%') or source_url like '%/${p}/%';
delete from firmware_detected_dismissals where repo_full_name like '${p}/%';
delete from firmware_compat where id like '${p}%' or repo_full_name like '${p}/%';
delete from alerts where source_url like '%/${p}/%';
delete from documents where external_id like '${p}/%';
delete from github_candidates where full_name like '${p}/%';
delete from github_repos where full_name like '${p}/%';
delete from repo_categories where slug like '${p}%';
delete from admin_audit t where ${mine};
commit;`);
}

const left = () => Number(sql(`select (select count(*) from github_repos where full_name like '${p}/%') + (select count(*) from firmware_compat where id like '${p}%') + (select count(*) from repo_categories where slug like '${p}%');`));

const command = positionals[0];
if (command === "seed") {
  if (left()) fail(`There is already data of ${p}: run clean first.`);
  fs.writeFileSync(before, counts());
  seed();
  console.log(`Seeded ${REPOS.length} repos, 4 matrix entries and 1 category under ${p}. Build after this: the radar is cached.`);
} else if (command === "clean") {
  clean();
  const now = counts();
  const expected = fs.existsSync(before) ? fs.readFileSync(before, "utf8") : null;
  if (expected === null) console.log(`Clean. No counts from a seed to compare with:\n${now}`);
  else if (expected === now) console.log("Clean: the counts are the same as before the seed.");
  else console.log(`Clean, but the counts changed (data without the prefix, or another agent):\nbefore\n${expected}\nnow\n${now}`);
  fs.rmSync(before, { force: true });
} else if (command === "status") {
  console.log(`${left()} rows of ${p}\n${counts()}`);
} else fail("Usage: node scripts/qa/data.mjs seed|clean|status --prefix spec024-qa");
