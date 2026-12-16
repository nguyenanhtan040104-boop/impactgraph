// Whole-run stop rule for I3a over every conversion of a run (lock 6.3b; DECISIONS rows dq, dw). It reads converter outputs written with --mode, one per
// (spec, run, root), and writes one record: the result of each conversion with the sha256 of its file, and the decision of the run. It draws nothing and
// never overwrites. Usage:
//   node i3a-across-roots.mjs --mode gate|exploratory --inputs label=path[,label=path...] --out record.json
// Rules (each conversion is one root of one run; the converter has already drawn its 30 with the I3a seed):
//   pool 0              not applicable: not a pass, not a fail, never counted as satisfying I3a
//   pool 1 to 29        STOP: too few functions; no smaller sample, no wider pool
//   pool 30 or more     needs 30 of 30 (H1); one that is not: STOP, no new draw
//   no conversion with a pool of 30 or more: STOP, I3a cannot be evaluated; no claim that it passed
// Exit codes: 0 the run may continue, 2 STOP (the record is written first and says why), 1 bad input (nothing is written).
import { readFileSync } from "node:fs";
import { BURNED_GATE_SEEDS, RESERVED_GATE_SEEDS, args, i3aApplicability, readJson, sha256, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["mode", "inputs", "out"]) if (a[need] === undefined || a[need] === true) { console.error(`missing --${need}`); process.exit(1); }
if (a.mode !== "gate" && a.mode !== "exploratory") { console.error("--mode must be gate or exploratory"); process.exit(1); }
const fail = (m) => { console.error("Error: " + m); process.exit(1); };
const items = String(a.inputs).split(",").filter(Boolean).map((s) => { const i = s.indexOf("="); if (i <= 0) fail(`input "${s}" is not label=path`); return { label: s.slice(0, i), path: s.slice(i + 1) }; });
if (items.length === 0) fail("no input");
if (new Set(items.map((x) => x.label)).size !== items.length) fail("duplicate label");

const results = [];
for (const it of items) {
  const text = readFileSync(it.path, "utf8"), j = JSON.parse(text);
  if (j.mode !== a.mode) fail(`${it.label}: the conversion was written with mode ${j.mode === undefined ? "(none)" : j.mode}, not ${a.mode}`);
  const i3a = j.i3a;
  if (!i3a || !Number.isInteger(i3a.poolSize) || !Number.isInteger(i3a.sampleSize) || !Array.isArray(i3a.notExact) || typeof i3a.pass30of30 !== "boolean") fail(`${it.label}: i3a record incomplete`);
  if (a.mode === "gate" && i3a.seed !== RESERVED_GATE_SEEDS.i3a) fail(`${it.label}: I3a seed ${i3a.seed} is not the registered ${RESERVED_GATE_SEEDS.i3a}`);
  if (a.mode === "exploratory" && [...Object.values(RESERVED_GATE_SEEDS), ...BURNED_GATE_SEEDS].includes(i3a.seed)) fail(`${it.label}: a reserved gate seed in an exploratory record`);
  const applicability = i3aApplicability(i3a.poolSize);
  if (i3a.applicability !== applicability) fail(`${it.label}: applicability "${i3a.applicability}" does not match pool ${i3a.poolSize}`);
  const expectSample = i3a.poolSize === 0 ? 0 : Math.min(30, i3a.poolSize);
  if (i3a.sampleSize !== expectSample) fail(`${it.label}: sample size ${i3a.sampleSize} for pool ${i3a.poolSize}`);
  if (i3a.pass30of30 !== (i3a.sampleSize === 30 && i3a.notExact.length === 0)) fail(`${it.label}: pass30of30 does not match the sample`);
  const result = applicability === "not-applicable" ? "not-applicable" : applicability === "insufficient-pool-stop" ? "stop-insufficient-pool" : i3a.pass30of30 ? "pass-30-of-30" : "stop-not-30-of-30";
  // Reported next to the I3a result, never used by it (lock 6.3b, owner 2026-12-13): u per step and the I3b summary of this root, also for a root with pool 0.
  const uPerStep = Object.fromEntries(Object.entries(j.steps ?? {}).map(([s, v]) => [s, { mappedCount: v.mappedCount ?? null, unmappedInScopeCount: v.unmappedInScopeCount ?? null, unmappedShare_u: v.unmappedShare_u ?? null }]));
  const i3bSummary = j.i3b ? { countBasis: j.i3b.countBasis ?? "file, function name, cause (old grouping)", unmappedInScopeCount: j.i3b.unmappedInScopeCount ?? null, causeCounts: j.i3b.causeCounts ?? null, sampleClassifyAll: j.i3b.sample?.classifyAll ?? null, sampleSelectedCount: j.i3b.sample?.selectedCount ?? null, needsHumanReviewCount: Array.isArray(j.i3b.needsHumanReview) ? j.i3b.needsHumanReview.length : null } : null;
  results.push({ label: it.label, uPerStep, i3b: i3bSummary, file: it.path.split("\\").join("/"), fileSha256: sha256(text), scopeRoot: j.scopeRoot ?? null, journey: j.journey ?? null, poolSize: i3a.poolSize, sampleSize: i3a.sampleSize, notExactCount: i3a.notExact.length, seed: i3a.seed, applicability, result });
}

const reasons = [];
for (const r of results) {
  if (r.result === "stop-insufficient-pool") reasons.push(`${r.label}: pool of ${r.poolSize} (1 to 29), too few functions for a sample of 30`);
  if (r.result === "stop-not-30-of-30") reasons.push(`${r.label}: ${r.notExactCount} of the 30 drawn functions are not resolved (H1), no new draw`);
}
const evaluated = results.filter((r) => r.poolSize >= 30);
if (evaluated.length === 0) reasons.push("no conversion has a pool of 30 or more: I3a cannot be evaluated, no claim that it passed");
const stop = reasons.length > 0;
const record = {
  kind: "i3a-across-roots",
  note: "I3a across the roots of one run (lock 6.3b). A not-applicable conversion is neither a pass nor a fail and is not counted as satisfying I3a.",
  mode: a.mode, decision: stop ? "stop" : "continue", reasons,
  passedConversions: results.filter((r) => r.result === "pass-30-of-30").map((r) => r.label),
  notApplicableConversions: results.filter((r) => r.result === "not-applicable").map((r) => r.label),
  statement: stop ? "The run stops; I3a is not claimed as passed." : "I3a passed on the conversions listed in passedConversions only; the not-applicable ones are not counted. That I3a may go on does not mean a root with pool 0 was mapped well: u per step and the I3b summary of every conversion, pool 0 included, are listed in conversions and decide nothing here.",
  conversions: results,
};
writeNew(a.out, JSON.stringify(record, null, 2));
console.log(JSON.stringify({ decision: record.decision, reasons, passed: record.passedConversions.length, notApplicable: record.notApplicableConversions.length }));
process.exit(stop ? 2 : 0);
