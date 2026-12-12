// Parts A2 and B of PROTOCOL_hook_boundary_and_borrow.md. Reads the conversions (coverage-to-functions.mjs --per-test) of the recorded exploratory
// coverage; never runs Vendure, never imports ImpactGraph, writes new files only. Nothing here chooses or approves a baseline.
//   node hook-borrow-analysis.mjs prepare --ai-map step-map.json --out-dir DIR
//        writes DIR/stepmap-<spec>.json (exact full test name -> step ids) for the four specs, from the AI step map.
//   node hook-borrow-analysis.mjs analyze --conv-dir DIR --ai-map step-map.json --proposal baseline-proposal.json --c1 check-c1.json --out-dir OUT
//        conv-dir holds run-<spec>-r1.json .. r3.json for shop-order, order, order-promotion, shop-auth.
// Definitions are those of the protocol, with one clarification fixed before the run (see RUN_INPUTS): the candidate rule uses the baseline as
// must-reach.mjs does (union over the three runs of the baseline test's delta, plus the union over the runs of the boot entry), while B1 and B2
// report both the intersection over the three runs (the protocol's Delta) and the union.
import { join } from "node:path";
import { args, readJson, writeNew } from "./lib.mjs";

const a = args();
const cmd = a._[0];
const SPECS = ["shop-order", "order", "order-promotion", "shop-auth"];
const FILE = (s) => `${s}.e2e-spec.ts`;
const fullName = (e) => [...e.describePath, e.title].join(" > ");
const aiMap = readJson(a["ai-map"]);
const STEP_IDS = Object.keys(aiMap).filter((k) => /^J\d-S/.test(k));
if (STEP_IDS.length !== 19) throw new Error(`AI map has ${STEP_IDS.length} steps, expected 19`);
const stepsOf = (spec) => STEP_IDS.filter((s) => aiMap[s].spec === FILE(spec));

if (cmd === "prepare") {
  for (const spec of SPECS) {
    const m = {};
    for (const s of stepsOf(spec)) (m[fullName(aiMap[s])] ??= []).push(s);
    writeNew(join(a["out-dir"], `stepmap-${spec}.json`), JSON.stringify(m, null, 2));
  }
  console.log(JSON.stringify(Object.fromEntries(SPECS.map((s) => [s, stepsOf(s)]))));
  process.exit(0);
}
if (cmd !== "analyze") throw new Error("command: prepare | analyze");

const proposal = readJson(a.proposal);
const c1 = readJson(a.c1).c1;
const runs = Object.fromEntries(SPECS.map((s) => [s, [1, 2, 3].map((i) => readJson(join(a["conv-dir"], `run-${s}-r${i}.json`)))]));
const setS = (arr) => new Set(arr);
const inter = (sets) => new Set([...sets[0]].filter((k) => sets.every((x) => x.has(k))));
const union = (sets) => new Set(sets.flatMap((x) => [...x]));
const minus = (x, ...ys) => new Set([...x].filter((k) => ys.every((y) => !y.has(k))));
const both = (x, y) => new Set([...x].filter((k) => y.has(k)));
const symDiff = (x, y) => minus(x, y).size + minus(y, x).size;

const testEntry = (spec, i, name) => {
  const hits = runs[spec][i].perTest.filter((e) => e.phase === "test" && e.name === name);
  if (hits.length !== 1) throw new Error(`${spec} run ${i + 1}: test "${name}" found ${hits.length} times, expected 1`);
  return hits[0];
};
const gapsOf = (spec, i) => runs[spec][i].perTest.filter((e) => e.phase === "gap").sort((x, y) => x.seq - y.seq);
const delta = (spec, name) => [0, 1, 2].map((i) => setS(testEntry(spec, i, name).mapped));
const boot = (spec) => union([0, 1, 2].map((i) => setS(gapsOf(spec, i)[0]?.mapped ?? [])));
const gapUnion = (spec) => union([0, 1, 2].flatMap((i) => gapsOf(spec, i).map((g) => setS(g.mapped))));
const testUnion = (spec) => union([0, 1, 2].flatMap((i) => runs[spec][i].perTest.filter((e) => e.phase === "test").map((e) => setS(e.mapped))));
const i3bFiles = new Set(SPECS.flatMap((s) => runs[s].flatMap((r) => r.i3b?.srcWrittenFiles ?? [])));

// entry points: class.method from check-c1.json, key = file:line:method in the recorded keys
const allKeys = union(SPECS.flatMap((s) => runs[s].flatMap((r) => r.perTest.map((e) => setS(e.mapped)))));
const entryKeys = {};
for (const [step, v] of Object.entries(c1)) {
  const method = v.symbol.split(".")[1];
  const file = v.locations[0].replace(/^.*packages\/core\/src\//, "").replace(/:\d+$/, "");
  const hits = [...allKeys].filter((k) => k.startsWith(`${file}:`) && k.endsWith(`:${method}`));
  if (hits.length !== 1) throw new Error(`entrypoint ${step} ${v.symbol}: ${hits.length} keys`);
  entryKeys[step] = hits[0];
}
const entrySet = new Set(Object.values(entryKeys));
const entryNames = (set) => Object.entries(entryKeys).filter(([, k]) => set.has(k)).map(([s]) => s);

// the four proposals and the alternative donor
const P = {};
for (const spec of SPECS) {
  const p = proposal[FILE(spec)];
  const t = p.borrowedFrom ?? p.test;
  P[spec] = { donorSpec: t.spec.replace(/\.e2e-spec\.ts$/, ""), name: fullName(t), line: t.line, borrowed: !!p.borrowedFrom };
}
const baselineSets = (spec, name) => { const d = delta(spec, name); return { inter: inter(d), union: union(d) }; };
const out = { note: "Descriptive tables only. No baseline is approved by this output. Function keys are file:line:name.", tables: {} };

// A2: per run, entrypoints in the delta of the baseline test, in the gap immediately before it, in the setup bucket
const a2 = [];
for (const spec of ["shop-order", "order"]) {
  const name = P[spec].name;
  for (let i = 0; i < 3; i++) {
    const t = testEntry(spec, i, name);
    const gaps = gapsOf(spec, i);
    const before = gaps.filter((g) => g.seq < t.seq).pop();
    const bucket = union(gaps.map((g) => setS(g.mapped)));
    a2.push({ spec, test: `${spec}:${P[spec].line}`, run: i + 1, deltaSize: t.mapped.length,
      entrypointsInDelta: entryNames(setS(t.mapped)), gapBeforeSize: before?.mapped.length ?? null, entrypointsInGapBefore: entryNames(setS(before?.mapped ?? [])),
      setupBucketSize: bucket.size, entrypointsInSetupBucket: entryNames(bucket) });
  }
}
out.tables.A2 = a2;

// B1: the four baseline sets
const b1 = [];
for (const spec of SPECS) {
  const { donorSpec, name, line, borrowed } = P[spec];
  const bs = baselineSets(donorSpec, name);
  b1.push({ recipient: spec, test: `${donorSpec}:${line}`, borrowed, deltaIntersection: bs.inter.size, deltaUnion: bs.union.size,
    entrypointsInIntersection: entryNames(bs.inter), entrypointsInUnion: entryNames(bs.union),
    intersectionInBootOfRecipient: both(bs.inter, boot(spec)).size, unionInBootOfRecipient: both(bs.union, boot(spec)).size });
}
out.tables.B1 = b1;

// B2: donor against recipient
const donor = baselineSets("order", P["order"].name);
const b2 = [];
for (const spec of ["order-promotion", "shop-auth"]) {
  const tu = testUnion(spec);
  b2.push({ recipient: spec, donor: `order:${P["order"].line}`, donorIntersection: donor.inter.size, donorUnion: donor.union.size,
    unionInRecipientBoot: both(donor.union, boot(spec)).size, unionInRecipientGapUnion: both(donor.union, gapUnion(spec)).size,
    unionRunByRecipientTests: both(donor.union, tu).size, unionNeverRunByRecipient: minus(donor.union, tu).size,
    intersectionInRecipientBoot: both(donor.inter, boot(spec)).size, intersectionRunByRecipientTests: both(donor.inter, tu).size });
}
out.tables.B2 = b2;

// candidates, as must-reach.mjs: intersection of the step's mapped sets over the three runs, minus (boot union + baseline union) minus I3b files
const stepMapped = (spec, step) => [0, 1, 2].map((i) => setS(runs[spec][i].steps[step]?.mapped ?? []));
const fileOf = (k) => k.split(":")[0];
const cand = (spec, step, baselineUnion) => {
  const base = baselineUnion ? union([boot(spec), baselineUnion]) : boot(spec);
  return new Set([...inter(stepMapped(spec, step))].filter((k) => !base.has(k) && !i3bFiles.has(fileOf(k))));
};
const B = { "shop-order:205": baselineSets("shop-order", P["shop-order"].name).union, "order:227": donor.union };
const donorOf = (id) => B[id];
const own = { "shop-order": "shop-order:205", order: "order:227" };

// B3: recipients, three configurations
const b3 = [];
for (const spec of ["order-promotion", "shop-auth"]) for (const step of stepsOf(spec)) {
  const ca = cand(spec, step, null), cb = cand(spec, step, donorOf("order:227")), cc = cand(spec, step, donorOf("shop-order:205"));
  b3.push({ spec, step, bootOnly: ca.size, donorOrder227: cb.size, donorShopOrder205: cc.size, symDiff_b_c: symDiff(cb, cc) });
}
out.tables.B3 = b3;

// B4: own against borrowed
const b4 = [];
for (const [spec, ownId, otherId] of [["shop-order", "shop-order:205", "order:227"], ["order", "order:227", "shop-order:205"]]) for (const step of stepsOf(spec)) {
  const co = cand(spec, step, donorOf(ownId)), cbw = cand(spec, step, donorOf(otherId));
  b4.push({ spec, step, own: ownId, ownCandidates: co.size, borrowed: otherId, borrowedCandidates: cbw.size, symDiff: symDiff(co, cbw) });
}
out.tables.B4 = b4;

// the counts that the cross-check against must-reach.mjs compares
out.crossCheckExpected = {};
const rec = (label, spec, step, base) => { (out.crossCheckExpected[label] ??= {})[step] = cand(spec, step, base).size; };
for (const step of stepsOf("shop-order")) { rec("shop-order|own|shop-order:205", "shop-order", step, B["shop-order:205"]); rec("shop-order|borrowed|order:227", "shop-order", step, B["order:227"]); }
for (const step of stepsOf("order")) { rec("order|own|order:227", "order", step, B["order:227"]); rec("order|borrowed|shop-order:205", "order", step, B["shop-order:205"]); }
for (const spec of ["order-promotion", "shop-auth"]) for (const step of stepsOf(spec)) { rec(`${spec}|borrowed|order:227`, spec, step, B["order:227"]); rec(`${spec}|borrowed|shop-order:205`, spec, step, B["shop-order:205"]); }
out.sharedTestNote = "J1-S1 and J4-S2 share one test (DECISIONS row ch); their rows are not two independent results.";
out.i3bFilesExcluded = [...i3bFiles].sort();
writeNew(join(a["out-dir"], "tables.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ A2: a2.length, B1: b1.length, B2: b2.length, B3: b3.length, B4: b4.length }));
