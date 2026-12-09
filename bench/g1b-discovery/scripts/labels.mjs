// Label sheet tooling (scope lock 7.4, 8.2). NOT RUN. It never fills `impact`, `impact_basis`, `chain` or `confidence`: those are the labeler's.
//   node labels.mjs blind    --draws draw-leaf.json,draw-middle.json,... --entrypoints entry.json --out-dir DIR
//        Draw outputs must have purpose "change-draw", the same mode, and label = category (leaf|middle|implementation|types|cosmetic|unrelated).
//        Writes changes.json (stable ids C01...) and labels-blind.csv WITHOUT any coverage column (U3b blind first pass).
//   node labels.mjs validate --labels labels-blind.csv --changes changes.json --entrypoints entry.json
//        Structural checks only (completeness, allowed values, required basis). Prints problems; writes nothing.
//   node labels.mjs join     --labels labels-blind.csv --changes changes.json --entrypoints entry.json --runs runs.json --out labels-joined.csv
//        Adds the mechanical `reachable` column (executed in the step delta of all three runs | not-executed | n/a-type) and checks the
//        rule "impacted and not executed needs a chain". runs.json: { "J1": ["run-J1-r1.json","run-J1-r2.json","run-J1-r3.json"], ... }
// In exploratory mode every written file name is prefixed EXPLORATORY- (scope lock 8.4).
import { join, dirname } from "node:path";
import { readFileSync } from "node:fs";
import { args, parseCsv, readJson, sha256, toCsv, writeNew } from "./lib.mjs";

const CATS = ["leaf", "middle", "implementation", "types", "cosmetic", "unrelated"];
const HEAD = ["change_id", "category", "file", "symbol", "journey", "step", "impact", "impact_basis", "chain", "confidence"];
const a = args();
const cmd = a._[0];
const entry = a.entrypoints ? readJson(a.entrypoints) : null;
const steps = entry ? Object.keys(entry) : [];
const journeyOf = (s) => s.split("-")[0];

if (cmd === "blind") {
  const draws = String(a.draws).split(",").map((p) => ({ p, d: readJson(p) }));
  const modes = new Set(draws.map((x) => x.d.mode));
  if (modes.size !== 1) throw new Error("all draws must have the same mode");
  const mode = [...modes][0];
  for (const { p, d } of draws) { if (d.purpose !== "change-draw") throw new Error(`${p}: purpose must be change-draw`); if (!CATS.includes(d.label)) throw new Error(`${p}: label must be a category`); }
  const changes = [];
  for (const cat of CATS) for (const { d } of draws.filter((x) => x.d.label === cat)) for (const s of d.selected) changes.push({ category: cat, file: s.file, symbol: s.symbol, ...(s.bodyStart !== undefined ? { bodyStart: s.bodyStart } : {}), ...(s.kind ? { kind: s.kind } : {}) });
  changes.sort((x, y) => CATS.indexOf(x.category) - CATS.indexOf(y.category) || (x.file < y.file ? -1 : x.file > y.file ? 1 : x.symbol < y.symbol ? -1 : x.symbol > y.symbol ? 1 : 0));
  changes.forEach((c, i) => { c.change_id = "C" + String(i + 1).padStart(2, "0"); });
  const pre = mode === "exploratory" ? "EXPLORATORY-" : "";
  writeNew(join(a["out-dir"], pre + "changes.json"), JSON.stringify(changes, null, 2));
  const rows = [];
  for (const c of changes) for (const s of steps) rows.push({ change_id: c.change_id, category: c.category, file: c.file, symbol: c.symbol, journey: journeyOf(s), step: s });
  writeNew(join(a["out-dir"], pre + "labels-blind.csv"), toCsv(HEAD, rows));
  console.log(JSON.stringify({ mode, changes: changes.length, rows: rows.length, perCategory: Object.fromEntries(CATS.map((c) => [c, changes.filter((x) => x.category === c).length])) }));
} else if (cmd === "validate" || cmd === "join") {
  const changes = readJson(a.changes);
  const { header, rows } = parseCsv(readFileSync(a.labels, "utf8"));
  const problems = [];
  for (const h of HEAD) if (!header.includes(h)) problems.push(`missing column ${h}`);
  const seen = new Set();
  for (const r of rows) {
    const k = `${r.change_id}|${r.step}`;
    if (seen.has(k)) problems.push(`duplicate row ${k}`); seen.add(k);
    if (!["impacted", "not-impacted"].includes(r.impact)) problems.push(`${k}: impact must be impacted or not-impacted (got "${r.impact}")`);
    if (r.impact === "impacted" && !r.impact_basis.trim()) problems.push(`${k}: impacted needs impact_basis`);
    if (r.category === "cosmetic" && r.impact === "impacted") problems.push(`${k}: cosmetic change labeled impacted`);
    if (!["", "sure", "unsure"].includes(r.confidence)) problems.push(`${k}: confidence must be empty, sure or unsure`);
  }
  for (const c of changes) for (const s of steps) if (!seen.has(`${c.change_id}|${s}`)) problems.push(`missing row ${c.change_id}|${s}`);
  if (rows.length !== changes.length * steps.length) problems.push(`row count ${rows.length} != ${changes.length * steps.length}`);
  if (cmd === "validate") { console.log(JSON.stringify({ rows: rows.length, problems: problems.length })); for (const p of problems.slice(0, 200)) console.log(p); process.exit(problems.length ? 1 : 0); }

  const runs = readJson(a.runs);
  // A step is looked up in EVERY run group (a step can live in another journey's runs, for example J4-S2 and J4-S3 in the shop-order runs);
  // it must appear in all three runs of exactly one group.
  const stepKeys = {};
  const groups = Object.entries(runs).map(([j, paths]) => {
    if (paths.length !== 3) throw new Error(`run group ${j} needs exactly three runs`);
    return { j, docs: paths.map((p) => readJson(p)) };
  });
  for (const s of steps) {
    const holders = groups.filter((g) => g.docs.every((d) => d.steps?.[s]));
    if (holders.length !== 1) throw new Error(`step ${s} is in ${holders.length} run groups, expected exactly 1`);
    const sets = holders[0].docs.map((d) => new Set(d.steps[s].mapped ?? []));
    stepKeys[s] = [...sets[0]].filter((k) => sets.every((x) => x.has(k))).map((k) => { const [file, line, ...rest] = k.split(":"); return { file, line: Number(line), name: rest.join(":").replace(/^(get|set|async|static) /, "") }; });
  }
  const byId = new Map(changes.map((c) => [c.change_id, c]));
  const out = [];
  for (const r of rows) {
    const c = byId.get(r.change_id);
    let reachable;
    if (c.kind === "interface" || c.kind === "type-alias") reachable = "n/a-type";
    else {
      const at = c.symbol.lastIndexOf("@"); const start = Number(c.symbol.slice(at + 1)); const name = c.symbol.slice(0, at).split(".").pop();
      const hi = c.bodyStart ?? start;
      reachable = (stepKeys[r.step] ?? []).some((k) => k.file === c.file && k.line >= start && k.line <= hi && k.name === name) ? "executed" : "not-executed";
    }
    if (r.impact === "impacted" && reachable !== "executed" && !r.chain.trim()) problems.push(`${r.change_id}|${r.step}: impacted but ${reachable} needs a chain`);
    out.push({ ...r, reachable });
  }
  if (problems.length) { console.log(JSON.stringify({ problems: problems.length })); for (const p of problems.slice(0, 200)) console.log(p); process.exit(1); }
  const text = toCsv([...HEAD, "reachable"], out);
  writeNew(a.out, text);
  console.log(JSON.stringify({ out: a.out, rows: out.length, sha256: sha256(text), executed: out.filter((r) => r.reachable === "executed").length }));
} else throw new Error("command must be blind, validate or join");
