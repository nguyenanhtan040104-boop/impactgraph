// Report of u and I3b for the gate dry run, one row per conversion x step (lock 6.6, 6.3b; DECISIONS row dy). It copies what the converter wrote and
// computes nothing else: no maximum over roots, no share over steps, no cap, no threshold, no pass or fail. A u of 1 and a null are written as they are.
// Usage: node u-report.mjs --mode gate|exploratory --inputs label=path[,label=path...] [--i3a-record path] --out report.json [--md report.md]
// A conversion is one (spec, run, root); the label should say all three. Never overwrites. Exit 1 on bad input (nothing is written).
import { readFileSync } from "node:fs";
import { RESERVED_GATE_SEEDS, args, sha256, writeNew } from "./lib.mjs";

const a = args();
const fail = (m) => { console.error("Error: " + m); process.exit(1); };
for (const need of ["mode", "inputs", "out"]) if (a[need] === undefined || a[need] === true) fail(`missing --${need}`);
if (a.mode !== "gate" && a.mode !== "exploratory") fail("--mode must be gate or exploratory");
if (a.mode === "gate" && !a["i3a-record"]) fail("gate mode needs --i3a-record (the output of i3a-across-roots.mjs)");
const items = String(a.inputs).split(",").filter(Boolean).map((s) => { const i = s.indexOf("="); if (i <= 0) fail(`input "${s}" is not label=path`); return { label: s.slice(0, i), path: s.slice(i + 1) }; });
if (items.length === 0) fail("no input");
if (new Set(items.map((x) => x.label)).size !== items.length) fail("duplicate label");

// I3a record (row dz): in gate mode it must be the record of THIS set of conversions, and it must say that the run goes on. A run that I3a stopped gets no u report.
const rec = a["i3a-record"] ? JSON.parse(readFileSync(a["i3a-record"], "utf8")) : null;
if (rec) {
  if (rec.kind !== "i3a-across-roots") fail("the I3a record is not an output of i3a-across-roots.mjs");
  if (rec.mode !== a.mode) fail(`the I3a record was written with mode ${rec.mode}, not ${a.mode}`);
  if (!Array.isArray(rec.conversions) || rec.conversions.length === 0) fail("the I3a record has no conversions");
  const stops = rec.conversions.filter((c) => String(c.result).startsWith("stop")).length + (rec.conversions.some((c) => c.poolSize >= 30) ? 0 : 1);
  if (rec.decision !== "continue" || (rec.reasons ?? []).length > 0 || stops > 0) fail("the I3a record does not say that the run continues; no u report is made for a run that I3a stopped, and so no cap is decided");
  const want = new Set(rec.conversions.map((c) => c.label)), have = new Set(items.map((x) => x.label));
  const missing = [...want].filter((l) => !have.has(l)), extra = [...have].filter((l) => !want.has(l));
  if (missing.length || extra.length) fail(`the conversions of the u report and of the I3a record differ; missing: ${missing.join(" ") || "none"}; extra: ${extra.join(" ") || "none"}`);
}
const conversions = [], rows = [];
for (const it of items) {
  const text = readFileSync(it.path, "utf8"), j = JSON.parse(text);
  if (j.mode !== a.mode) fail(`${it.label}: written with mode ${j.mode === undefined ? "(none)" : j.mode}, not ${a.mode}`);
  if (rec) {
    const rc = rec.conversions.find((c) => c.label === it.label);
    if (rc.fileSha256 !== sha256(text)) fail(`${it.label}: the file does not have the sha256 the I3a record gives (record ${rc.fileSha256}, file ${sha256(text)})`);
    if (rc.poolSize !== j.i3a?.poolSize || rc.sampleSize !== j.i3a?.sampleSize) fail(`${it.label}: pool or sample size differs from the I3a record`);
  }
  if (a.mode === "gate" && j.i3a?.seed !== RESERVED_GATE_SEEDS.i3a) fail(`${it.label}: I3a seed is not the registered ${RESERVED_GATE_SEEDS.i3a}`);
  if (!j.steps || typeof j.steps !== "object" || Object.keys(j.steps).length === 0) fail(`${it.label}: no steps`);
  if (!j.i3b || typeof j.i3b.unmappedInScopeCount !== "number") fail(`${it.label}: no i3b record`);
  for (const [step, v] of Object.entries(j.steps)) {
    const m = v.mappedCount, n = v.unmappedInScopeCount, u = v.unmappedShare_u;
    if (!Number.isInteger(m) || !Number.isInteger(n) || m < 0 || n < 0) fail(`${it.label} ${step}: counts are not non-negative integers`);
    if (!(u === null || (typeof u === "number" && Number.isFinite(u)))) fail(`${it.label} ${step}: u is neither a number nor null`);
    if (m + n === 0 ? u !== null : Math.abs(u - n / (m + n)) > 1e-12) fail(`${it.label} ${step}: u does not match its own counts`);
    rows.push({ label: it.label, step, mappedCount: m, unmappedInScopeCount: n, u });
  }
  conversions.push({
    label: it.label, file: it.path.split("\\").join("/"), fileSha256: sha256(text), scopeRoot: j.scopeRoot ?? null, journey: j.journey ?? null,
    i3a: { poolSize: j.i3a.poolSize, sampleSize: j.i3a.sampleSize, applicability: j.i3a.applicability ?? null, pass30of30: j.i3a.pass30of30 },
    i3b: { countBasis: j.i3b.countBasis ?? "file, function name, cause (old grouping)", unmappedInScopeCount: j.i3b.unmappedInScopeCount, causeCounts: j.i3b.causeCounts ?? null,
      sampleClassifyAll: j.i3b.sample?.classifyAll ?? null, sampleSelectedCount: j.i3b.sample?.selectedCount ?? null, needsHumanReviewCount: Array.isArray(j.i3b.needsHumanReview) ? j.i3b.needsHumanReview.length : null,
      srcWrittenFileCount: Array.isArray(j.i3b.srcWrittenFiles) ? j.i3b.srcWrittenFiles.length : null },
  });
}
const report = {
  kind: "u-report", mode: a.mode,
  note: "u per conversion (spec, run, root) and step, as the converter wrote it, with the I3b summary of each conversion. A u of 1 and a null are kept. No maximum over roots or runs, no cap, no 2% and no pass or fail is in this file; the cap or no cap is decided by the owner afterwards in one DECISIONS row (lock 6.6).",
  i3aRecordSha256: a["i3a-record"] ? sha256(readFileSync(a["i3a-record"], "utf8")) : null,
  conversions, rows, rowsSha256: sha256(JSON.stringify(rows)),
};
writeNew(a.out, JSON.stringify(report, null, 2));
if (a.md) {
  const show = (u) => (u === null ? "null (no function)" : String(u));
  const md = [`# u report (${a.mode})`, "", report.note, "", `rowsSha256: ${report.rowsSha256}`, "", "| conversion | step | mapped | unmapped in scope | u |", "|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.label} | ${r.step} | ${r.mappedCount} | ${r.unmappedInScopeCount} | ${show(r.u)} |`), "",
    "| conversion | I3a pool | I3a result | I3b identities (basis) | causes | all classified | selected | needs review |", "|---|---|---|---|---|---|---|---|",
    ...conversions.map((c) => `| ${c.label} | ${c.i3a.poolSize} | ${c.i3a.applicability} / pass ${c.i3a.pass30of30} | ${c.i3b.unmappedInScopeCount} (${c.i3b.countBasis}) | ${JSON.stringify(c.i3b.causeCounts)} | ${c.i3b.sampleClassifyAll} | ${c.i3b.sampleSelectedCount} | ${c.i3b.needsHumanReviewCount} |`), ""].join("\n");
  writeNew(a.md, md);
}
console.log(JSON.stringify({ conversions: conversions.length, rows: rows.length, rowsSha256: report.rowsSha256 }));
