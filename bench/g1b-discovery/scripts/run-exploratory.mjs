// EXPLORATORY G1b run driver. It only applies a mechanical edit recipe to the pinned Vendure working tree, calls the official ImpactGraph CLI
// (`impactgraph analyze`) as a child process, and restores the file with `git checkout`. It does not import ImpactGraph and does not change it.
// Recipes (fixed before the first run, see DECISIONS row aj):
//   category cosmetic          : insert the comment line "// g1b exploratory cosmetic edit" after line bodyStart.
//   function-like with bodyStart: insert the statement "void 0;" after line bodyStart (the line that opens the body).
//   interface / object type alias (declaration line ends with "{"): insert the member "__g1b?: unknown;" after the declaration line.
//   union type alias (declaration line ends with ";"): replace the trailing ";" with " | '__g1b';".
//   empty body on the bodyStart line (") {}"): replace "{}" with "{ void 0; }".
// Any other shape stops the run (nothing is guessed).
// Usage: node run-exploratory.mjs --vendure <dir> --changes <json> --cli <main.js> --out <dir> [--plan] [--only C01,C02]
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => { if (v.startsWith("--")) acc.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith("--") ? arr[i + 1] : true]); return acc; }, []));
for (const k of ["vendure", "changes", "cli", "out"]) if (!a[k]) throw new Error(`missing --${k}`);
const root = resolve(a.vendure), out = resolve(a.out);
const changes = JSON.parse(readFileSync(a.changes, "utf8")).filter((c) => !a.only || String(a.only).split(",").includes(c.change_id));
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });

function recipe(c, lines) {
  if (c.category !== "cosmetic" && c.bodyStart && /{}s*$/.test(lines[c.bodyStart - 1])) return { op: "fill-empty-body", line: c.bodyStart, text: "{ void 0; }" };
  const at = (c.category === "cosmetic" || c.bodyStart ? c.bodyStart : null);
  if (c.category === "cosmetic") {
    if (!at || !/\{\s*$/.test(lines[at - 1])) throw new Error(`${c.change_id}: bodyStart line does not end with "{"`);
    return { op: "insert-after", line: at, text: "// g1b exploratory cosmetic edit" };
  }
  if (c.bodyStart) {
    if (!/\{\s*$/.test(lines[c.bodyStart - 1])) throw new Error(`${c.change_id}: bodyStart line does not end with "{"`);
    return { op: "insert-after", line: c.bodyStart, text: "void 0;" };
  }
  const n = Number(/@(\d+)$/.exec(c.symbol)[1]);
  const l = lines[n - 1];
  if (/\{\s*$/.test(l)) return { op: "insert-after", line: n, text: "__g1b?: unknown;" };
  if (/;\s*$/.test(l) && l.includes("|")) return { op: "replace-semicolon", line: n, text: " | '__g1b';" };
  throw new Error(`${c.change_id}: type declaration line has an unsupported shape`);
}
function apply(file, r) {
  const raw = readFileSync(file, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const lines = raw.split(eol);
  if (r.op === "insert-after") {
    const indent = /^\s*/.exec(lines[r.line] ?? "")[0] || "    ";
    lines.splice(r.line, 0, indent + r.text);
  } else lines[r.line - 1] = lines[r.line - 1].replace(/;\s*$/, r.text);
  writeFileSync(file, lines.join(eol));
}

mkdirSync(out, { recursive: true });
const summary = [];
for (const c of changes) {
  const file = join(root, "packages/core/src", c.file);
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const r = recipe(c, lines);
  if (a.plan) { console.log(JSON.stringify({ id: c.change_id, file: c.file, ...r })); continue; }
  const before = git("status", "--porcelain").trim();
  if (before !== "?? .impactgraph/") throw new Error(`pinned tree is not in the expected state before ${c.change_id}: ${before}`);
  apply(file, r);
  const dir = join(out, c.change_id);
  const t0 = Date.now();
  const p = spawnSync("node", ["--max-old-space-size=12288", resolve(a.cli), "analyze", "--base", "HEAD", "--out", dir], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  const secs = Math.round((Date.now() - t0) / 1000);
  git("checkout", "--", `packages/core/src/${c.file}`);
  const after = git("status", "--porcelain").trim();
  writeFileSync(join(out, `${c.change_id}.log`), `exit ${p.status}\n--- stdout\n${p.stdout}\n--- stderr\n${p.stderr}\n`);
  summary.push({ id: c.change_id, exit: p.status, secs, restored: after === "?? .impactgraph/" });
  console.log(JSON.stringify(summary[summary.length - 1]));
  if (after !== "?? .impactgraph/") throw new Error(`restore failed after ${c.change_id}: ${after}`);
  if (p.status !== 0) { console.log(`STOP: exit ${p.status} on ${c.change_id} (S9: report as a finding, no analyzer change)`); break; }
}
if (!a.plan) writeFileSync(join(out, "run-summary.json"), JSON.stringify(summary, null, 1) + "\n");
