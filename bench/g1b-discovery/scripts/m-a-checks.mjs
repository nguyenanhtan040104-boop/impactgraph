// Comparison scripts for the M-a isolation checks I1, I2 and I4 (scope lock 6.3). NOT RUN. Inputs are outputs of coverage-to-functions.mjs
// run with --per-test. The expected keys for I1 and I2 are chosen BEFORE running, by whoever sets up the dry run (key format file:line:name).
//   node m-a-checks.mjs i1 --run run.json --test-a "NAME A" --test-b "NAME B" --only-a k1,k2 --only-b k3,k4
//        Pass: only-a keys are in A's delta and not in B's; only-b keys are in B's delta and not in A's; the boot delta (first "gap" entry)
//        contains none of them.
//   node m-a-checks.mjs i2 --whole whole.json --alone alone.json --test "NAME LATER" --earlier-only k1,k2
//        Pass (automatic part): none of the earlier-only keys is in the later test's delta. The set difference between the whole-file run and
//        the run of the later test alone is printed for a human to explain (state the later test needs from earlier tests).
//   node m-a-checks.mjs i4 --runs r1.json,r2.json,r3.json
//        Per test: size of the union and intersection of its delta over the three runs, and the tests whose delta is not identical.
import { args, readJson } from "./lib.mjs";

const a = args();
const cmd = a._[0];
const split = (s) => (s === undefined || s === true ? [] : String(s).split(",").filter(Boolean));
const testDelta = (doc, name) => { const hits = (doc.perTest ?? []).filter((e) => e.phase === "test" && e.name === name); if (hits.length !== 1) throw new Error(`test "${name}": ${hits.length} delta entries, expected exactly 1`); return new Set(hits[0].mapped); };
const needPerTest = (d, p) => { if (!d.perTest) throw new Error(`${p} was produced without --per-test`); };

if (cmd === "i1") {
  const doc = readJson(a.run); needPerTest(doc, a.run);
  const A = testDelta(doc, a["test-a"]), B = testDelta(doc, a["test-b"]);
  const onlyA = split(a["only-a"]), onlyB = split(a["only-b"]);
  const boot = (doc.perTest ?? []).filter((e) => e.phase === "gap").sort((x, y) => x.seq - y.seq)[0];
  const bootSet = new Set(boot?.mapped ?? []);
  const res = {
    onlyAInA: onlyA.every((k) => A.has(k)), onlyANotInB: onlyA.every((k) => !B.has(k)),
    onlyBInB: onlyB.every((k) => B.has(k)), onlyBNotInA: onlyB.every((k) => !A.has(k)),
    bootHasNoTestBodyFunction: [...onlyA, ...onlyB].every((k) => !bootSet.has(k)), bootEntryFound: !!boot,
  };
  res.I1_pass = Object.values(res).every(Boolean);
  console.log(JSON.stringify(res, null, 1));
} else if (cmd === "i2") {
  const whole = readJson(a.whole), alone = readJson(a.alone); needPerTest(whole, a.whole); needPerTest(alone, a.alone);
  const W = testDelta(whole, a.test), L = testDelta(alone, a.test);
  const earlier = split(a["earlier-only"]);
  const onlyWhole = [...W].filter((k) => !L.has(k)).sort(), onlyAlone = [...L].filter((k) => !W.has(k)).sort();
  console.log(JSON.stringify({ earlierOnlyAbsentFromLaterDelta: earlier.every((k) => !W.has(k)), inWholeNotAlone: onlyWhole, inAloneNotWhole: onlyAlone, needsHumanExplanation: onlyWhole.length + onlyAlone.length > 0 }, null, 1));
} else if (cmd === "i4") {
  const docs = String(a.runs).split(",").map((p) => ({ p, d: readJson(p) })); if (docs.length !== 3) throw new Error("three runs required");
  for (const { p, d } of docs) needPerTest(d, p);
  const names = new Set(docs.flatMap(({ d }) => d.perTest.filter((e) => e.phase === "test").map((e) => e.name)));
  const rows = [];
  for (const n of [...names].sort()) {
    const sets = docs.map(({ d }) => { const h = d.perTest.filter((e) => e.phase === "test" && e.name === n); return h.length === 1 ? new Set(h[0].mapped) : null; });
    if (sets.some((s) => s === null)) { rows.push({ test: n, status: "missing-or-duplicate-in-some-run" }); continue; }
    const union = new Set(sets.flatMap((s) => [...s])); const inter = [...union].filter((k) => sets.every((s) => s.has(k)));
    if (union.size !== inter.length) rows.push({ test: n, union: union.size, intersection: inter.length, differing: union.size - inter.length });
  }
  console.log(JSON.stringify({ tests: names.size, testsWithDifferingDelta: rows.length, rows }, null, 1));
} else throw new Error("command must be i1, i2 or i4");
