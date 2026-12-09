// Builds must-reach CANDIDATES per step from three repeated runs of one journey (outputs of coverage-to-functions.mjs).
// Rules from the scope lock 6.3 and 6.4, nothing else:
//   - a function is a candidate only if it is in the step's delta in ALL three runs (I4 repeatability);
//   - it is excluded if it appears in the setup bucket (boot, beforeAll, hooks, gaps) of the journey in ANY of the three runs;
//   - NO distance filter (owner decision U6). Hop distance is reported separately by another tool (not written yet).
// Usage: node must-reach.mjs --runs r1.json,r2.json,r3.json --out-dir DIR
// Writes DIR/candidates-<step>.json (input of draw.mjs) and DIR/must-reach-summary.json. Never overwrites. Does not draw. NOT RUN.
import { join } from "node:path";
import { args, readJson, sha256, sortCandidates, writeNew } from "./lib.mjs";

const a = args();
if (!a.runs || !a["out-dir"]) throw new Error("need --runs a,b,c and --out-dir");
const runs = String(a.runs).split(",").map((p) => ({ p, j: readJson(p) }));
if (runs.length !== 3) throw new Error("exactly three runs are required (I4)");
const journeys = new Set(runs.map((r) => r.j.journey));
if (journeys.size !== 1) throw new Error("the three runs must be the same journey");
const setup = new Set();
for (const r of runs) for (const k of r.j.setupBucket.mapped) setup.add(k);
const stepIds = new Set(runs.flatMap((r) => Object.keys(r.j.steps)));
const summary = { note: "Candidates are reachability evidence only; not impact labels.", journey: [...journeys][0], runs: runs.map((r) => ({ path: r.p, sha256: sha256(JSON.stringify(r.j)) })), setupBucketExcluded: setup.size, steps: {} };

for (const s of [...stepIds].sort()) {
  const sets = runs.map((r) => new Set(r.j.steps[s]?.mapped ?? []));
  const union = new Set(sets.flatMap((x) => [...x]));
  const inter = [...union].filter((k) => sets.every((x) => x.has(k)));
  const candidateKeys = inter.filter((k) => !setup.has(k));
  const candidates = sortCandidates(candidateKeys.map((k) => { const [file, line, ...rest] = k.split(":"); return { file, symbol: `${rest.join(":")}@${line}`, key: k }; }));
  const out = join(a["out-dir"], `candidates-${s}.json`);
  writeNew(out, JSON.stringify(candidates, null, 2));
  summary.steps[s] = {
    unionSize: union.size, intersectionSize: inter.length, unionMinusIntersection: union.size - inter.length,
    excludedBySetupBucket: inter.length - candidateKeys.length, candidateCount: candidates.length,
    atLeast3: candidates.length >= 3, // S2 counts steps with fewer than 3 as not counting
    candidatesFile: out, candidatesSha256: sha256(JSON.stringify(candidates)),
  };
}
writeNew(join(a["out-dir"], "must-reach-summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(summary.steps).map(([k, v]) => [k, v.candidateCount]))));
