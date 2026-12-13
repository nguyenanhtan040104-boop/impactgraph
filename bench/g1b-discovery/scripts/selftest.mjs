// Self-test of the G1b preparation scripts on SYNTHETIC data with hand-computed answers. It touches no Vendure file, no owner file and no ImpactGraph code,
// and writes only into a fresh temporary directory. Usage: node selftest.mjs
// It checks evaluate-g1b.mjs (formulas and denominators), labels.mjs (validate and join) and m-a-checks.mjs on tiny fixtures. Passing proves only that the
// scripts compute what these fixtures say, not that the protocol is right.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
const require_exists = (p) => existsSync(p);
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, normalizeLf } from "./lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "g1b-selftest-"));
let failures = 0;
const check = (name, cond, detail = "") => { if (!cond) { failures++; console.log("FAIL", name, detail); } else console.log("ok  ", name); };
const run = (script, argv, allowFail = false) => {
  try { return { ok: true, out: execFileSync(process.execPath, [join(here, script), ...argv], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; }
  catch (e) { if (!allowFail) throw e; return { ok: false, out: String(e.stdout ?? "") + String(e.stderr ?? "") }; }
};
const w = (name, text) => { const p = join(tmp, name); writeFileSync(p, text); return p; };

// ---------- evaluate-g1b: fixture with hand-computed values ----------
const labels = [
  "change_id,category,file,symbol,journey,step,impact,impact_basis,chain,confidence",
  "C01,leaf,a.ts,f@1,J1,J1-S1,impacted,price changes,,",
  "C01,leaf,a.ts,f@1,J1,J1-S2,not-impacted,,,",
  "C02,cosmetic,b.ts,g@1,J1,J1-S1,not-impacted,,,",
  "C02,cosmetic,b.ts,g@1,J1,J1-S2,not-impacted,,,",
  "C03,unrelated,c.ts,h@1,J1,J1-S1,not-impacted,,,",
  "C03,unrelated,c.ts,h@1,J1,J1-S2,not-impacted,,,",
].join("\n") + "\n";
const lp = w("labels.csv", labels);
const pairReport = { analyzerCommit: "test", pairs: [
  { change_id: "C01", step: "J1-S1", level: "confirmed", dispatchDependent: false },
  { change_id: "C01", step: "J1-S2", level: "potential", dispatchDependent: false },
  { change_id: "C02", step: "J1-S1", level: "potential", dispatchDependent: false },
  { change_id: "C03", step: "J1-S2", level: "unknown", dispatchDependent: false },
] };
const mr = { rows: [
  { step: "J1-S1", symbol: "a.ts#f@1", level: "strongly_supported" },
  { step: "J1-S1", symbol: "a.ts#k@9", level: "potential" },
  { step: "J1-S2", symbol: "a.ts#m@4", level: "confirmed" },
] };
const base = { universe: 6, reported: [{ change_id: "C01", journey: "J1", step: "J1-S1" }, { change_id: "C01", journey: "J1", step: "J1-S2" }] };
const out = join(tmp, "metrics.json");
run("evaluate-g1b.mjs", ["--mode", "gate", "--labels", lp, "--labels-sha256", sha256(normalizeLf(labels)), "--pair-report", w("pr.json", JSON.stringify(pairReport)), "--must-reach-report", w("mr.json", JSON.stringify(mr)), "--baseline", w("b.json", JSON.stringify(base)), "--out", out]);
const m = JSON.parse(readFileSync(out, "utf8"));
const u = m.userImpact;
check("G1b-1 = 2 of 3 and fails 75%", m.reachability["G1b-1"].num === 2 && m.reachability["G1b-1"].den === 3 && m.reachability["G1b-1"].status === "fail");
check("G1b-2 = 0 of 1", u["G1b-2"].num === 0 && u["G1b-2"].den === 1 && u["G1b-2"].status === "pass");
check("G1b-3 = 1 of 1 but not evaluable", u["G1b-3"].num === 1 && u["G1b-3"].den === 1 && u["G1b-3"].evaluable === false && u["G1b-3"].status === "not-evaluable");
check("G1b-4a = 1 of 1 (cosmetic change reported) fails", u["G1b-4a"].num === 1 && u["G1b-4a"].den === 1 && u["G1b-4a"].status === "fail");
check("G1b-4b = 0 of 1", u["G1b-4b"].num === 0 && u["G1b-4b"].den === 1 && u["G1b-4b"].status === "pass");
check("G1b-4c = 1 of 1 fails 25%", u["G1b-4c"].num === 1 && u["G1b-4c"].den === 1 && u["G1b-4c"].status === "fail");
check("G1b-5 = 0 of 1", u["G1b-5"].num === 0 && u["G1b-5"].den === 1);
check("G1b-6 ImpactGraph precision 1/4 recall 1; baseline precision 1/2 recall 1; fails", u["G1b-6"].impactGraph.tp === 1 && u["G1b-6"].impactGraph.fp === 3 && u["G1b-6"].baselineB.fp === 1 && u["G1b-6"].status === "fail");
check("G1b-D denominator 0 is not evaluable", u["G1b-D"].den === 0 && u["G1b-D"].status === "not-evaluable");
const bad = run("evaluate-g1b.mjs", ["--mode", "gate", "--labels", lp, "--labels-sha256", "00", "--pair-report", join(tmp, "pr.json"), "--must-reach-report", join(tmp, "mr.json"), "--baseline", join(tmp, "b.json"), "--out", join(tmp, "m2.json")], true);
check("evaluate refuses a labels file that does not match the frozen hash", !bad.ok);
run("evaluate-g1b.mjs", ["--mode", "exploratory", "--labels", lp, "--labels-sha256", sha256(normalizeLf(labels)), "--pair-report", join(tmp, "pr.json"), "--must-reach-report", join(tmp, "mr.json"), "--baseline", join(tmp, "b.json"), "--out", join(tmp, "m3.json")]);
const ex = JSON.parse(readFileSync(join(tmp, "m3.json"), "utf8"));
check("exploratory output has no status fields", Object.values(ex.userImpact).every((v) => v.status === undefined) && Object.values(ex.reachability).every((v) => v.status === undefined) && /EXPLORATORY/.test(ex.note));

// ---------- labels.mjs validate and join ----------
const entry = w("entry.json", JSON.stringify({ "J1-S1": "X.a", "J1-S2": "X.b" }));
const changes = w("changes.json", JSON.stringify([
  { change_id: "C01", category: "leaf", file: "a.ts", symbol: "f@1", bodyStart: 2 },
  { change_id: "C02", category: "cosmetic", file: "b.ts", symbol: "g@1", bodyStart: 1 },
  { change_id: "C03", category: "unrelated", file: "c.ts", symbol: "h@1", bodyStart: 1 },
]));
const v1 = run("labels.mjs", ["validate", "--labels", lp, "--changes", changes, "--entrypoints", entry], true);
check("validate passes the consistent fixture", v1.ok, v1.out);
const badCosm = labels.replace("C02,cosmetic,b.ts,g@1,J1,J1-S1,not-impacted", "C02,cosmetic,b.ts,g@1,J1,J1-S1,impacted");
const v2 = run("labels.mjs", ["validate", "--labels", w("bad1.csv", badCosm), "--changes", changes, "--entrypoints", entry], true);
check("validate rejects a cosmetic change labeled impacted", !v2.ok && /cosmetic/.test(v2.out));
const noBasis = labels.replace("impacted,price changes", "impacted,");
const v3 = run("labels.mjs", ["validate", "--labels", w("bad2.csv", noBasis), "--changes", changes, "--entrypoints", entry], true);
check("validate rejects impacted without impact_basis", !v3.ok && /impact_basis/.test(v3.out));
const missing = labels.split("\n").slice(0, -2).join("\n") + "\n";
const v4 = run("labels.mjs", ["validate", "--labels", w("bad3.csv", missing), "--changes", changes, "--entrypoints", entry], true);
check("validate rejects a missing row", !v4.ok && /missing row/.test(v4.out));

// join: three runs for the journey; f@1 (lines 1-2, name f) executes in J1-S1 only
const runDoc = (extra = []) => JSON.stringify({ steps: { "J1-S1": { mapped: ["a.ts:1:f", ...extra] }, "J1-S2": { mapped: ["z.ts:5:other"] } } });
const r1 = w("r1.json", runDoc()), r2 = w("r2.json", runDoc()), r3 = w("r3.json", runDoc());
const runsJson = w("runs.json", JSON.stringify({ J1: [r1, r2, r3] }));
const joined = join(tmp, "joined.csv");
const j1 = run("labels.mjs", ["join", "--labels", lp, "--changes", changes, "--entrypoints", entry, "--runs", runsJson, "--out", joined], true);
check("join writes the file", j1.ok, j1.out);
if (j1.ok) {
  const rows = readFileSync(joined, "utf8").trim().split("\n");
  check("join marks f@1 executed in J1-S1 and not-executed in J1-S2", /C01.*J1-S1.*,executed$/.test(rows[1]) && /C01.*J1-S2.*,not-executed$/.test(rows[2]), rows.slice(1, 3).join(" | "));
}
// impacted but not executed without a chain must be rejected
const needChain = labels.replace("C01,leaf,a.ts,f@1,J1,J1-S2,not-impacted,,,", "C01,leaf,a.ts,f@1,J1,J1-S2,impacted,x changes,,");
const j2 = run("labels.mjs", ["join", "--labels", w("bad4.csv", needChain), "--changes", changes, "--entrypoints", entry, "--runs", runsJson, "--out", join(tmp, "joined2.csv")], true);
check("join rejects impacted and not-executed without a chain", !j2.ok && /chain/.test(j2.out), j2.out);

// a step whose coverage lives in another group of runs (J4-S2 inside the J1 runs) must still be found
const entry2 = w("entry2.json", JSON.stringify({ "J1-S1": "X.a", "J4-S2": "X.b" }));
const labels2 = labels.split("\n").map((l) => l.replace(",J1,J1-S2,", ",J4,J4-S2,")).join("\n");
const runDoc2 = JSON.stringify({ steps: { "J1-S1": { mapped: ["a.ts:1:f"] }, "J4-S2": { mapped: ["a.ts:1:f"] } } });
const g1 = [1, 2, 3].map((i) => w(`g1-${i}.json`, runDoc2));
const g4 = [1, 2, 3].map((i) => w(`g4-${i}.json`, JSON.stringify({ steps: {} })));
const j3 = run("labels.mjs", ["join", "--labels", w("l2.csv", labels2), "--changes", changes, "--entrypoints", entry2, "--runs", w("runs2.json", JSON.stringify({ J1: g1, J4: g4 })), "--out", join(tmp, "joined3.csv")], true);
check("join finds a step in another group of runs (J4-S2 in the J1 runs)", j3.ok && /C01.*J4-S2.*,executed$/m.test(readFileSync(join(tmp, "joined3.csv"), "utf8")), j3.out);

// ---------- m-a-checks i4 on a tiny per-test fixture ----------
const pt = (a) => JSON.stringify({ perTest: [{ seq: 1, phase: "gap", name: "beforeAll", mapped: ["x"] }, { seq: 2, phase: "test", name: "T", mapped: a }] });
const i4 = run("m-a-checks.mjs", ["i4", "--runs", [w("p1.json", pt(["a", "b"])), w("p2.json", pt(["a", "b"])), w("p3.json", pt(["a", "c"]))].join(",")]);
const i4r = JSON.parse(i4.out);
check("i4 reports one test with a differing delta (union 3, intersection 1)", i4r.testsWithDifferingDelta === 1 && i4r.rows[0].union === 3 && i4r.rows[0].intersection === 1, i4.out);

// ---------- registered seeds, review sample, I3a applicability, I3b sample (lock 6.3b and 7.2; DECISIONS rows dq, dt, du) ----------
const lib = await import("./lib.mjs");
check("registered gate seeds are the five owner values", JSON.stringify(lib.RESERVED_GATE_SEEDS) === JSON.stringify({ "must-reach": 20261210, "change-draw": 20261211, "review-sample": 20261212, i3a: 20261213, i3b: 20261214 }));
const pairs = (n) => Array.from({ length: n }, (_, i) => ({ file: "C" + String(i + 1).padStart(2, "0"), symbol: "J1-S" + ((i % 3) + 1) }));
const drawArgs = (cand, seed, k, mode, purpose, out) => ["--candidates", cand, "--seed", String(seed), "--k", String(k), "--mode", mode, "--purpose", purpose, "--out", join(tmp, out)];
const c25 = w("pairs25.json", JSON.stringify(pairs(25))), c25r = w("pairs25r.json", JSON.stringify(pairs(25).reverse())), c19 = w("pairs19.json", JSON.stringify(pairs(19))), c20 = w("pairs20.json", JSON.stringify(pairs(20)));
const d1 = run("draw.mjs", drawArgs(c25, 20261212, 20, "gate", "review-sample", "rs1.json"));
const d1r = run("draw.mjs", drawArgs(c25r, 20261212, 20, "gate", "review-sample", "rs1r.json"));
const rs1 = JSON.parse(readFileSync(join(tmp, "rs1.json"), "utf8")), rs1r = JSON.parse(readFileSync(join(tmp, "rs1r.json"), "utf8"));
check("review sample, gate seed 20261212, k 20 of 25 pairs: 20 distinct pairs", rs1.selected.length === 20 && new Set(rs1.selected.map((x) => x.file + "|" + x.symbol)).size === 20 && rs1.seed === 20261212 && rs1.purpose === "review-sample");
check("review sample does not depend on the order of the input list", rs1.selectedSha256 === rs1r.selectedSha256 && rs1.candidatesSha256 === rs1r.candidatesSha256);
check("review sample rejects another gate seed", !run("draw.mjs", drawArgs(c25, 20261211, 20, "gate", "review-sample", "rs2.json"), true).ok);
check("review sample rejects k other than 20 in gate mode", !run("draw.mjs", drawArgs(c25, 20261212, 19, "gate", "review-sample", "rs3.json"), true).ok);
const few = run("draw.mjs", drawArgs(c19, 20261212, 20, "gate", "review-sample", "rs4.json"), true);
check("review sample with 19 pairs stops and says it is not sufficient", !few.ok && /fewer than 20/.test(few.out) && !require_exists(join(tmp, "rs4.json")), few.out);
const d20 = run("draw.mjs", drawArgs(c20, 20261212, 20, "gate", "review-sample", "rs5.json"));
const rs5 = JSON.parse(readFileSync(join(tmp, "rs5.json"), "utf8"));
check("review sample with exactly 20 pairs takes all 20", rs5.selected.length === 20 && new Set(rs5.selected.map((x) => x.file)).size === 20);
for (const s of [20261210, 20261211, 20261212, 20261213, 20261214]) check("exploratory draw refuses reserved seed " + s, !run("draw.mjs", drawArgs(c25, s, 5, "exploratory", "review-sample", "ex" + s + ".json"), true).ok);
check("must-reach gate draw still needs 20261210", !run("draw.mjs", drawArgs(c25, 20261212, 5, "gate", "must-reach", "mr1.json"), true).ok && run("draw.mjs", drawArgs(c25, 20261210, 5, "gate", "must-reach", "mr2.json"), true).ok);
check("draw.mjs does not draw I3a or I3b (they are sampled in the converter)", !run("draw.mjs", drawArgs(c25, 20261213, 5, "gate", "i3a", "i3a1.json"), true).ok);
check("I3a applicability: 0 not applicable, 1 and 29 stop, 30 and 31 evaluate", lib.i3aApplicability(0) === "not-applicable" && lib.i3aApplicability(1) === "insufficient-pool-stop" && lib.i3aApplicability(29) === "insufficient-pool-stop" && lib.i3aApplicability(30) === "evaluate-30-of-30" && lib.i3aApplicability(31) === "evaluate-30-of-30");
const fns = [{ file: "b.ts", startOffset: 10, name: "g", cause: "x" }, { file: "a.ts", startOffset: 9, name: "f", cause: "y" }, { file: "a.ts", startOffset: 10, name: "f" }, { file: "a.ts", startOffset: 9, name: "f", cause: "z" }];
const fr = lib.i3bFrame(fns);
check("I3b frame: unique, ordinal by file then numeric offset, cause not in the key", JSON.stringify(fr) === JSON.stringify([{ file: "a.ts", symbol: "0000000009:f" }, { file: "a.ts", symbol: "0000000010:f" }, { file: "b.ts", symbol: "0000000010:g" }]), JSON.stringify(fr));
check("I3b frame is the same whatever the causes are", JSON.stringify(lib.i3bFrame(fns.map((f) => ({ ...f, cause: "other" })))) === JSON.stringify(fr) && JSON.stringify(lib.i3bFrame(fns.slice().reverse())) === JSON.stringify(fr));
const mk = (n) => lib.i3bFrame(Array.from({ length: n }, (_, i) => ({ file: "f" + (i % 7) + ".ts", startOffset: i * 3, name: "n" + i })));
const s200 = lib.i3bSelect(mk(200), 20261214), s201 = lib.i3bSelect(mk(201), 20261214), s201b = lib.i3bSelect(mk(201), 20261214), s201c = lib.i3bSelect(mk(201), 1);
check("I3b: 200 functions are all classified", s200.classifyAll === true && s200.selected.length === 200 && s200.frameCount === 200);
check("I3b: 201 functions give exactly 100, distinct, from the frame", s201.classifyAll === false && s201.selected.length === 100 && new Set(s201.selected.map((x) => x.file + x.symbol)).size === 100 && s201.frameCount === 201);
check("I3b: the same seed gives the same 100 (no new draw), another seed another selection", JSON.stringify(s201.selected) === JSON.stringify(s201b.selected) && JSON.stringify(s201.selected) !== JSON.stringify(s201c.selected));
const cv = (argv) => run("coverage-to-functions.mjs", ["--coverage-dir", "x", "--meta", "x", "--scope-root", "x", "--journey", "J", "--step-map", "x", "--out", join(tmp, "never.json"), ...argv], true);
check("converter, gate mode: refuses an I3a seed other than 20261213", /requires --i3-seed 20261213/.test(cv(["--mode", "gate", "--i3-seed", "7", "--i3b-seed", "20261214"]).out));
check("converter, gate mode: refuses an I3b seed other than 20261214", /requires --i3b-seed 20261214/.test(cv(["--mode", "gate", "--i3-seed", "20261213", "--i3b-seed", "8"]).out));
check("converter refuses a reserved seed without gate mode", /only with --mode gate/.test(cv(["--mode", "exploratory", "--i3-seed", "20261213", "--i3b-seed", "8"]).out) && /only with --mode gate/.test(cv(["--i3-seed", "20261212"]).out));
check("converter: --i3b-seed needs a mode, exploratory mode needs --i3b-seed", /needs --mode/.test(cv(["--i3-seed", "7", "--i3b-seed", "8"]).out) && /needs --i3b-seed/.test(cv(["--mode", "exploratory", "--i3-seed", "7"]).out));

console.log(failures === 0 ? "ALL SELF-TESTS PASSED" : `${failures} SELF-TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
