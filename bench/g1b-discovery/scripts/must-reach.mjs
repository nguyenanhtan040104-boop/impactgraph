// Builds must-reach CANDIDATES per step from three repeated runs of one journey (outputs of coverage-to-functions.mjs).
// Rules from the scope lock 6.3 and 6.4, nothing else:
//   - a function is a candidate only if it is in the step's delta in ALL three runs (I4 repeatability);
//   - it is excluded if it appears in the setup bucket (boot, beforeAll, hooks, gaps) of the journey in ANY of the three runs;
//   - NO distance filter (owner decision U6). Hop distance is reported separately by another tool (not written yet).
// Infrastructure baseline (decision U24, owner, 2026-12-10): with --baseline-test "<exact test name>" (read-only request with no step logic), the
// setup bucket is replaced by (boot entry) union (delta of the baseline test in all three runs). The runs must have been made with --per-test.
// U24a (owner, 2026-12-10): --baseline-runs b1.json,b2.json,b3.json takes the baseline test from three runs of ANOTHER spec instead of these runs
// (used when this spec has no read-only test); the boot entry still comes from these runs. The source of the baseline is written to the summary.
// U25 (owner, 2026-12-10): --subtract-config cfg.json removes, for the named steps only, the functions that OTHER steps execute (intersection of three runs of
// each listed foreign step), because the chosen test of the step builds its state through other steps' entrypoints. cfg: { "J3-S1": [ { "steps": ["J1-S2a"], "runs": [r1, r2, r3] } ] }.
// U15a (owner, 2026-12-10): (1) files that contain an unmapped in-scope covered function written in src (I3b, `srcWrittenFiles` of the three runs) are
// excluded from the candidates and the list is written to the summary; (2) --u-cap C (for example 0.02) stops the script when the unmapped share u of any step in any
// of the three runs exceeds C. u is reported, never used as a correction factor.
// Without --baseline-test the original rule (whole setup bucket) applies. A step whose entrypoint is in the baseline is reported, not hidden.
// Usage: node must-reach.mjs --runs r1.json,r2.json,r3.json --out-dir DIR [--baseline-test "NAME"]
// Writes DIR/candidates-<step>.json (input of draw.mjs) and DIR/must-reach-summary.json. Never overwrites. Does not draw. NOT RUN.
import { join } from "node:path";
import { args, readJson, readUDecision, sha256, sortCandidates, writeNew } from "./lib.mjs";

const a = args();
if (!a.runs || !a["out-dir"]) throw new Error("need --runs a,b,c and --out-dir");
// Gate mode (lock 6.6, DECISIONS row dy): the candidates are built only after the owner's DECISIONS row on the cap of u, which names the locked u report. The cap comes
// from that row and from nowhere else; a cap needs its application to two roots to be scripted first (6.3b point 3), which is not done, so only "no cap" runs.
// Without --mode the behaviour is exactly as before. In gate mode the per-step maxU (a maximum over runs and roots) is not written.
if (a.mode !== undefined && a.mode !== "gate" && a.mode !== "exploratory") throw new Error("--mode must be gate or exploratory");
let uDecision = null;
if (a.mode === "gate") {
  if (a["u-cap"] !== undefined) throw new Error("gate mode takes the cap from the DECISIONS row, not from --u-cap");
  uDecision = readUDecision({ reportPath: a["u-report"], decisionsPath: a.decisions, rowId: a["u-decision-row"] });
  if (uDecision.cap !== null) throw new Error(`STOP (6.3b point 3): row ${uDecision.rowId} sets a cap of ${uDecision.cap}; how a cap applies to the two roots is not scripted yet, register that script step and its selftest first`);
}
const runs = String(a.runs).split(",").map((p) => ({ p, j: readJson(p) }));
if (runs.length !== 3) throw new Error("exactly three runs are required (I4)");
const journeys = new Set(runs.map((r) => r.j.journey));
if (journeys.size !== 1) throw new Error("the three runs must be the same journey");
const setup = new Set();
const baselineName = a["baseline-test"];
if (baselineName === undefined) { for (const r of runs) for (const k of r.j.setupBucket.mapped) setup.add(k); }
else {
  for (const r of runs) {
    if (!r.j.perTest) throw new Error(`${r.p} has no perTest (run coverage-to-functions.mjs with --per-test)`);
    const boot = r.j.perTest.filter((e) => e.phase === "gap").sort((x, y) => x.seq - y.seq)[0];
    for (const k of boot?.mapped ?? []) setup.add(k);
    if (a["baseline-runs"] !== undefined) continue;
    const b = r.j.perTest.filter((e) => e.phase === "test" && e.name === baselineName);
    if (b.length !== 1) throw new Error(`${r.p}: baseline test "${baselineName}" found ${b.length} times, expected 1`);
    for (const k of b[0].mapped) setup.add(k);
  }
  if (a["baseline-runs"] !== undefined) {
    const bp = String(a["baseline-runs"]).split(",");
    if (bp.length !== 3) throw new Error("--baseline-runs needs exactly three runs");
    for (const p of bp) {
      const bj = readJson(p);
      if (!bj.perTest) throw new Error(`${p} has no perTest`);
      const b = bj.perTest.filter((e) => e.phase === "test" && e.name === baselineName);
      if (b.length !== 1) throw new Error(`${p}: baseline test "${baselineName}" found ${b.length} times, expected 1`);
      for (const k of b[0].mapped) setup.add(k);
    }
  }
}
const stepIds = new Set(runs.flatMap((r) => Object.keys(r.j.steps)));
const i3bFiles = new Set(runs.flatMap((r) => r.j.i3b?.srcWrittenFiles ?? []));
// --i3b-runs a.json,b.json,...: also take srcWrittenFiles from these runs (all journeys), so that the exclusion is global, not per journey.
for (const p of a["i3b-runs"] === undefined ? [] : String(a["i3b-runs"]).split(",")) for (const f of readJson(p).i3b?.srcWrittenFiles ?? []) i3bFiles.add(f);
const uCap = a["u-cap"] === undefined ? null : Number(a["u-cap"]);
if (uCap !== null) for (const r of runs) for (const [s, v] of Object.entries(r.j.steps)) if (v.unmappedShare_u > uCap) throw new Error(`STOP (U15a): u of ${s} in ${r.p} is ${v.unmappedShare_u} > cap ${uCap}`);
const summary = { ...(uDecision ? { mode: "gate", uDecision: { rowId: uDecision.rowId, rowSha256: uDecision.rowSha256, reportSha256: uDecision.reportSha256, cap: null, headCommit: uDecision.headCommit } } : {}), note: "Candidates are reachability evidence only; not impact labels.", exclusionRule: baselineName === undefined ? "whole setup bucket (original 6.3)" : `boot entry plus baseline test delta (U24): ${baselineName}`, i3bFilesExcluded: [...i3bFiles].sort(), uCap, baselineFrom: a["baseline-runs"] === undefined ? "same runs" : String(a["baseline-runs"]), journey: [...journeys][0], runs: runs.map((r) => ({ path: r.p, sha256: sha256(JSON.stringify(r.j)) })), setupBucketExcluded: setup.size, steps: {} };

const subtractCfg = a["subtract-config"] === undefined ? {} : readJson(a["subtract-config"]);
const foreignOf = (s) => {
  const out = new Set();
  for (const g of subtractCfg[s] ?? []) {
    if (g.runs.length !== 3) throw new Error(`subtract group for ${s} needs three runs`);
    const docs = g.runs.map((p) => readJson(p));
    for (const fs of g.steps) {
      const sets = docs.map((d) => new Set(d.steps[fs]?.mapped ?? []));
      if (sets.some((x) => x.size === 0)) throw new Error(`foreign step ${fs} has no mapped functions in ${g.runs.join(",")}`);
      for (const k of sets[0]) if (sets.every((x) => x.has(k))) out.add(k);
    }
  }
  return out;
};
for (const s of [...stepIds].sort()) {
  const foreign = foreignOf(s);
  const sets = runs.map((r) => new Set(r.j.steps[s]?.mapped ?? []));
  const union = new Set(sets.flatMap((x) => [...x]));
  const inter = [...union].filter((k) => sets.every((x) => x.has(k)));
  const candidateKeys = inter.filter((k) => !setup.has(k) && !foreign.has(k) && !i3bFiles.has(k.split(":")[0]));
  const candidates = sortCandidates(candidateKeys.map((k) => { const [file, line, ...rest] = k.split(":"); return { file, symbol: `${rest.join(":")}@${line}`, key: k }; }));
  const out = join(a["out-dir"], `candidates-${s}.json`);
  writeNew(out, JSON.stringify(candidates, null, 2));
  summary.steps[s] = {
    unionSize: union.size, intersectionSize: inter.length, unionMinusIntersection: union.size - inter.length,
    excludedBySetupBucket: inter.filter((k) => setup.has(k)).length, excludedAsI3bFile: inter.filter((k) => !setup.has(k) && !foreign.has(k) && i3bFiles.has(k.split(":")[0])).length, ...(uDecision ? {} : { maxU: Math.max(0, ...runs.map((r) => r.j.steps[s]?.unmappedShare_u ?? 0)) }), excludedAsForeignStep: foreign.size ? inter.filter((k) => !setup.has(k) && foreign.has(k)).length : 0, candidateCount: candidates.length,
    atLeast3: candidates.length >= 3, // S2 counts steps with fewer than 3 as not counting
    candidatesFile: out, candidatesSha256: sha256(JSON.stringify(candidates)),
  };
}
writeNew(join(a["out-dir"], "must-reach-summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(summary.steps).map(([k, v]) => [k, v.candidateCount]))));
