// G1b metric evaluation: the formulas, denominators and evaluability rules of scope lock section 10 and IMPLEMENTATION_PLAN 4.2. NOT RUN.
// It only computes from files; it does not run the analyzer. The ADAPTER that turns the official analyzer output into pair-report.json and
// must-reach-report.json is NOT written: the analyzer interface for this (M4/M5) does not exist yet, and I will not guess it.
//
//   node evaluate-g1b.mjs --mode gate|exploratory --labels labels-joined.csv --labels-sha256 HEX
//        --pair-report pair-report.json --must-reach-report mr-report.json --baseline baseline-b.json --out metrics.json
//
// pair-report.json: { "analyzerCommit": "...", "pairs": [ { "change_id": "C01", "step": "J1-S1",
//     "level": "confirmed|strongly_supported|potential|unknown|no-evidence",
//     "dispatchDependent": true|false,   (reviewer annotation, required when level != no-evidence)
//     "staticChainVerified": true|false  (reviewer annotation, required when dispatchDependent is true) } ] }
//   Pairs missing from the report count as no-evidence. "level" is the highest level among the paths for the pair.
// must-reach-report.json: { "rows": [ { "step": "J1-S1", "symbol": "file#name@line", "level": "<same set>" } ] }  (symbol taken as the changed symbol, level reported for that step)
// baseline-b.json: output of baseline-b.mjs.
// Exploratory mode (scope lock 8.4): values are written, status fields are NOT (no pass or fail), and the output says it is not gate evidence.
import { readFileSync } from "node:fs";
import { args, normalizeLf, parseCsv, readJson, sha256, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["mode", "labels", "labels-sha256", "pair-report", "must-reach-report", "baseline", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
if (!["gate", "exploratory"].includes(a.mode)) throw new Error("mode must be gate or exploratory");
const gate = a.mode === "gate";
const labelText = normalizeLf(readFileSync(a.labels, "utf8"));
if (sha256(labelText) !== a["labels-sha256"] && sha256(readFileSync(a.labels, "utf8")) !== a["labels-sha256"]) throw new Error("labels file does not match the frozen hash (S8: labels must be frozen before evaluation)");

const LEVELS = ["confirmed", "strongly_supported", "potential", "unknown", "no-evidence"];
const { rows: labelRows } = parseCsv(labelText);
const pairKey = (c, s) => `${c}|${s}`;
const label = new Map();
for (const r of labelRows) {
  if (label.has(pairKey(r.change_id, r.step))) throw new Error(`duplicate label row ${r.change_id}|${r.step}`);
  if (!["impacted", "not-impacted"].includes(r.impact)) throw new Error(`bad impact value at ${r.change_id}|${r.step}`);
  label.set(pairKey(r.change_id, r.step), r);
}
const report = readJson(a["pair-report"]);
const levelOf = new Map();
for (const p of report.pairs) {
  if (!LEVELS.includes(p.level)) throw new Error(`bad level ${p.level}`);
  const k = pairKey(p.change_id, p.step);
  if (!label.has(k)) throw new Error(`reported pair ${k} is not in the label universe`);
  if (levelOf.has(k)) throw new Error(`duplicate reported pair ${k} (each unique pair is counted once; merge to the highest level first)`);
  if (p.level !== "no-evidence") {
    if (typeof p.dispatchDependent !== "boolean") throw new Error(`pair ${k}: reviewer annotation dispatchDependent missing`);
    if (p.dispatchDependent && typeof p.staticChainVerified !== "boolean") throw new Error(`pair ${k}: staticChainVerified missing`);
  }
  levelOf.set(k, p);
}
const lv = (k) => levelOf.get(k)?.level ?? "no-evidence";
const reported = (k) => lv(k) !== "no-evidence";
const keys = [...label.keys()];
const I = keys.filter((k) => label.get(k).impact === "impacted");
const N = keys.filter((k) => label.get(k).impact === "not-impacted");
const frac = (num, den) => ({ num, den, value: den ? num / den : null });
const status = (ok) => (gate ? (ok === null ? "not-evaluable" : ok ? "pass" : "fail") : undefined);
const le = (f, pct) => (f.den === 0 ? null : f.num * 100 <= pct * f.den); // f <= pct%
const ge = (f, pct) => (f.den === 0 ? null : f.num * 100 >= pct * f.den);

// --- reachability metric (not user impact) ---
const mrRows = readJson(a["must-reach-report"]).rows;
const mrUnique = new Map(mrRows.map((r) => [`${r.step}|${r.symbol}`, r.level]));
for (const l of mrUnique.values()) if (!LEVELS.includes(l)) throw new Error(`bad must-reach level ${l}`);
const g1 = frac([...mrUnique.values()].filter((l) => l === "strongly_supported" || l === "confirmed").length, mrUnique.size);

// --- user-impact metrics ---
const g2 = frac(I.filter((k) => lv(k) === "no-evidence").length, I.length);
const confirmed = keys.filter((k) => lv(k) === "confirmed");
const g3 = frac(confirmed.filter((k) => label.get(k).impact === "impacted").length, confirmed.length);
const g3Evaluable = confirmed.length >= 30 && new Set(confirmed.map((k) => label.get(k).journey)).size >= 3 && new Set(confirmed.map((k) => label.get(k).change_id)).size >= 10;
const changesOf = (cat) => [...new Set(keys.filter((k) => label.get(k).category === cat).map((k) => label.get(k).change_id))];
const pairsOfChange = (id) => keys.filter((k) => label.get(k).change_id === id);
const cosmetic = changesOf("cosmetic"), unrelated = changesOf("unrelated");
const g4a = frac(cosmetic.filter((id) => pairsOfChange(id).some(reported)).length, cosmetic.length);
const g4b = frac(unrelated.filter((id) => pairsOfChange(id).some((k) => ["confirmed", "strongly_supported"].includes(lv(k)))).length, unrelated.length);
const g4c = frac(unrelated.filter((id) => pairsOfChange(id).some((k) => ["potential", "unknown"].includes(lv(k)))).length, unrelated.length);
const g5 = frac(I.filter((k) => lv(k) === "unknown").length, I.length);

// --- G1b-6 vs baseline B ---
const base = readJson(a.baseline);
const bRep = new Set(base.reported.map((r) => pairKey(r.change_id, r.step)));
for (const k of bRep) if (!label.has(k)) throw new Error(`baseline pair ${k} not in the label universe`);
const prf = (isRep) => { const tp = I.filter(isRep).length, fp = N.filter(isRep).length, fn = I.filter((k) => !isRep(k)).length; return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null }; };
const ig = prf(reported), bb = prf((k) => bRep.has(k));
const g6ok = ig.precision === null || bb.precision === null || ig.recall === null || bb.recall === null ? false : ig.precision >= bb.precision + 0.15 - 1e-12 && ig.recall >= bb.recall - 0.02 - 1e-12;

// --- G1b-D ---
const dd = keys.filter((k) => reported(k) && levelOf.get(k).dispatchDependent === true);
const gD = frac(dd.filter((k) => ["confirmed", "strongly_supported"].includes(lv(k)) && levelOf.get(k).staticChainVerified !== true).length, dd.length);

const out = {
  note: gate ? "GATE evaluation of the frozen labels. Owner decides what it means; no GO or NO-GO here." : "EXPLORATORY: values only. Not gate evidence, no pass or fail, not usable to ratify or change thresholds (scope lock 8.4, S13).",
  mode: a.mode, analyzerCommit: report.analyzerCommit ?? null, labelsSha256: a["labels-sha256"],
  universe: { pairs: keys.length, impacted: I.length, notImpacted: N.length, cosmeticChanges: cosmetic.length, unrelatedChanges: unrelated.length },
  reachability: { "G1b-1": { ...g1, threshold: ">= 75%", status: status(ge(g1, 75)), caution: "reachability recall of must-reach symbols, not a user-impact accuracy rate" } },
  userImpact: {
    "G1b-2": { ...g2, threshold: "<= 5%", status: status(le(g2, 5)) },
    "G1b-3": { ...g3, threshold: ">= 95%", evaluable: g3Evaluable, confirmedPairs: confirmed.length, journeys: new Set(confirmed.map((k) => label.get(k).journey)).size, distinctChanges: new Set(confirmed.map((k) => label.get(k).change_id)).size, status: status(g3Evaluable ? ge(g3, 95) : null) },
    "G1b-4a": { ...g4a, threshold: "= 0", status: status(g4a.den === 0 ? null : g4a.num === 0) },
    "G1b-4b": { ...g4b, threshold: "= 0", status: status(g4b.den === 0 ? null : g4b.num === 0) },
    "G1b-4c": { ...g4c, threshold: "<= 25% of unrelated changes (unit is the change)", status: status(le(g4c, 25)) },
    "G1b-5": { ...g5, threshold: "<= 30%", status: status(le(g5, 30)) },
    "G1b-6": { impactGraph: ig, baselineB: bb, threshold: "precision >= B + 15 points and recall >= B - 2 points; undefined precision or recall fails", status: status(g6ok) },
    "G1b-D": { ...gD, threshold: "numerator = 0; not evaluable if denominator = 0", status: status(gD.den === 0 ? null : gD.num === 0) },
  },
  levelDistribution: Object.fromEntries(LEVELS.map((l) => [l, keys.filter((k) => lv(k) === l).length])),
};
if (!gate) { for (const sec of [out.reachability, out.userImpact]) for (const m of Object.values(sec)) delete m.status; }
writeNew(a.out, JSON.stringify(out, null, 2));
console.log(JSON.stringify({ mode: a.mode, out: a.out, pairs: keys.length }));
