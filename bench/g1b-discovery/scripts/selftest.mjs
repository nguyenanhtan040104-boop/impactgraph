// Self-test of the G1b preparation scripts on SYNTHETIC data with hand-computed answers. It touches no Vendure file, no owner file and no ImpactGraph code,
// and writes only into a fresh temporary directory. Usage: node selftest.mjs
// It checks evaluate-g1b.mjs (formulas and denominators), labels.mjs (validate and join) and m-a-checks.mjs on tiny fixtures. Passing proves only that the
// scripts compute what these fixtures say, not that the protocol is right.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, unlinkSync, renameSync, symlinkSync } from "node:fs";
import { pathToFileURL } from "node:url";
const require_exists = (p) => existsSync(p);
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, normalizeLf, parseCsv, toCsv } from "./lib.mjs";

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
check("registered gate seeds are the five owner values", JSON.stringify(lib.RESERVED_GATE_SEEDS) === JSON.stringify({ "must-reach": 20261210, "change-draw": 20261211, "review-sample": 20261212, i3a: 20261215, i3b: 20261214 }));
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
for (const s of [20261210, 20261211, 20261212, 20261213, 20261214, 20261215]) check("exploratory draw refuses reserved seed " + s, !run("draw.mjs", drawArgs(c25, s, 5, "exploratory", "review-sample", "ex" + s + ".json"), true).ok);
check("must-reach gate draw needs seed 20261210 and, since row dy, the u decision", !run("draw.mjs", drawArgs(c25, 20261212, 5, "gate", "must-reach", "mr1.json"), true).ok && /STOP \(6\.6\)/.test(run("draw.mjs", drawArgs(c25, 20261210, 5, "gate", "must-reach", "mr2.json"), true).out));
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
check("converter, gate mode: refuses an I3a seed other than 20261215", /requires --i3-seed 20261215/.test(cv(["--mode", "gate", "--i3-seed", "7", "--i3b-seed", "20261214"]).out) && /requires --i3-seed 20261215/.test(cv(["--mode", "gate", "--i3-seed", "20261213", "--i3b-seed", "20261214"]).out));
check("converter, gate mode: refuses an I3b seed other than 20261214", /requires --i3b-seed 20261214/.test(cv(["--mode", "gate", "--i3-seed", "20261215", "--i3b-seed", "8"]).out));
check("converter refuses a reserved seed without gate mode", /only with --mode gate/.test(cv(["--mode", "exploratory", "--i3-seed", "20261213", "--i3b-seed", "8"]).out) && /only with --mode gate/.test(cv(["--mode", "exploratory", "--i3-seed", "20261215", "--i3b-seed", "8"]).out) && /only with --mode gate/.test(cv(["--i3-seed", "20261212"]).out));
check("converter: --i3b-seed needs a mode, exploratory mode needs --i3b-seed", /needs --mode/.test(cv(["--i3-seed", "7", "--i3b-seed", "8"]).out) && /needs --i3b-seed/.test(cv(["--mode", "exploratory", "--i3-seed", "7"]).out));

// ---------- I3b identities joined to cause and review entries (row dv) ----------
const ent = (file, off, name, cause, reason = "no-source-map-cache-entry") => ({ file, startOffset: off, name, cause, reason });
const mkEntries = (n) => Array.from({ length: n }, (_, i) => ent("f" + (i % 7) + ".ts", i * 3, "n" + i, i % 5 === 0 ? "anonymous-needs-review" : i % 5 === 1 ? "src-written-candidate" : lib.NO_REVIEW_CAUSE));
const b201 = lib.i3bBuild(mkEntries(201), 20261214), b200 = lib.i3bBuild(mkEntries(200), 20261214);
const idOf = (x) => x.file + "|" + x.symbol;
const causeOf = new Map(lib.i3bBuild(mkEntries(201), 1).all.map((x) => [idOf(x), x.cause]));
check("I3b build, 201 identities: frame 201, exactly 100 selected, not all classified", b201.identityCount === 201 && b201.selected.length === 100 && b201.classifyAll === false && new Set(b201.selected.map(idOf)).size === 100);
check("I3b build, 201: each selected identity carries its own cause", b201.selected.every((x) => x.cause === causeOf.get(idOf(x))));
check("I3b build, 201: the review list holds only selected identities that need review", b201.needsHumanReview.length === b201.selected.filter((x) => x.cause !== lib.NO_REVIEW_CAUSE).length && b201.needsHumanReview.every((x) => b201.selected.some((s) => idOf(s) === idOf(x)) && x.cause !== lib.NO_REVIEW_CAUSE));
check("I3b build, 201: the cause counts of the sample add up to 100 and those of the frame to 201", Object.values(b201.selectedCauseCounts).reduce((p, c) => p + c, 0) === 100 && Object.values(b201.frameCauseCounts).reduce((p, c) => p + c, 0) === 201);
check("I3b build, 201: the selection is the same whatever the order or the causes of the input", JSON.stringify(lib.i3bBuild(mkEntries(201).reverse(), 20261214).selected.map(idOf)) === JSON.stringify(b201.selected.map(idOf)));
check("I3b build, 200: all identities are selected and the review list is all non-generated ones", b200.classifyAll === true && b200.selected.length === 200 && b200.needsHumanReview.length === b200.all.filter((x) => x.cause !== lib.NO_REVIEW_CAUSE).length);
const twoPos = [ent("a.ts", 5, "f", "src-written-candidate"), ent("a.ts", 90, "f", "src-written-candidate"), ent("a.ts", 5, "f", "src-written-candidate", "source-map-unusable")];
check("two V8 positions with the same file, name and cause are two identities, the old grouping counts one", lib.i3bBuild(twoPos, 1).identityCount === 2 && lib.legacyKeyCount(twoPos) === 1);
check("the same identity seen again keeps its reasons, not a second identity", JSON.stringify(lib.i3bBuild(twoPos, 1).all.find((x) => x.startOffset === 5).reasons) === JSON.stringify(["no-source-map-cache-entry", "source-map-unusable"]));
let conflictErr = null; try { lib.i3bBuild([ent("a.ts", 5, "f", "src-written-candidate"), ent("a.ts", 5, "f", "tool-generated-no-source-counterpart")], 1); } catch (e) { conflictErr = e; }
check("a conflicting cause for the same identity stops the build and names it", conflictErr !== null && /conflicting cause/.test(conflictErr.message) && /a\.ts/.test(conflictErr.message) && conflictErr.conflicts.length === 1);
// converter end to end on a synthetic coverage file: 205 identities (202 written in the source, 2 generated at two positions, 1 anonymous), 203 by the old grouping
const fx = join(tmp, "fx"); mkdirSync(join(fx, "src"), { recursive: true });
const srcFns = Array.from({ length: 201 }, (_, i) => `function f${i}() {}`).join("\n") + "\n";
writeFileSync(join(fx, "src", "a.js"), srcFns);
const covFns = [...Array.from({ length: 201 }, (_, i) => ({ functionName: "f" + i, ranges: [{ startOffset: 10 + i * 20, endOffset: 25 + i * 20, count: 1 }] })), { functionName: "f0", ranges: [{ startOffset: 9000, endOffset: 9010, count: 1 }] }, { functionName: "gen", ranges: [{ startOffset: 9100, endOffset: 9110, count: 1 }] }, { functionName: "gen", ranges: [{ startOffset: 9200, endOffset: 9210, count: 1 }] }, { functionName: "", ranges: [{ startOffset: 9300, endOffset: 9310, count: 1 }] }];
mkdirSync(join(fx, "cov")); writeFileSync(join(fx, "cov", "c1.json"), JSON.stringify({ result: [{ scriptId: "1", url: pathToFileURL(join(fx, "src", "a.js")).href, functions: covFns }] }));
writeFileSync(join(fx, "meta.jsonl"), [{ seq: 1, pid: 1, phase: "gap", name: "(boot)", files: ["c1.json"] }, { seq: 2, pid: 1, phase: "test", name: "T", files: ["c1.json"] }].map((r) => JSON.stringify(r)).join("\n") + "\n");
writeFileSync(join(fx, "stepmap.json"), "{}");
const cvArgs = (extra, out) => ["--coverage-dir", join(fx, "cov"), "--meta", join(fx, "meta.jsonl"), "--scope-root", join(fx, "src"), "--journey", "J", "--step-map", join(fx, "stepmap.json"), "--i3-seed", "7", "--out", join(tmp, out), ...extra];
const m1 = run("coverage-to-functions.mjs", cvArgs(["--mode", "exploratory", "--i3b-seed", "8"], "fx-mode.json"), true);
const fxm = m1.ok ? JSON.parse(readFileSync(join(tmp, "fx-mode.json"), "utf8")) : null;
check("converter in a mode: 205 identities by V8 identity, 203 by the old grouping, reported separately", m1.ok && fxm.i3b.unmappedInScopeCount === 205 && fxm.i3b.legacy.unmappedInScopeCount === 203 && fxm.i3b.sample.frameCount === 205 && fxm.i3b.countBasis.startsWith("V8 identity"), m1.out);
check("converter in a mode: more than 200 gives a sample of exactly 100, and says it did not classify all", m1.ok && fxm.i3b.sample.selectedCount === 100 && fxm.i3b.sample.classifyAll === false);
check("converter in a mode: frame causes are 202 written, 2 generated, 1 anonymous", m1.ok && fxm.i3b.causeCounts["src-written-candidate"] === 202 && fxm.i3b.causeCounts["tool-generated-no-source-counterpart"] === 2 && fxm.i3b.causeCounts["anonymous-needs-review"] === 1);
check("converter in a mode: every selected identity has the cause of its function, and the review list is only from the sample", m1.ok && fxm.i3b.sample.selected.every((x) => x.cause === (x.name === "gen" ? "tool-generated-no-source-counterpart" : x.name === "" ? "anonymous-needs-review" : "src-written-candidate")) && fxm.i3b.needsHumanReview.length === fxm.i3b.sample.selected.filter((x) => x.cause !== "tool-generated-no-source-counterpart").length && fxm.i3b.needsHumanReview.every((x) => fxm.i3b.sample.selected.some((s) => s.file === x.file && s.symbol === x.symbol)));
check("converter in a mode: srcWrittenFilesInSample lists only files of selected identities", m1.ok && JSON.stringify(fxm.i3b.srcWrittenFilesInSample) === JSON.stringify([...new Set(fxm.i3b.sample.selected.filter((x) => x.cause === "src-written-candidate").map((x) => x.file))].sort()));
const m0 = run("coverage-to-functions.mjs", cvArgs([], "fx-nomode.json"), true);
const fx0 = m0.ok ? JSON.parse(readFileSync(join(tmp, "fx-nomode.json"), "utf8")) : null;
check("converter without --mode: old grouping (203), no mode field, no sample", m0.ok && fx0.i3b.unmappedInScopeCount === 203 && fx0.mode === undefined && fx0.i3b.sample === undefined && fx0.i3b.legacy === undefined, m0.out);
writeFileSync(join(fx, "cov", "c2.json"), JSON.stringify({ result: [{ scriptId: "1", url: pathToFileURL(join(fx, "src", "a.js")).href, functions: covFns.slice(0, 3) }] }));
writeFileSync(join(fx, "meta2.jsonl"), JSON.stringify({ seq: 1, pid: 1, phase: "gap", name: "(boot)", files: ["c2.json"] }) + "\n");
const m2 = run("coverage-to-functions.mjs", ["--coverage-dir", join(fx, "cov"), "--meta", join(fx, "meta2.jsonl"), "--scope-root", join(fx, "src"), "--journey", "J", "--step-map", join(fx, "stepmap.json"), "--i3-seed", "7", "--i3b-seed", "8", "--mode", "exploratory", "--out", join(tmp, "fx-small.json")], true);
const fxs = m2.ok ? JSON.parse(readFileSync(join(tmp, "fx-small.json"), "utf8")) : null;
check("converter in a mode, 3 identities: all classified, the review list holds all three", m2.ok && fxs.i3b.sample.classifyAll === true && fxs.i3b.sample.selectedCount === 3 && fxs.i3b.needsHumanReview.length === 3, m2.out);

// ---------- I3a across roots: whole-run stop rule (row dw) ----------
const conv = (name, pool, { notExact = 0, seed = 20261215, mode = "gate", applicability } = {}) => w(name + ".json", JSON.stringify({ mode, journey: "J4", scopeRoot: "root-" + name, i3a: { seed, poolSize: pool, sampleSize: pool === 0 ? 0 : Math.min(30, pool), notExact: Array.from({ length: notExact }, (_, i) => ({ key: "k" + i })), pass30of30: Math.min(30, pool) === 30 && notExact === 0, applicability: applicability ?? lib.i3aApplicability(pool) } }));
let n = 0;
const agg = (spec, mode = "gate") => { const out = join(tmp, "agg" + ++n + ".json"); const r = run("i3a-across-roots.mjs", ["--mode", mode, "--inputs", spec.map(([l, p]) => l + "=" + p).join(","), "--out", out], true); return { ...r, rec: existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null, out }; };
const p0a = conv("p0a", 0), p0b = conv("p0b", 0), p29 = conv("p29", 29), p30 = conv("p30", 30), p30bad = conv("p30bad", 30, { notExact: 1 }), p45 = conv("p45", 45), p1 = conv("p1", 1);
const g00 = agg([["A", p0a], ["B", p0b]]);
check("roots 0 and 0: the run stops, no pass is claimed, both are not applicable", !g00.ok && g00.rec.decision === "stop" && /cannot be evaluated/.test(g00.rec.reasons.join(" ")) && g00.rec.passedConversions.length === 0 && g00.rec.notApplicableConversions.length === 2 && /not claimed/.test(g00.rec.statement), g00.out);
const g029 = agg([["A", p0a], ["B", p29]]);
check("roots 0 and 29: the run stops for insufficient pool, nothing reduced", !g029.ok && g029.rec.decision === "stop" && g029.rec.conversions[1].result === "stop-insufficient-pool" && g029.rec.conversions[1].sampleSize === 29 && g029.rec.passedConversions.length === 0);
const g030 = agg([["A", p0a], ["B", p30]]);
check("roots 0 and 30 with 30 of 30: the run continues; I3a passed on B only; A is not applicable and not counted", g030.ok && g030.rec.decision === "continue" && JSON.stringify(g030.rec.passedConversions) === '["B"]' && JSON.stringify(g030.rec.notApplicableConversions) === '["A"]' && /listed in passedConversions only/.test(g030.rec.statement));
const gbad = agg([["A", p0a], ["B", p30bad]]);
check("roots 0 and 30 where the 30 is not 30 of 30: the run stops, no new draw, nothing passed", !gbad.ok && gbad.rec.decision === "stop" && gbad.rec.conversions[1].result === "stop-not-30-of-30" && gbad.rec.passedConversions.length === 0 && /no new draw/.test(gbad.rec.reasons.join(" ")));
const gmix = agg([["A", p30], ["B", p30bad]]);
check("a failing root stops the run although another root is 30 of 30", !gmix.ok && gmix.rec.decision === "stop" && JSON.stringify(gmix.rec.passedConversions) === '["A"]' && gmix.rec.conversions[1].result === "stop-not-30-of-30");
const gOne = agg([["A", p1], ["B", p45]]);
check("a root of 1 function stops the run even when another root has 45", !gOne.ok && gOne.rec.decision === "stop" && gOne.rec.conversions[0].result === "stop-insufficient-pool");
check("two roots of 30 and 45, both 30 of 30: continue", agg([["A", p30], ["B", p45]]).ok);
const withU = w("withu.json", JSON.stringify({ mode: "gate", journey: "J4", scopeRoot: "empty-root", steps: { "J4-S1": { mappedCount: 0, unmappedInScopeCount: 26, unmappedShare_u: 1 } }, i3b: { countBasis: "V8 identity: file, V8 start offset, V8 function name", unmappedInScopeCount: 39, causeCounts: { "anonymous-needs-review": 25 }, needsHumanReview: new Array(31).fill({}), sample: { classifyAll: true, selectedCount: 39 } }, i3a: { seed: 20261215, poolSize: 0, sampleSize: 0, notExact: [], pass30of30: false, applicability: "not-applicable" } }));
const gu = agg([["E", withU], ["B", p30]]);
check("a root of pool 0 keeps its own u and I3b in the record while the run continues; no max over roots appears", gu.ok && gu.rec.decision === "continue" && gu.rec.conversions[0].uPerStep["J4-S1"].unmappedShare_u === 1 && gu.rec.conversions[0].i3b.unmappedInScopeCount === 39 && gu.rec.conversions[0].i3b.needsHumanReviewCount === 31 && !/unmappedShare_u/.test(JSON.stringify({ ...gu.rec, conversions: undefined })) && /does not mean/.test(gu.rec.statement) && JSON.stringify(gu.rec.conversions[1].uPerStep) === "{}");
check("every conversion carries the sha256 of its file and its own pool", g030.rec.conversions.every((c, i) => c.fileSha256 === sha256(readFileSync([p0a, p30][i], "utf8")) && c.poolSize === [0, 30][i]));
check("the record is not overwritten", !run("i3a-across-roots.mjs", ["--mode", "gate", "--inputs", "A=" + p30, "--out", g030.out], true).ok && JSON.parse(readFileSync(g030.out, "utf8")).decision === "continue");
const aggBad = (name, spec, mode = "gate") => { const out = join(tmp, "bad-" + name + ".json"); const r = run("i3a-across-roots.mjs", ["--mode", mode, "--inputs", spec.map(([l, p]) => l + "=" + p).join(","), "--out", out], true); return !r.ok && !existsSync(out) && /Error:/.test(r.out); };
check("gate mode refuses a conversion written with another mode", aggBad("mode", [["A", conv("expl", 30, { mode: "exploratory", seed: 7 })]]));
check("gate mode refuses an I3a seed other than 20261215", aggBad("seed", [["A", conv("sd", 30, { seed: 7 })]]));
check("exploratory mode refuses a reserved gate seed", aggBad("res", [["A", conv("rs", 30, { mode: "exploratory", seed: 20261213 })]], "exploratory") && aggBad("res2", [["A", conv("rs2", 30, { mode: "exploratory", seed: 20261215 })]], "exploratory"));
check("a conversion whose applicability does not match its pool is refused", aggBad("app", [["A", conv("ap", 0, { applicability: "evaluate-30-of-30" })]]));
check("a duplicate label is refused", aggBad("dup", [["A", p30], ["A", p45]]));
check("a conversion written without --mode is refused", aggBad("nomode", [["A", w("nomode.json", JSON.stringify({ i3a: { seed: 7, poolSize: 30, sampleSize: 30, notExact: [], pass30of30: true } }))]]));

// ---------- u report and the mandatory stop before the must-reach draw (row dy) ----------
const uconv = (name, steps, { mode = "gate", seed = 20261215 } = {}) => w(name + ".json", JSON.stringify({ mode, journey: "J4", scopeRoot: "root-" + name, steps, i3a: { seed, poolSize: 30, sampleSize: 30, notExact: [], pass30of30: true, applicability: "evaluate-30-of-30" }, i3b: { countBasis: "V8 identity: file, V8 start offset, V8 function name", unmappedInScopeCount: 39, causeCounts: { "anonymous-needs-review": 25 }, needsHumanReview: [{}, {}], srcWrittenFiles: ["a.ts"], sample: { classifyAll: true, selectedCount: 39 } } }));
const S1 = { "J4-S1": { mappedCount: 0, unmappedInScopeCount: 26, unmappedShare_u: 1 }, "J4-S2": { mappedCount: 0, unmappedInScopeCount: 0, unmappedShare_u: null } };
const S2 = { "J4-S1": { mappedCount: 90, unmappedInScopeCount: 10, unmappedShare_u: 0.1 }, "J4-S2": { mappedCount: 50, unmappedInScopeCount: 0, unmappedShare_u: 0 } };
const uA = uconv("ua", S1), uB = uconv("ub", S2);
const mkRec = (name, spec) => { const out = join(tmp, name + ".json"); const r = run("i3a-across-roots.mjs", ["--mode", "gate", "--inputs", spec.map(([l, p]) => l + "=" + p).join(","), "--out", out], true); return { out, ok: r.ok, rec: JSON.parse(readFileSync(out, "utf8")) }; };
const i3aRec = mkRec("i3arec", [["op-r1-ws", uA], ["op-r1-clone", uB]]).out;
const rep = (spec, extra = [], mode = "gate") => { const out = join(tmp, "urep" + ++n + ".json"); const md = join(tmp, "urep" + n + ".md"); const r = run("u-report.mjs", ["--mode", mode, "--inputs", spec.map(([l, p]) => l + "=" + p).join(","), "--out", out, "--md", md, ...extra], true); return { ...r, text: r.out, out, md, rep: existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null }; };
const ur = rep([["op-r1-ws", uA], ["op-r1-clone", uB]], ["--i3a-record", i3aRec]);
check("u report: one row per conversion and step, 1 and null kept as written, nothing aggregated", ur.ok && ur.rep.rows.length === 4 && ur.rep.rows.find((r) => r.label === "op-r1-ws" && r.step === "J4-S1").u === 1 && ur.rep.rows.find((r) => r.label === "op-r1-ws" && r.step === "J4-S2").u === null && !/max|cap":|threshold|pass":/i.test(JSON.stringify(ur.rep.rows)) && ur.rep.i3aRecordSha256 === sha256(readFileSync(i3aRec, "utf8")), ur.out);
check("u report: the markdown shows 1 and null and the I3b summary per conversion", /\| op-r1-ws \| J4-S1 \| 0 \| 26 \| 1 \|/.test(readFileSync(ur.md, "utf8")) && /null \(no function\)/.test(readFileSync(ur.md, "utf8")) && /39 \(V8 identity/.test(readFileSync(ur.md, "utf8")));
check("u report: refuses a conversion whose u does not match its counts, a non-gate file, a gate report without the I3a record", !rep([["x", uconv("ubad", { "J4-S1": { mappedCount: 90, unmappedInScopeCount: 10, unmappedShare_u: 0.5 } })]], ["--i3a-record", i3aRec]).ok && !rep([["x", uconv("uexp", S2, { mode: "exploratory", seed: 7 })]], ["--i3a-record", i3aRec]).ok && !rep([["x", uB]]).ok);
const reportSha = sha256(readFileSync(ur.out, "utf8"));
// DECISIONS rows are read from the commit HEAD of a git repository (row dz): the selftest uses a throwaway repository inside the temporary folder.
const repo = join(tmp, "gitrepo"); mkdirSync(repo);
const gitc = (...argv) => execFileSync("git", ["-C", repo, "-c", "user.name=selftest", "-c", "user.email=selftest@example.invalid", "-c", "core.autocrlf=false", ...argv], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
gitc("init", "-q");
const decText = (rowText) => "| a | x | y | z |\n" + rowText + "\n| b | x | y | z |\n";
const decUncommitted = (name, rowText) => { const p = join(repo, name + ".md"); writeFileSync(p, decText(rowText)); return p; };
const dec = (name, rowText) => { const p = decUncommitted(name, rowText); gitc("add", name + ".md"); gitc("commit", "-q", "-m", name); return p; };
const rowNo = `| dz | **u: no cap** | u-report-sha256: ${reportSha}; u-decision: no cap; reason: written by the owner | rows dy |`;
const rowCap = `| dz | **u: cap** | u-report-sha256: ${reportSha}; u-decision: cap 0.05; u-application: applies to each root separately, a root of pool 0 and a null u are not capped, they are reported | rows dy |`;
const dNo = dec("decNo", rowNo), dCap = dec("decCap", rowCap);
const ud = (decisions, row, report = ur.out) => lib.readUDecision({ reportPath: report, decisionsPath: decisions, rowId: row });
const tryUd = (f) => { try { f(); return null; } catch (e) { return e.message; } };
check("u decision: a row with the report hash and 'no cap' is read as no cap", ud(dNo, "dz").cap === null && ud(dNo, "dz").reportSha256 === reportSha);
check("u decision: a row with 'cap 0.05' and its application is read as a cap of 0.05", ud(dCap, "dz").cap === 0.05 && /each root separately/.test(ud(dCap, "dz").application));
check("u decision: stops without the row, with the wrong report hash, without a decision mark, with two marks, a cap without application", /no row "dq9"/.test(tryUd(() => ud(dNo, "dq9")) ?? "") && /does not name this u report/.test(tryUd(() => ud(dec("decWrong", rowNo.replace(reportSha, "0".repeat(64))), "dz")) ?? "") && /exactly one/.test(tryUd(() => ud(dec("decNone", `| dz | x | u-report-sha256: ${reportSha}; reason only | r |`), "dz")) ?? "") && /exactly one/.test(tryUd(() => ud(dec("decTwo", rowNo.replace("reason", "u-decision: cap 0.1; reason")), "dz")) ?? "") && /u-application/.test(tryUd(() => ud(dec("decNoApp", rowCap.replace(/; u-application:[^|]+/, "")), "dz")) ?? ""));
check("u decision: stops on a report that is not gate mode or whose rows hash is wrong", /not a gate-mode/.test(tryUd(() => ud(dNo, "dz", w("repx.json", JSON.stringify({ kind: "u-report", mode: "exploratory", rows: [] })))) ?? "") && /rows hash/.test(tryUd(() => ud(dNo, "dz", w("repy.json", JSON.stringify({ ...ur.rep, rows: [] })))) ?? ""));
const gateDraw = (extra, out) => run("draw.mjs", [...drawArgs(c25, 20261210, 5, "gate", "must-reach", out), ...extra], true);
const mrSum = (name, row) => w(name + ".json", JSON.stringify({ uDecision: row }));
const info = ud(dNo, "dz");
const sumOk = mrSum("sumok", { rowId: "dz", rowSha256: info.rowSha256, reportSha256: info.reportSha256, cap: null });
check("gate must-reach draw: stops without the u decision flags", /STOP \(6\.6\)/.test(gateDraw([], "g0.json").out) && !existsSync(join(tmp, "g0.json")));
check("gate must-reach draw: stops when the row is missing, and when the candidate summary was not written under this row", /no row/.test(gateDraw(["--u-report", ur.out, "--decisions", dNo, "--u-decision-row", "dq9", "--must-reach-summary", sumOk], "g1.json").out) && /not written under this u decision/.test(gateDraw(["--u-report", ur.out, "--decisions", dNo, "--u-decision-row", "dz", "--must-reach-summary", mrSum("sumbad", { rowId: "dz", rowSha256: "0".repeat(64), reportSha256: info.reportSha256 })], "g2.json").out));
check("gate must-reach draw: a cap row is refused (application to two roots not scripted)", /not scripted/.test(gateDraw(["--u-report", ur.out, "--decisions", dCap, "--u-decision-row", "dz", "--must-reach-summary", sumOk], "g3.json").out));
const gOk = gateDraw(["--u-report", ur.out, "--decisions", dNo, "--u-decision-row", "dz", "--must-reach-summary", sumOk], "g4.json");
const gOkRec = gOk.ok ? JSON.parse(readFileSync(join(tmp, "g4.json"), "utf8")) : null;
check("gate must-reach draw: with the no-cap row, the report and its summary it draws, and records the row and report hashes", gOk.ok && gOkRec.seed === 20261210 && gOkRec.uDecision.rowSha256 === info.rowSha256 && gOkRec.uDecision.reportSha256 === reportSha && gOkRec.uDecision.cap === null, gOk.out);
check("exploratory must-reach draw is not affected by the u decision", run("draw.mjs", drawArgs(c25, 5, 5, "exploratory", "must-reach", "ex-mr.json"), true).ok);
const mrGate = (extra) => run("must-reach.mjs", ["--runs", "a,b,c", "--out-dir", join(tmp, "mrout"), "--mode", "gate", ...extra], true).out;
check("must-reach.mjs gate mode: stops without the decision, refuses --u-cap, refuses a cap row; a no-cap row passes the stop and fails later on the missing runs", /STOP \(6\.6\)/.test(mrGate([])) && /not from --u-cap/.test(mrGate(["--u-cap", "0.02"])) && /not scripted yet/.test(mrGate(["--u-report", ur.out, "--decisions", dCap, "--u-decision-row", "dz"])) && !/STOP \(6/.test(mrGate(["--u-report", ur.out, "--decisions", dNo, "--u-decision-row", "dz"])));

// ---------- row dz: the I3a record must cover the same conversions and say continue; the decision row must be in the commit HEAD ----------
const sA = mkRec("recstop", [["A", conv("z29", 29)], ["B", p0a]]);
check("u report: an I3a record that stopped the run gives no report", sA.rec.decision === "stop" && !rep([["A", conv("z29", 29)], ["B", p0a]], ["--i3a-record", sA.out]).ok && /does not say that the run continues/.test(rep([["A", conv("z29", 29)], ["B", p0a]], ["--i3a-record", sA.out]).text));
check("u report: an I3a record of a run with no pool of 30 or more gives no report", /does not say that the run continues/.test(rep([["A", p0a], ["B", p0b]], ["--i3a-record", mkRec("recnone", [["A", p0a], ["B", p0b]]).out]).text));
const uA2 = uconv("ua2", S1), uB2 = uconv("ub2", S2), uC2 = uconv("uc2", S2);
const recAB = mkRec("recab", [["op-r1-ws", uA2], ["op-r1-clone", uB2]]).out;
const missingConv = rep([["op-r1-ws", uA2]], ["--i3a-record", recAB]);
check("u report: a conversion missing from the inputs is refused and named", !missingConv.ok && /missing: op-r1-clone/.test(missingConv.text) && missingConv.rep === null);
const extra = rep([["op-r1-ws", uA2], ["op-r1-clone", uB2], ["op-r2-ws", uC2]], ["--i3a-record", recAB]);
check("u report: an extra conversion in the inputs is refused and named", !extra.ok && /extra: op-r2-ws/.test(extra.text) && extra.rep === null);
const uChanged = w("uchanged.json", readFileSync(uB2, "utf8").replace('"scopeRoot"', '"scopeRoot": "x", "scopeRoot2"'));
const hashBad = rep([["op-r1-ws", uA2], ["op-r1-clone", uChanged]], ["--i3a-record", recAB]);
check("u report: a conversion file with another sha256 than the I3a record gives is refused", !hashBad.ok && /does not have the sha256 the I3a record gives/.test(hashBad.text) && hashBad.rep === null);
const recEdited = w("recedited.json", JSON.stringify({ ...JSON.parse(readFileSync(sA.out, "utf8")), decision: "continue", reasons: [] }));
check("u report: an I3a record edited to say continue is refused (its own conversions still say stop)", /does not say that the run continues/.test(rep([["A", conv("z29", 29)], ["B", p0a]], ["--i3a-record", recEdited]).text));
const recNoKind = w("recnokind.json", JSON.stringify({ ...JSON.parse(readFileSync(recAB, "utf8")), kind: undefined }));
const recExpl = w("recexpl.json", JSON.stringify({ ...JSON.parse(readFileSync(recAB, "utf8")), mode: "exploratory" }));
check("u report: a record that is not from i3a-across-roots, or of another mode, is refused", !rep([["op-r1-ws", uA2], ["op-r1-clone", uB2]], ["--i3a-record", recNoKind]).ok && /not an output/.test(rep([["op-r1-ws", uA2], ["op-r1-clone", uB2]], ["--i3a-record", recNoKind]).text) && /another|not gate|mode exploratory/.test(rep([["op-r1-ws", uA2], ["op-r1-clone", uB2]], ["--i3a-record", recExpl]).text));
check("u report: the same conversions with their record give a report", rep([["op-r1-ws", uA2], ["op-r1-clone", uB2]], ["--i3a-record", recAB]).ok);
const uncommitted = decUncommitted("decUnc", rowNo);
check("u decision: a row only on disk (file not tracked) does not unlock", /not a tracked file/.test(tryUd(() => ud(uncommitted, "dz")) ?? ""));
gitc("add", "decUnc.md");
check("u decision: a row only staged (not in HEAD) does not unlock", /not in the commit HEAD/.test(tryUd(() => ud(uncommitted, "dz")) ?? ""));
gitc("commit", "-q", "-m", "decUnc");
check("u decision: once committed the same row unlocks and the HEAD commit is recorded", ud(uncommitted, "dz").cap === null && /^[0-9a-f]{40}$/.test(ud(uncommitted, "dz").headCommit));
writeFileSync(uncommitted, decText(rowNo).replace("reason: written", "reason: edited after the commit, written"));
check("u decision: a row edited after the commit (text differs from HEAD) does not unlock", /not the text in the commit HEAD/.test(tryUd(() => ud(uncommitted, "dz")) ?? ""));
writeFileSync(uncommitted, decText(rowNo) + rowCap.replace("| dz |", "| dq1 |") + "\n");
check("u decision: a new row added only on disk does not unlock, although the file is tracked", /not in the commit HEAD/.test(tryUd(() => ud(uncommitted, "dq1")) ?? "") && ud(uncommitted, "dz").cap === null);
writeFileSync(uncommitted, decText(rowNo) + rowNo + "\n");
check("u decision: a repeated row id is refused", /appears 2 times/.test(tryUd(() => ud(uncommitted, "dz")) ?? ""));
check("u decision: a file outside any git repository does not unlock", /not a tracked file/.test(tryUd(() => ud(w("decOutside.md", decText(rowNo)), "dz")) ?? ""));
const sumOk2 = mrSum("sumok2", { rowId: "dz", rowSha256: ud(dNo, "dz").rowSha256, reportSha256: ud(dNo, "dz").reportSha256, cap: null });
const uncommitted2 = decUncommitted("decUnc2", rowNo);
check("gate must-reach draw: a decision row that is not committed does not unlock the draw", /not a tracked file/.test(gateDraw(["--u-report", ur.out, "--decisions", uncommitted2, "--u-decision-row", "dz", "--must-reach-summary", sumOk2], "g5.json").out) && !existsSync(join(tmp, "g5.json")));
check("must-reach.mjs gate mode: a decision row that is not committed does not unlock the candidates", /not a tracked file/.test(mrGate(["--u-report", ur.out, "--decisions", uncommitted2, "--u-decision-row", "dz"])));

// ---------- src tree hash and attempts of a gate run (rows ea; lock 3.3a, 3.3b) ----------
const sth = await import("./src-tree-hash.mjs");
const mkTree = (name, files) => { const root = join(tmp, name); for (const [p, c] of Object.entries(files)) { const full = join(root, p); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, c); } return root; };
const tree = { "b/z.ts": "zz\r\nline\n", "a.ts": "aa", "b/a.ts": "" };
const t1 = mkTree("tree1", tree), t2 = mkTree("tree2", Object.fromEntries(Object.entries(tree).reverse()));
const expectLines = [["a.ts", "aa"], ["b/a.ts", ""], ["b/z.ts", "zz\r\nline\n"]].map(([p, c]) => p + "\t" + sha256(Buffer.from(c)) + "\t" + Buffer.byteLength(c) + "\n").join("");
const tr1 = sth.treeRecord(t1), tr2 = sth.treeRecord(t2);
check("tree hash: the sha256 of the lines path TAB sha256 TAB size, sorted by path, bytes as on disk (CRLF kept)", tr1.treeSha256 === sha256(expectLines) && tr1.fileCount === 3 && tr1.totalBytes === 2 + 0 + 9);
check("tree hash: the same whatever the order in which the files were created", tr1.treeSha256 === tr2.treeSha256);
mkdirSync(join(t2, "emptydir"));
check("tree hash: an empty directory has no effect", sth.treeRecord(t2).treeSha256 === tr1.treeSha256);
const mut = (name, f) => { const root = mkTree(name, tree); f(root); return sth.treeRecord(root); };
check("tree hash: a changed byte, an added file, a removed file and a renamed file each change it", mut("tm1", (r) => writeFileSync(join(r, "a.ts"), "ab")).treeSha256 !== tr1.treeSha256 && mut("tm2", (r) => writeFileSync(join(r, "new.ts"), "")).treeSha256 !== tr1.treeSha256 && mut("tm3", (r) => unlinkSync(join(r, "a.ts"))).treeSha256 !== tr1.treeSha256 && mut("tm4", (r) => renameSync(join(r, "a.ts"), join(r, "c.ts"))).treeSha256 !== tr1.treeSha256 && mut("tm5", (r) => writeFileSync(join(r, "a.ts"), "aa\r\n")).treeSha256 !== tr1.treeSha256);
const cmpR = sth.compareRecords(tr1, mut("tm6", (r) => { writeFileSync(join(r, "a.ts"), "ab"); writeFileSync(join(r, "n.ts"), ""); unlinkSync(join(r, "b/a.ts")); }));
check("tree compare: names the changed, added and removed paths", cmpR.equal === false && JSON.stringify(cmpR.changed) === '["a.ts"]' && JSON.stringify(cmpR.onlyInB) === '["n.ts"]' && JSON.stringify(cmpR.onlyInA) === '["b/a.ts"]' && sth.compareRecords(tr1, tr2).equal);
const outTree = join(tmp, "tree-out.json");
const cliT = run("src-tree-hash.mjs", ["hash", "--root", t1, "--out", outTree]);
check("tree hash: the command writes the record and does not overwrite it", JSON.parse(readFileSync(outTree, "utf8")).treeSha256 === tr1.treeSha256 && !run("src-tree-hash.mjs", ["hash", "--root", t1, "--out", outTree], true).ok);
check("tree compare: exit 0 for equal records and 2 for different ones", run("src-tree-hash.mjs", ["compare", "--a", outTree, "--b", outTree], true).ok && (() => { const o2 = join(tmp, "tree-out2.json"); run("src-tree-hash.mjs", ["hash", "--root", mut("tm7", (r) => writeFileSync(join(r, "a.ts"), "x")) && join(tmp, "tm7"), "--out", o2]); return !run("src-tree-hash.mjs", ["compare", "--a", outTree, "--b", o2], true).ok; })());
let linkOk = true; const lroot = mkTree("treelink", { "a.ts": "aa" }); try { symlinkSync(join(lroot, "a.ts"), join(lroot, "link.ts")); } catch { linkOk = null; }
if (linkOk) check("tree hash: a symbolic link stops the script", /symbolic link/.test(tryUd(() => sth.treeRecord(lroot)) ?? "")); else console.log("skip tree hash symbolic link (the system does not allow creating one here)");
const grepo = join(tmp, "gitrepo2"); mkdirSync(join(grepo, "src"), { recursive: true });
const g2 = (...argv) => execFileSync("git", ["-C", grepo, "-c", "user.name=selftest", "-c", "user.email=selftest@example.invalid", "-c", "core.autocrlf=false", ...argv], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
g2("init", "-q"); writeFileSync(join(grepo, "src", "t.ts"), "t"); writeFileSync(join(grepo, "src", "u.ts"), "u"); g2("add", "."); g2("commit", "-q", "-m", "x");
writeFileSync(join(grepo, "src", "stray.ts"), "s"); unlinkSync(join(grepo, "src", "u.ts"));
const gr = sth.treeRecord(join(grepo, "src"), { clone: grepo, gitPrefix: "src" });
check("tree hash with git: a file on disk but not tracked and a tracked file missing are written, not hidden", gr.git.trackedCount === 2 && JSON.stringify(gr.git.onDiskNotTracked) === '["stray.ts"]' && JSON.stringify(gr.git.trackedNotOnDisk) === '["u.ts"]' && gr.fileCount === 2);
// attempts
const ga = (argv, allowFail = true) => run("gate-attempt.mjs", argv, allowFail);
const runsDir = join(tmp, "runs"); mkdirSync(runsDir);
const A1 = join(runsDir, "attempt-1"), A2 = join(runsDir, "attempt-2");
check("attempt: attempt 1 opens, writes attempt-open.json and cannot be opened again", ga(["open", "--runs-dir", runsDir, "--attempt", "1"]).ok && existsSync(join(A1, "attempt-open.json")) && /already exists/.test(ga(["open", "--runs-dir", runsDir, "--attempt", "1"]).out));
check("attempt: attempt 2 is refused while attempt 1 is not closed", /not closed/.test(ga(["open", "--runs-dir", runsDir, "--attempt", "2"]).out) && !existsSync(A2));
writeFileSync(join(A1, "coverage-1.txt"), "cov"); writeFileSync(join(A1, "step.txt"), "s");
check("attempt: a completed attempt without its environment record is refused", /needs environment-record\.json/.test(ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]).out) && !existsSync(join(A1, "attempt-closed.json")));
const tplRec = readFileSync(join(here, "..", "TEMPLATE_gate_environment_record.json"), "utf8");
writeFileSync(join(A1, "environment-record.json"), tplRec);
check("attempt: the unfilled template does not make a completed attempt", /not filled/.test(ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]).out));
const fillRec = (rec) => { const f = (v) => (typeof v === "string" && v.startsWith("<fill") ? "x" : Array.isArray(v) ? v : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, f(x)])) : v); return f(rec); };
const PIN = "13b5a596ca20c251c4e0005a091cc2d7354021e3";
const filled = fillRec(JSON.parse(tplRec)); filled.attempt = 1; filled.previousAttempt = null; filled.cloneReuse = null; filled.vendure.commit = PIN;
// row ef: the three step map checks. The expected values are written here as literals, apart from the script, so a wrong constant in the script is caught.
const RAW_MAP = "1a5ec061b69454163603f779e9cf20df233b5a72c769c9e4fc6999efd3da50a8", REVIEW_HASH = "937dde323f9e9d121b7b89c81932c63a0be7b1684d90d56322232e13ba8234fd";
const STATEMENT = "coordinating Codex chat; AI; non-blind; completeness only; not A1 reviewer R or human Vendure review";
filled.stepMap = { writer: "x", date: "x", sha256: RAW_MAP, statementOfWhatWriterHasSeen: "x", reviewer: STATEMENT + ". Reference: DECISIONS row ed, ai-step-map/COMPLETENESS_REVIEW.md, SHA-256 " + REVIEW_HASH };
check("attempt: a record whose commit is not the pinned one is refused", /vendure\.commit is not the pinned/.test((writeFileSync(join(A1, "environment-record.json"), JSON.stringify({ ...filled, vendure: { ...filled.vendure, commit: "abc" } })), ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]).out)));
check("attempt: cloneReuse other than null is refused for attempt 1", /cloneReuse must be null/.test((writeFileSync(join(A1, "environment-record.json"), JSON.stringify({ ...filled, cloneReuse: { reused: false } })), ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]).out)));
check("attempt: an empty or too short reason code does not close an attempt", /clear reason/.test(ga(["close", "--attempt-dir", A1, "--status", "stopped", "--reason-code", " "]).out) && !existsSync(join(A1, "attempt-closed.json")));
writeFileSync(join(A1, "environment-record.json"), JSON.stringify({ ...filled, inputsFromOtherAttempts: ["attempt-0/x"] }));
check("attempt: data taken from another attempt is refused", /inputsFromOtherAttempts must be \[\]/.test(ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]).out));
writeFileSync(join(A1, "environment-record.json"), JSON.stringify({ ...filled, seeds: { ...filled.seeds, mustReach: { value: 7, registeredOn: "x" } } }));
check("attempt: a seed other than the registered one is refused", /seeds\.mustReach\.value/.test(ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]).out));
writeFileSync(join(A1, "environment-record.json"), JSON.stringify({ ...filled, extraField: 1 }));
check("attempt: a field that is not in the template is refused", /extraField is not in the template/.test(ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]).out));
const smTry = (sm) => { writeFileSync(join(A1, "environment-record.json"), JSON.stringify({ ...filled, stepMap: sm })); return ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]); };
const smDel = (k) => { const o = { ...filled.stepMap }; delete o[k]; return o; };
{
  const gam = await import("./gate-attempt.mjs");
  check("step map: the constants in the script are the hashes and the statement of row ed, and the report on disk has that hash", gam.STEP_MAP_RAW_SHA256 === RAW_MAP && gam.COMPLETENESS_REVIEW_SHA256 === REVIEW_HASH && gam.REVIEWER_STATEMENT === STATEMENT && sha256(readFileSync(join(here, "..", "ai-step-map", "COMPLETENESS_REVIEW.md"))) === REVIEW_HASH);
  const r0 = smTry({ ...filled.stepMap, sha256: sha256("another map") });
  check("step map: a stepMap.sha256 that is not the raw map hash of row ed stops the close and names both", !r0.ok && /stepMap\.sha256 is/.test(r0.out) && r0.out.includes(RAW_MAP) && !existsSync(join(A1, "attempt-closed.json")));
  check("step map: a missing, upper-case or empty stepMap.sha256 is refused", /stepMap\.sha256 is/.test(smTry(smDel("sha256")).out) && /stepMap\.sha256 is/.test(smTry({ ...filled.stepMap, sha256: RAW_MAP.toUpperCase() }).out) && /stepMap\.sha256 is/.test(smTry({ ...filled.stepMap, sha256: "" }).out));
  check("step map: a reviewer that is missing or empty is refused", /stepMap\.reviewer/.test(smTry(smDel("reviewer")).out) && /stepMap\.reviewer must start with/.test(smTry({ ...filled.stepMap, reviewer: "" }).out));
  check("step map: a reviewer that says blind, human Vendure review, reviewer R, a name, or no completeness-only limit is refused", [STATEMENT.replace("non-blind", "blind"), "human Vendure review", "A1 reviewer R", "Alice", STATEMENT.replace("; completeness only", ""), STATEMENT.replace("AI; ", ""), STATEMENT.replace("; not A1 reviewer R or human Vendure review", "")].every((v) => /stepMap\.reviewer must start with/.test(smTry({ ...filled.stepMap, reviewer: v }).out)));
  check("step map: the statement placed after other text is refused (it must come first)", /stepMap\.reviewer must start with/.test(smTry({ ...filled.stepMap, reviewer: "Alice, then " + STATEMENT }).out));
  check("step map: an unfilled placeholder in stepMap.reviewer or stepMap.sha256 is refused as not filled", /stepMap\.reviewer is not filled/.test(smTry({ ...filled.stepMap, reviewer: "<fill: x>" }).out) && /stepMap\.sha256 is not filled/.test(smTry({ ...filled.stepMap, sha256: "<fill>" }).out));
  const fakeReview = join(tmp, "fake-review.md"); writeFileSync(fakeReview, "not the report");
  check("step map: a review report whose hash is not the one of row ed, or that is missing, is refused", gam.checkStepMap(filled, fakeReview).some((p) => /COMPLETENESS_REVIEW\.md has sha256/.test(p)) && gam.checkStepMap(filled, join(tmp, "no-such-review.md")).some((p) => /is missing/.test(p)) && gam.checkEnvironmentRecord(filled, 1, null, { reviewFile: fakeReview }).some((p) => /COMPLETENESS_REVIEW\.md has sha256/.test(p)));
  check("step map: a right map hash, report and reviewer statement give no step map problem, and the statement may be followed by the reference", gam.checkStepMap(filled).length === 0 && gam.checkEnvironmentRecord(filled, 1, null).length === 0);
  check("step map: a wrong statement or map hash is not hidden by a second right field (each is checked alone)", gam.checkStepMap({ stepMap: { ...filled.stepMap, reviewer: "x" } }).length === 1 && gam.checkStepMap({ stepMap: { ...filled.stepMap, sha256: "x" } }).length === 1 && gam.checkStepMap({ stepMap: { ...filled.stepMap, reviewer: "x", sha256: "x" } }).length === 2 && gam.checkStepMap({}).length === 1);
}
writeFileSync(join(A1, "environment-record.json"), JSON.stringify(filled));
const cl1 = ga(["close", "--attempt-dir", A1, "--status", "completed", "--reason-code", "done"]);
check("attempt: a complete environment record lets the attempt close as completed, with a manifest of every other file", cl1.ok && JSON.parse(readFileSync(join(A1, "attempt-closed.json"), "utf8")).files.map((f) => f.path).join() === "attempt-open.json,coverage-1.txt,environment-record.json,step.txt");
check("attempt: a closed attempt cannot be closed again", /already closed/.test(ga(["close", "--attempt-dir", A1, "--status", "stopped", "--reason-code", "again"]).out));
check("attempt: a completed attempt does not open a next one", /only "r1-recollect-after-dist-deleted"/.test(ga(["open", "--runs-dir", runsDir, "--attempt", "2"]).out) && !existsSync(A2));
// a stopped attempt for an R1 reason
const R2d = join(tmp, "runs2"); mkdirSync(R2d); const B1 = join(R2d, "attempt-1"), B2 = join(R2d, "attempt-2"), B3 = join(R2d, "attempt-3");
ga(["open", "--runs-dir", R2d, "--attempt", "1"]); writeFileSync(join(B1, "cov.txt"), "c");
ga(["close", "--attempt-dir", B1, "--status", "stopped", "--reason-code", "s5-failed"]);
check("attempt: a stop for another reason does not open a new attempt (the owner decides that)", /only "r1-recollect-after-dist-deleted"/.test(ga(["open", "--runs-dir", R2d, "--attempt", "2"]).out));
const R3d = join(tmp, "runs3"); mkdirSync(R3d); const C1d = join(R3d, "attempt-1"), C2d = join(R3d, "attempt-2");
ga(["open", "--runs-dir", R3d, "--attempt", "1"]); writeFileSync(join(C1d, "cov.txt"), "c");
ga(["close", "--attempt-dir", C1d, "--status", "stopped", "--reason-code", "r1-recollect-after-dist-deleted", "--note", "step 6 failed"]);
const hBefore = sha256(readFileSync(join(C1d, "attempt-closed.json"), "utf8"));
check("attempt: after an R1 stop attempt 2 opens, with the hash of attempt 1's closing file and manifest as lineage", ga(["open", "--runs-dir", R3d, "--attempt", "2"]).ok && (() => { const o = JSON.parse(readFileSync(join(C2d, "attempt-open.json"), "utf8")); return o.previousAttempt.closedSha256 === hBefore && o.previousAttempt.dir === "attempt-1" && o.previousAttempt.reasonCode === "r1-recollect-after-dist-deleted" && o.attempt === 2; })());
check("attempt: opening attempt 2 leaves every file of attempt 1 as it was", ga(["verify", "--attempt-dir", C1d]).ok && sha256(readFileSync(join(C1d, "attempt-closed.json"), "utf8")) === hBefore);
check("attempt: attempt 3 is refused while attempt 2 is open and not closed", /not closed/.test(ga(["open", "--runs-dir", R3d, "--attempt", "3"]).out));
writeFileSync(join(C1d, "cov.txt"), "changed");
check("attempt: verify finds a file of a closed attempt that was changed, added or removed afterwards", (() => { const v = ga(["verify", "--attempt-dir", C1d]); const j = JSON.parse(v.out.trim().split("\n").pop()); return !v.ok && JSON.stringify(j.changed) === '["cov.txt"]'; })() && (writeFileSync(join(C1d, "late.txt"), "l"), JSON.parse(ga(["verify", "--attempt-dir", C1d]).out.trim().split("\n").pop()).added.join() === "late.txt") && (unlinkSync(join(C1d, "late.txt")), unlinkSync(join(C1d, "cov.txt")), JSON.parse(ga(["verify", "--attempt-dir", C1d]).out.trim().split("\n").pop()).missing.join() === "cov.txt"));
writeFileSync(join(C1d, "cov.txt"), "c");
check("attempt: once restored, verify passes again; an attempt changed after its close gives no next attempt", ga(["verify", "--attempt-dir", C1d]).ok);
const hMod = join(tmp, "runs4"); mkdirSync(hMod); const D1 = join(hMod, "attempt-1");
ga(["open", "--runs-dir", hMod, "--attempt", "1"]); writeFileSync(join(D1, "cov.txt"), "c"); ga(["close", "--attempt-dir", D1, "--status", "stopped", "--reason-code", "r1-recollect-after-dist-deleted"]); writeFileSync(join(D1, "cov.txt"), "edited");
check("attempt: a stopped attempt edited after its close does not open a next attempt", /no longer matches its manifest/.test(ga(["open", "--runs-dir", hMod, "--attempt", "2"]).out) && !existsSync(join(hMod, "attempt-2")));
// an attempt 2 that completes needs its lineage in the environment record
writeFileSync(join(C2d, "cov.txt"), "c2");
const reuseOk = { reused: true, pinnedCommitChecked: PIN, trackedFilesUnchanged: true, trackedFilesCheck: { file: "clone-check.json", sha256: "x" }, previousAttemptSrcTreeSha256: "x", srcTreeEqualsPreviousAttempt: true, installBuildCoverageChecksRepeated: true };
const filled2 = { ...filled, attempt: 2, previousAttempt: { dir: "attempt-1", closedSha256: hBefore, reasonCode: "r1-recollect-after-dist-deleted" }, cloneReuse: reuseOk };
const reuseTry = (cr, srcHash) => { writeFileSync(join(C2d, "environment-record.json"), JSON.stringify({ ...filled2, cloneReuse: cr, ...(srcHash ? { srcTree: { ...filled2.srcTree, beforeCoverage: { ...filled2.srcTree.beforeCoverage, treeSha256: srcHash } } } : {}) })); return ga(["close", "--attempt-dir", C2d, "--status", "completed", "--reason-code", "done"]).out; };
check("attempt: a reused clone is refused with another pinned commit, tracked files changed, a different tree hash flag or a check not repeated (flags)", /pinnedCommitChecked is not the pinned/.test(reuseTry({ ...reuseOk, pinnedCommitChecked: "abc" })) && /trackedFilesUnchanged is not true/.test(reuseTry({ ...reuseOk, trackedFilesUnchanged: false })) && /tree hash of src before coverage is not the one of the previous attempt/.test(reuseTry({ ...reuseOk, srcTreeEqualsPreviousAttempt: false })) && /tree hash of src before coverage is not the one of the previous attempt/.test(reuseTry(reuseOk, "y")) && /installBuildCoverageChecksRepeated is not true/.test(reuseTry({ ...reuseOk, installBuildCoverageChecksRepeated: false })) && /cloneReuse must be an object/.test(reuseTry(null)) && /cloneReuse\.trackedFilesCheck is missing/.test(reuseTry((({ trackedFilesCheck, ...r }) => r)(reuseOk))) && /must be \{file, sha256\}/.test(reuseTry({ ...reuseOk, trackedFilesCheck: "x" })));
writeFileSync(join(C2d, "environment-record.json"), JSON.stringify({ ...filled2, previousAttempt: { ...filled2.previousAttempt, closedSha256: "0".repeat(64) } }));
check("attempt: attempt 2's environment record must carry the lineage of attempt-open.json", /previousAttempt does not match/.test(ga(["close", "--attempt-dir", C2d, "--status", "completed", "--reason-code", "done"]).out));
writeFileSync(join(C2d, "environment-record.json"), JSON.stringify({ ...filled2, cloneReuse: { ...reuseOk, reused: false } }));
check("attempt: with the lineage right and a clone that is not reused, attempt 2 closes as completed", ga(["close", "--attempt-dir", C2d, "--status", "completed", "--reason-code", "done"]).ok);
// row ec: a reused clone is checked against the records of both attempts, not against the flags
const isoAt = (t0, ms) => new Date(t0 + ms).toISOString();
const scenario = (name, m = {}) => {
  const runs = join(tmp, "sc-" + name); mkdirSync(runs);
  const dirA = join(runs, "attempt-1"), dirB = join(runs, "attempt-2");
  const treeA = mkTree("sc-" + name + "-a", { "x.ts": "1", "y/z.ts": "2" }), treeB = m.differentTree ? mkTree("sc-" + name + "-b", { "x.ts": "1", "y/z.ts": "CHANGED", "extra.ts": "n" }) : treeA;
  ga(["open", "--runs-dir", runs, "--attempt", "1"]);
  const recA = sth.treeRecord(treeA);
  if (!m.noPrevSrc) writeFileSync(join(dirA, "src-tree-before-coverage.json"), JSON.stringify(recA));
  const instA = { kind: "install-record", attempt: 1, command: "bun install --frozen-lockfile", exitCode: 0, startedAt: "2026-01-01T00:00:00.000Z", finishedAt: "2026-01-01T00:04:00.000Z", packageCount: 2857 };
  writeFileSync(join(dirA, "install-record.json"), JSON.stringify(instA));
  ga(["close", "--attempt-dir", dirA, "--status", "stopped", "--reason-code", "r1-recollect-after-dist-deleted"]);
  ga(["open", "--runs-dir", runs, "--attempt", "2"]);
  const open2 = JSON.parse(readFileSync(join(dirB, "attempt-open.json"), "utf8")), t0 = Date.parse(open2.openedAt);
  const at = (ms) => isoAt(t0, ms), W = (n, o) => { const text = JSON.stringify(o); writeFileSync(join(dirB, n), text); return text; };
  const recB = sth.treeRecord(treeB), srcText = W("src-tree-before-coverage.json", m.srcRecordTamper ? { ...recB, treeSha256: sha256("lie") } : recB);
  const cc = W("clone-check.json", { kind: "clone-check", checkedAt: at(500), head: PIN, headEqualsPinned: true, trackedStatus: [], trackedFilesUnchanged: true, ...(m.cloneCheck ?? {}) });
  const rec = (o) => ({ attempt: 2, exitCode: 0, startedAt: at(1000), finishedAt: at(2000), ...o });
  const inst = W("install-record.json", m.sameInstall ? instA : rec({ kind: "install-record", command: "bun install --frozen-lockfile", packageCount: 2857, ...(m.install ?? {}) }));
  W("build-record.json", rec({ kind: "build-record", commands: "b1;b2", ...(m.build ?? {}) }));
  const outputs = [{ path: "cov/a", sha256: "aa" }];
  W("coverage-record.json", rec({ kind: "coverage-record", command: "c", outputs: m.coverageOutputs ?? outputs }));
  const chk = {}; for (const k of ["S5", "C1", "S4"]) { const text = k + " output of attempt 2"; writeFileSync(join(dirB, k + ".txt"), text); chk[k] = { output: k + ".txt", sha256: m.badCheckSha === k ? "0".repeat(64) : sha256(text) }; }
  if (m.missingCheck) unlinkSync(join(dirB, "C1.txt"));
  const prevTreeHash = recA.treeSha256, newTreeHash = recB.treeSha256;
  const env = { ...filled, attempt: 2, previousAttempt: { dir: "attempt-1", closedSha256: open2.previousAttempt.closedSha256, reasonCode: "r1-recollect-after-dist-deleted" },
    cloneReuse: { reused: true, pinnedCommitChecked: PIN, trackedFilesUnchanged: true, trackedFilesCheck: { file: "clone-check.json", sha256: sha256(cc) }, previousAttemptSrcTreeSha256: m.claimPrevHash ?? prevTreeHash, srcTreeEqualsPreviousAttempt: true, installBuildCoverageChecksRepeated: true },
    srcTree: { ...filled.srcTree, beforeCoverage: { record: "src-tree-before-coverage.json", recordSha256: sha256(srcText), treeSha256: m.recordTreeClaim ?? newTreeHash, fileCount: recB.fileCount } },
    install: { command: "bun install --frozen-lockfile", exitCode: 0, durationSeconds: 1, packageCount: m.envPackageCount ?? 2857 }, build: { packagesBuilt: "x", commands: m.envBuild ?? "b1;b2" }, coverageOutputHashes: outputs, stopConditionChecks: chk };
  if (m.selfConsistentLie) { env.cloneReuse.previousAttemptSrcTreeSha256 = newTreeHash; }
  writeFileSync(join(dirB, "environment-record.json"), JSON.stringify(env));
  return ga(["close", "--attempt-dir", dirB, "--status", "completed", "--reason-code", "done"]);
};
const sOk = scenario("ok");
check("attempt: a reused clone closes as completed when the records of both attempts agree with the record", sOk.ok, sOk.out);
const sLie = scenario("lie", { differentTree: true, selfConsistentLie: true });
check("attempt: attempt 1 and 2 have different src trees but the new record says equal (its own two values agree): refused, the differing paths are named", !sLie.ok && /the tree of src differs from the previous attempt's/.test(sLie.out) && /extra\.ts|y\/z\.ts/.test(sLie.out), sLie.out);
const sLie2 = scenario("lie2", { differentTree: true });
check("attempt: different trees with the previous hash claimed truthfully but the new record saying equal is refused", !sLie2.ok && /tree hash of src before coverage is not the one of the previous attempt/.test(sLie2.out), sLie2.out);
check("attempt: a previous-attempt hash that is not the one in the previous attempt's record is refused", /not the tree hash in the previous attempt's record/.test(scenario("claim", { claimPrevHash: sha256("other"), recordTreeClaim: sha256("other") }).out));
check("attempt: the previous attempt has no src record in its manifest: refused", /has no src-tree-before-coverage\.json in its manifest/.test(scenario("noprev", { noPrevSrc: true }).out));
check("attempt: a src record of this attempt that does not match its own file list is refused", /does not match its own list of files/.test(scenario("tamper", { srcRecordTamper: true }).out));
check("attempt: the record's tree hash that differs from its src record is refused", /srcTree\.beforeCoverage does not match/.test(scenario("rtc", { recordTreeClaim: sha256("z"), claimPrevHash: sha256("z") }).out));
check("attempt: clone-check with a changed tracked file, another commit or an old time is refused although the flag says unchanged", /lists changed tracked files/.test(scenario("cc1", { cloneCheck: { trackedStatus: [" M a.ts"] } }).out) && /not the pinned one/.test(scenario("cc2", { cloneCheck: { head: "abc" } }).out) && /before this attempt was opened/.test(scenario("cc3", { cloneCheck: { checkedAt: "2000-01-01T00:00:00.000Z" } }).out) && /not unchanged in clone-check/.test(scenario("cc4", { cloneCheck: { trackedFilesUnchanged: false } }).out));
check("attempt: an install record of another attempt, with exit code other than 0, from before the attempt, or with the bytes of the previous attempt is refused", /is of attempt 1/.test(scenario("i1", { install: { attempt: 1 } }).out) && /exit code 1/.test(scenario("i2", { install: { exitCode: 1 } }).out) && /started before this attempt was opened/.test(scenario("i3", { install: { startedAt: "2000-01-01T00:00:00.000Z" } }).out) && /same bytes as the one of attempt-1/.test(scenario("i4", { sameInstall: true }).out));
check("attempt: install, build and coverage fields that differ from their records are refused", /install in the record differs/.test(scenario("e1", { envPackageCount: 1 }).out) && /build\.commands differs/.test(scenario("e2", { envBuild: "other" }).out) && /coverageOutputHashes differs/.test(scenario("e3", { coverageOutputs: [{ path: "cov/b", sha256: "bb" }] }).out));
check("attempt: an S5, C1 or S4 output that is missing or has another sha256 is refused", /stopConditionChecks\.C1/.test(scenario("k1", { missingCheck: true }).out) && /stopConditionChecks\.S5/.test(scenario("k2", { badCheckSha: "S5" }).out));
const ccRepo = join(tmp, "ccrepo"); mkdirSync(ccRepo); const gcc = (...argv) => execFileSync("git", ["-C", ccRepo, "-c", "user.name=selftest", "-c", "user.email=selftest@example.invalid", "-c", "core.autocrlf=false", ...argv], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
gcc("init", "-q"); writeFileSync(join(ccRepo, "t.ts"), "t"); writeFileSync(join(ccRepo, "u.ts"), "u"); gcc("add", "."); gcc("commit", "-q", "-m", "x"); writeFileSync(join(ccRepo, "untracked.ts"), "n");
const ccOut = join(tmp, "cc-out.json"); run("clone-check.mjs", ["--clone", ccRepo, "--out", ccOut]);
const ccRec = JSON.parse(readFileSync(ccOut, "utf8"));
check("clone-check: records HEAD, the pin comparison and an empty status although an untracked file exists", ccRec.kind === "clone-check" && ccRec.head === gcc("rev-parse", "HEAD").trim() && ccRec.headEqualsPinned === false && ccRec.trackedStatus.length === 0 && ccRec.trackedFilesUnchanged === true);
writeFileSync(join(ccRepo, "t.ts"), "changed"); const ccOut2 = join(tmp, "cc-out2.json"); run("clone-check.mjs", ["--clone", ccRepo, "--out", ccOut2]);
const ccRec2 = JSON.parse(readFileSync(ccOut2, "utf8"));
check("clone-check: a modified tracked file is listed and the flag is false; the output is never overwritten", ccRec2.trackedFilesUnchanged === false && ccRec2.trackedStatus.length === 1 && /t\.ts/.test(ccRec2.trackedStatus[0]) && !run("clone-check.mjs", ["--clone", ccRepo, "--out", ccOut2], true).ok);

// row em: title-guard checks files added or changed since a base for Vendure test titles (literal, 3+ words), prints counts only
{
  const gg = (dir, ...argv) => execFileSync("git", ["-C", dir, "-c", "user.name=selftest", "-c", "user.email=selftest@example.invalid", "-c", "core.autocrlf=false", ...argv], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const T1 = "frobnicates the quux widget carefully", T2 = "recalibrates zebra flux capacitors nightly", T3S = "short one"; // invented phrases on purpose: a real Vendure title would also make title-guard stop on this file
  const vend = join(tmp, "tg-vendure"); mkdirSync(join(vend, "packages", "core", "e2e"), { recursive: true });
  writeFileSync(join(vend, "packages", "core", "e2e", "x.e2e-spec.ts"), `describe('Shop orders in the fake suite', () => {\n  it('${T1}', () => {});\n  it('${T2}', () => {});\n  it('${T3S}', () => {});\n});\n`);
  gg(vend, "init", "-q"); gg(vend, "add", "."); gg(vend, "commit", "-q", "-m", "x");
  const rp = join(tmp, "tg-repo"); mkdirSync(rp); gg(rp, "init", "-q");
  writeFileSync(join(rp, "old-with-title.md"), `already there: ${T1}\n`); writeFileSync(join(rp, "plain.md"), "nothing here\n");
  gg(rp, "add", "."); gg(rp, "commit", "-q", "-m", "base");
  const tg = (extra = []) => run("title-guard.mjs", ["--clone", vend, "--repo", rp, "--base", "HEAD", ...extra], true);
  const base0 = tg();
  check("title-guard: nothing added since the base gives exit 0, and it says it is not a certificate", base0.ok && /not a certificate/.test(base0.out));
  writeFileSync(join(rp, "new-with-title.md"), `see ${T2} for details\n`);
  const r1 = tg();
  check("title-guard: an untracked new file with a title stops (exit 2), names the path and a count, and prints no title", !r1.ok && /new-with-title\.md/.test(r1.out) && !r1.out.includes(T2) && /"addedTitles": 1/.test(r1.out));
  unlinkSync(join(rp, "new-with-title.md"));
  writeFileSync(join(rp, "new-clean.md"), "a clean new file with a short phrase only: " + T3S + "\n");
  check("title-guard: a new file with no title, or only a short one, passes", tg().ok);
  unlinkSync(join(rp, "new-clean.md"));
  writeFileSync(join(rp, "old-with-title.md"), `already there: ${T1}\nand an edit that adds nothing\n`);
  check("title-guard: a changed file that keeps a title its base already had passes", tg().ok);
  writeFileSync(join(rp, "old-with-title.md"), `already there: ${T1}\nnow also ${T2}\n`);
  const r2 = tg();
  check("title-guard: a changed file that adds a title its base did not have stops, with a count of 1 and no text", !r2.ok && /old-with-title\.md/.test(r2.out) && /"addedTitles": 1/.test(r2.out) && !r2.out.includes(T2));
  gg(rp, "checkout", "--", "old-with-title.md");
  writeFileSync(join(rp, "staged-new.md"), `${T1} and ${T2}\n`); gg(rp, "add", "staged-new.md");
  check("title-guard: a new file that is staged is checked too, with both titles counted", /"addedTitles": 2/.test(tg().out) && !tg().ok);
  gg(rp, "reset", "-q", "staged-new.md"); unlinkSync(join(rp, "staged-new.md"));
  writeFileSync(join(rp, "big.bin"), Buffer.from([0, 1, 2, 3]));
  const rb = tg();
  check("title-guard: a binary file is listed as skipped and is not read", rb.ok && /binary/.test(rb.out));
  unlinkSync(join(rp, "big.bin"));
  check("title-guard: a missing --clone, a clone without spec titles or an unknown base is an error (exit 1), not a pass", !run("title-guard.mjs", ["--repo", rp, "--base", "HEAD"], true).ok && /need --clone/.test(run("title-guard.mjs", ["--repo", rp, "--base", "HEAD"], true).out) && /no test titles were found/.test(run("title-guard.mjs", ["--clone", rp, "--repo", rp, "--base", "HEAD"], true).out) && /does not exist/.test(run("title-guard.mjs", ["--clone", vend, "--repo", rp, "--base", "nosuchbase"], true).out));
  const gtext = readFileSync(join(here, "title-guard.mjs"), "utf8");
  check("title-guard: the script has no write, delete or hook-installing call", !/writeFileSync|unlinkSync|rmSync|mkdirSync|\.git\/hooks|git", \["(add|commit|push|reset|checkout)/.test(gtext));
}

// gate-env-runner, lr-gate, and gate-adapter selftests (synthetic fixtures only; no Vendure files touched)
{
  // 1. gate-env-runner: record-coverage and delete-dist
  const gerRuns = join(tmp, "ger-runs");
  run("gate-attempt.mjs", ["open", "--runs-dir", gerRuns, "--attempt", "1"]);
  const att1 = join(gerRuns, "attempt-1");
  mkdirSync(join(att1, "conv"), { recursive: true });
  writeFileSync(join(att1, "conv", "a.json"), '{"x":1}\n');
  writeFileSync(join(att1, "conv", "b.json"), '{"y":2}\n');
  const rc = run("gate-env-runner.mjs", ["record-coverage", "--attempt-dir", att1, "--command", "synthetic-cov", "--started", "2026-12-16T00:00:00.000Z", "--finished", "2026-12-16T00:01:00.000Z", "--exit-code", "0", "--outputs", "conv/b.json,conv/a.json"]);
  const covRec = JSON.parse(readFileSync(join(att1, "coverage-record.json"), "utf8"));
  check("gate-env-runner: record-coverage writes sorted outputs with sha256 and refuses overwrite",
    rc.ok && covRec.kind === "coverage-record" && covRec.attempt === 1 && covRec.outputs.length === 2 && covRec.outputs[0].path === "conv/a.json" && covRec.outputs[0].sha256 === sha256('{"x":1}\n') && !run("gate-env-runner.mjs", ["record-coverage", "--attempt-dir", att1, "--command", "x", "--started", "2026-12-16T00:00:00.000Z", "--finished", "2026-12-16T00:01:00.000Z", "--exit-code", "0", "--outputs", "conv/a.json"], true).ok);

  const fakeClone = join(tmp, "ger-clone");
  mkdirSync(join(fakeClone, "packages", "core", "dist", "sub"), { recursive: true });
  mkdirSync(join(fakeClone, "packages", "core", "src"), { recursive: true });
  writeFileSync(join(fakeClone, "packages", "core", "dist", "index.js"), "// built\n");
  writeFileSync(join(fakeClone, "packages", "core", "dist", "sub", "a.js"), "// sub\n");
  writeFileSync(join(fakeClone, "packages", "core", "src", "index.ts"), "export const ok = 1;\n");
  const dd = run("gate-env-runner.mjs", ["delete-dist", "--attempt-dir", att1, "--clone", fakeClone]);
  const ddRec = JSON.parse(readFileSync(join(att1, "dist-deleted-listing.json"), "utf8"));
  check("gate-env-runner: delete-dist removes only packages/core/dist, keeps src, and records listing",
    dd.ok && ddRec.kind === "dist-deleted-listing" && ddRec.existedBeforeDelete === true && ddRec.fileCount === 2 && !existsSync(join(fakeClone, "packages", "core", "dist")) && existsSync(join(fakeClone, "packages", "core", "src", "index.ts")));

  // 2. lr-gate: build-manifest, prepare/validate R pass 1, S10 agreement (pass at 2, stop at 3), prepare/validate R pass 2 & 3
  const lrDir = join(tmp, "lr-gate"); mkdirSync(lrDir, { recursive: true });
  const synEntry = { "J1-S1": "A.s1", "J1-S2": "A.s2" };
  const synChanges = [];
  for (let i = 1; i <= 12; i++) synChanges.push({ change_id: "C" + String(i).padStart(2, "0"), category: i === 12 ? "cosmetic" : "leaf", file: `f${i}.ts`, symbol: `fn${i}@10` });
  writeFileSync(join(lrDir, "entry.json"), JSON.stringify(synEntry));
  writeFileSync(join(lrDir, "changes.json"), JSON.stringify(synChanges));
  const mf = run("lr-gate.mjs", ["build-manifest", "--dir", lrDir, "--files", "changes.json,entry.json", "--pass-label", "L-blind", "--out", join(lrDir, "INPUT_MANIFEST.json")]);
  const mfDoc = JSON.parse(readFileSync(join(lrDir, "INPUT_MANIFEST.json"), "utf8"));
  check("lr-gate: build-manifest writes F1 manifest with sorted file hashes",
    mf.ok && mfDoc.kind === "lr-input-manifest" && mfDoc.vendureCheckout.form === "F1-read-only-pointer" && mfDoc.vendureCheckout.copyMade === false && mfDoc.files.length === 2);

  // Build 24 pairs and draw 20 with gate seed 20261212
  const allPairs = [];
  for (const c of synChanges) for (const s of Object.keys(synEntry)) allPairs.push({ file: c.change_id, symbol: s });
  writeFileSync(join(lrDir, "pairs.json"), JSON.stringify(allPairs));
  run("draw.mjs", ["--mode", "gate", "--purpose", "review-sample", "--seed", "20261212", "--k", "20", "--label", "review20", "--candidates", join(lrDir, "pairs.json"), "--out", join(lrDir, "sample-20.json")]);
  const p1Dir = join(lrDir, "p1");
  const pr1 = run("lr-gate.mjs", ["prepare-r-pass1", "--sample", join(lrDir, "sample-20.json"), "--changes", join(lrDir, "changes.json"), "--entrypoints", join(lrDir, "entry.json"), "--out-dir", p1Dir]);
  const p1Blank = parseCsv(readFileSync(join(p1Dir, "r-pass1-blank.csv"), "utf8"));
  check("lr-gate: prepare-r-pass1 writes 20-row blank CSV without reachable column",
    pr1.ok && p1Blank.rows.length === 20 && !p1Blank.header.includes("reachable"));

  // Build L full labels (24 rows) and R pass 1 (20 rows)
  const lHeader = ["change_id", "category", "file", "symbol", "journey", "step", "impact", "impact_basis", "chain", "confidence"];
  const lFullRows = [];
  for (const c of synChanges) for (const s of Object.keys(synEntry)) {
    const isCos = c.category === "cosmetic";
    const isImp = !isCos && s === "J1-S1";
    lFullRows.push({
      change_id: c.change_id, category: c.category, file: c.file, symbol: c.symbol, journey: "J1", step: s,
      impact: isImp ? "impacted" : "not-impacted",
      impact_basis: isImp ? "changes response" : "not reached",
      chain: isImp && c.change_id === "C01" ? "fn1 (f1.ts:10) -> [state-machine] -> A.s1 (a.ts:1)" : (isImp ? "fn (f.ts:10) -> A.s1 (a.ts:1)" : ""),
      confidence: "",
    });
  }
  writeFileSync(join(lrDir, "labels-L.csv"), toCsv(lHeader, lFullRows));
  const lMap = new Map(lFullRows.map((r) => [`${r.change_id}|${r.step}`, r]));
  // Case A: 2 disagreements (1 impact diff + 1 unsure) -> pass
  const r1PassRows = p1Blank.rows.map((r, idx) => {
    const l = lMap.get(`${r.change_id}|${r.step}`);
    if (idx === 0) return { ...r, impact: l.impact === "impacted" ? "not-impacted" : "impacted", impact_basis: "differs", chain: "x -> y", confidence: "" };
    if (idx === 1) return { ...r, impact: l.impact, impact_basis: l.impact_basis, chain: l.chain, confidence: "unsure" };
    return { ...r, impact: l.impact, impact_basis: l.impact_basis, chain: l.chain, confidence: "" };
  });
  writeFileSync(join(lrDir, "r-pass1-ok.csv"), toCsv(lHeader, r1PassRows));
  const v1Ok = run("lr-gate.mjs", ["validate-r-pass1", "--pass1", join(lrDir, "r-pass1-ok.csv"), "--sample", join(lrDir, "sample-20.json"), "--changes", join(lrDir, "changes.json")]);
  const agOk = run("lr-gate.mjs", ["agreement", "--labels-l", join(lrDir, "labels-L.csv"), "--r-pass1", join(lrDir, "r-pass1-ok.csv"), "--sample", join(lrDir, "sample-20.json"), "--out", join(lrDir, "agree-ok.json")]);
  const agOkDoc = JSON.parse(readFileSync(join(lrDir, "agree-ok.json"), "utf8"));
  check("lr-gate: validate-r-pass1 passes and agreement passes at 2 disagreements (including unsure)",
    v1Ok.ok && agOk.ok && agOkDoc.status === "pass" && agOkDoc.disagreements === 2);

  // Case B: 3 disagreements -> STOP S10 (exit 2)
  const r1StopRows = r1PassRows.map((r, idx) => (idx === 2 ? { ...r, confidence: "unsure" } : r));
  writeFileSync(join(lrDir, "r-pass1-stop.csv"), toCsv(lHeader, r1StopRows));
  const agStop = run("lr-gate.mjs", ["agreement", "--labels-l", join(lrDir, "labels-L.csv"), "--r-pass1", join(lrDir, "r-pass1-stop.csv"), "--sample", join(lrDir, "sample-20.json"), "--out", join(lrDir, "agree-stop.json")], true);
  const agStopDoc = JSON.parse(readFileSync(join(lrDir, "agree-stop.json"), "utf8"));
  check("lr-gate: agreement stops with S10 at 3 disagreements",
    !agStop.ok && agStopDoc.status === "stop-s10" && agStopDoc.disagreements === 3);

  // Pass 2 prepare & validate
  const lJoinedRows = lFullRows.map((r) => ({ ...r, reachable: r.change_id === "C02" && r.step === "J1-S1" ? "not-executed" : "executed" }));
  writeFileSync(join(lrDir, "labels-joined.csv"), toCsv([...lHeader, "reachable"], lJoinedRows));
  const convSyn = { steps: { "J1-S1": { mapped: ["f1.ts:10:fn1"] }, "J1-S2": { mapped: [] } } };
  writeFileSync(join(lrDir, "conv-r1.json"), JSON.stringify(convSyn));
  writeFileSync(join(lrDir, "runs.json"), JSON.stringify({ J1: [join(lrDir, "conv-r1.json"), join(lrDir, "conv-r1.json"), join(lrDir, "conv-r1.json")] }));
  writeFileSync(join(lrDir, "u-syn.json"), JSON.stringify({ rowsSha256: sha256("[]"), rows: [{ label: "j1-r1-clone", step: "J1-S1", mappedCount: 1, unmappedInScopeCount: 0, u: 0 }] }));
  const p2Dir = join(lrDir, "p2");
  const pr2 = run("lr-gate.mjs", ["prepare-r-pass2", "--labels-joined", join(lrDir, "labels-joined.csv"), "--r-pass1", join(lrDir, "r-pass1-ok.csv"), "--sample", join(lrDir, "sample-20.json"), "--runs", join(lrDir, "runs.json"), "--u-report", join(lrDir, "u-syn.json"), "--out-dir", p2Dir]);
  const p2Blank = parseCsv(readFileSync(join(p2Dir, "r-pass2-blank.csv"), "utf8"));
  const p2Filled = p2Blank.rows.map((r) => ({ ...r, verdict: "agree", reason: "checked against source", chain_check: "verified", dispatch_dependent: r.change_id === "C01" && r.step === "J1-S1" ? "yes" : "no", static_chain_verified: r.change_id === "C01" && r.step === "J1-S1" ? "yes" : "not-applicable" }));
  writeFileSync(join(p2Dir, "r-pass2.csv"), toCsv(p2Blank.header, p2Filled));
  const v2Ok = run("lr-gate.mjs", ["validate-r-pass2", "--pass2", join(p2Dir, "r-pass2.csv"), "--inputs", join(p2Dir, "r-pass2-inputs.csv")]);
  const p2HasHyphenDispatch = p2Blank.rows.some((r) => r.change_id === "C01" && r.step === "J1-S1" && r.selection.includes("dispatch"));
  check("lr-gate: prepare-r-pass2 and validate-r-pass2 handle hyphenated dispatch tags, 2 Lock 8.5 columns, and not-executed evidence",
    pr2.ok && p2Blank.rows.length >= 20 && p2HasHyphenDispatch && p2Blank.header.includes("dispatch_dependent") && p2Blank.header.includes("static_chain_verified") && v2Ok.ok && JSON.parse(readFileSync(join(p2Dir, "r-pass2-mechanical-evidence.json"), "utf8")).notExecutedCount === 1);

  // 3. gate-adapter: extract-pass3 -> validate-r-pass3 -> build-eval -> evaluate-g1b --mode gate
  const adDir = join(tmp, "gate-adapter"); mkdirSync(adDir, { recursive: true });
  const runDir = join(adDir, "run");
  for (const c of synChanges) {
    mkdirSync(join(runDir, c.change_id), { recursive: true });
    const ji = c.change_id === "C01"
      ? [{ journey: "j1", step: "j1_s1", criticality: "high", entrypoint: "sym:ep1", changedSymbol: "sym:fn1", level: "confirmed", distance: 1, truncated: false, bestPath: { level: "confirmed", distance: 1, flow: [{ edge: "e1", flowEdge: "e1", direction: "against", hop: "confirmed", reason: "direct-call" }] }, bestWithinLimit: null, weakEvidence: [], completeness: { unresolvedSites: 0, byReason: {}, reachableSymbols: 1, truncated: false, limit: 100, notCounted: [] } }]
      : c.change_id === "C02"
        ? [{ journey: "j1", step: "j1_s1", criticality: "high", entrypoint: "sym:ep1", changedSymbol: "sym:fn2", level: "strongly_supported", distance: 2, truncated: false, bestPath: { level: "strongly_supported", distance: 2, flow: [{ edge: "e2", flowEdge: "e2", direction: "against", hop: "strongly_supported", reason: "interface-dispatch" }] }, bestWithinLimit: null, weakEvidence: [], completeness: { unresolvedSites: 0, byReason: {}, reachableSymbols: 1, truncated: false, limit: 100, notCounted: [] } }]
        : [];
    writeFileSync(join(runDir, c.change_id, "report.json"), JSON.stringify({
      schemaVersion: "0.1", graph: "graph.json", meta: { tool: "impactgraph", toolVersion: "0.1.2", typescriptVersion: "6.0.3" },
      snapshot: null, analysis: { maxDepth: 10, completenessMaxSymbols: 100 },
      summary: { changedSymbols: 1, cosmeticChanges: 0, stepSummary: { confirmed: 0, strongly_supported: 0, potential: 0, unknown: 0, "no-evidence": 0 }, testsRecommended: 0, unresolvedSites: 0, unresolvedSitesTruncated: false },
      changes: [], unmappedChanges: [], journeyImpacts: ji, tests: [], limitations: ["test"],
      display: { nodes: { "sym:ep1": "A.s1", "sym:fn1": "fn1", "sym:fn2": "fn2" }, edges: { e1: { type: "call", from: "sym:ep1", to: "sym:fn1", at: "a.ts:10", reason: "direct" }, e2: { type: "call", from: "sym:ep1", to: "sym:fn2", at: "a.ts:20", reason: "dispatch" } } },
    }));
  }
  const p3Dir = join(adDir, "p3");
  const ex3 = run("gate-adapter.mjs", ["extract-pass3", "--run-dir", runDir, "--changes", join(lrDir, "changes.json"), "--entrypoints", join(lrDir, "entry.json"), "--out-dir", p3Dir]);
  const p3Rep = JSON.parse(readFileSync(join(p3Dir, "pass3-reported-pairs.json"), "utf8"));
  check("gate-adapter: extract-pass3 extracts reported pairs with hops and no source text",
    ex3.ok && p3Rep.pairCount === 2 && p3Rep.pairs[0].hops.length === 1 && p3Rep.pairs[0].hops[0].at === "a.ts:10");

  // Fill r-pass3.csv: C01|J1-S1 non-dispatch, C02|J1-S1 strategies with hops_verified=unsure (counts as not verified -> G1b-D over-confident!)
  const p3Head = ["pair_id", "level", "dispatch_kind", "hops_verified", "note"];
  writeFileSync(join(p3Dir, "r-pass3.csv"), toCsv(p3Head, [
    { pair_id: "C01|J1-S1", level: "confirmed", dispatch_kind: "none", hops_verified: "not-applicable", note: "direct static call" },
    { pair_id: "C02|J1-S1", level: "strongly_supported", dispatch_kind: "strategies", hops_verified: "unsure", note: "cannot verify concrete strategy statically" },
  ]));
  const v3Ok = run("lr-gate.mjs", ["validate-r-pass3", "--pass3", join(p3Dir, "r-pass3.csv"), "--reported", join(p3Dir, "pass3-reported-pairs.json")]);
  // Bad pass3: unknown dispatch kind
  writeFileSync(join(p3Dir, "r-pass3-bad.csv"), toCsv(p3Head, [
    { pair_id: "C01|J1-S1", level: "confirmed", dispatch_kind: "invented-kind", hops_verified: "not-applicable", note: "bad" },
    { pair_id: "C02|J1-S1", level: "strongly_supported", dispatch_kind: "strategies", hops_verified: "not-applicable", note: "bad" },
  ]));
  const v3Bad = run("lr-gate.mjs", ["validate-r-pass3", "--pass3", join(p3Dir, "r-pass3-bad.csv"), "--reported", join(p3Dir, "pass3-reported-pairs.json")], true);
  check("lr-gate: validate-r-pass3 accepts catalog 9.2 kinds and rejects unknown kind or not-applicable on confirmed/strong dispatch",
    v3Ok.ok && !v3Bad.ok && /invalid dispatch_kind/.test(v3Bad.out) && /must have hops_verified/.test(v3Bad.out));

  // Build eval inputs: first verify build-eval refuses invalid r-pass3.csv, then test Lock 9.3 union with --r-pass2
  const beBad = run("gate-adapter.mjs", ["build-eval", "--run-dir", runDir, "--changes", join(lrDir, "changes.json"), "--entrypoints", join(lrDir, "entry.json"), "--r-pass3", join(p3Dir, "r-pass3-bad.csv"), "--analyzer-commit", "abc123", "--out-pair", join(adDir, "pair-report-bad.json")], true);
  check("gate-adapter: build-eval refuses invalid r-pass3.csv via validateRPass3Rows", !beBad.ok && /r-pass3\.csv validation failed/.test(beBad.out));

  const mrManifest = [{ id: "C01", step: "J1-S1", symbol: "f1.ts#fn1@10" }];
  writeFileSync(join(adDir, "mr-manifest.json"), JSON.stringify(mrManifest));
  const be = run("gate-adapter.mjs", ["build-eval", "--run-dir", runDir, "--changes", join(lrDir, "changes.json"), "--entrypoints", join(lrDir, "entry.json"), "--r-pass3", join(p3Dir, "r-pass3.csv"), "--r-pass2", join(p2Dir, "r-pass2.csv"), "--analyzer-commit", "abc123", "--out-pair", join(adDir, "pair-report.json"), "--mr-run-dir", runDir, "--must-reach", join(adDir, "mr-manifest.json"), "--out-mr", join(adDir, "mr-report.json")]);
  const prOut = JSON.parse(readFileSync(join(adDir, "pair-report.json"), "utf8"));
  const c01Entry = prOut.pairs.find((p) => p.change_id === "C01");
  const c02Entry = prOut.pairs.find((p) => p.change_id === "C02");
  writeFileSync(join(adDir, "baseline-b.json"), JSON.stringify({ reported: [{ change_id: "C01", step: "J1-S1" }] }));
  const lblHash = sha256(readFileSync(join(lrDir, "labels-joined.csv"), "utf8"));
  const ev = run("evaluate-g1b.mjs", ["--mode", "gate", "--labels", join(lrDir, "labels-joined.csv"), "--labels-sha256", lblHash, "--pair-report", join(adDir, "pair-report.json"), "--must-reach-report", join(adDir, "mr-report.json"), "--baseline", join(adDir, "baseline-b.json"), "--out", join(adDir, "metrics.json")]);
  const metrics = JSON.parse(readFileSync(join(adDir, "metrics.json"), "utf8"));
  check("gate-adapter: build-eval unions --r-pass2 dispatch (Lock 9.3), maps unsure to staticChainVerified=false, and feeds evaluate-g1b --mode gate cleanly",
    be.ok && ev.ok && c01Entry.dispatchDependent === true && c01Entry.staticChainVerified === true && c02Entry.dispatchDependent === true && c02Entry.staticChainVerified === false && metrics.userImpact["G1b-D"].num === 1 && metrics.userImpact["G1b-D"].den === 2 && metrics.userImpact["G1b-D"].status === "fail" && metrics.reachability["G1b-1"].num === 1 && metrics.reachability["G1b-1"].den === 1);

  // Additional checks from Claude review of commit 78d5ce0:
  const { DISPATCH_RE: dRe } = await import("./lr-gate.mjs");
  const mustMatch = ["a -> @inject -> b", "@Inject(Foo)", "@Injectable", "decorators", "subscribers", "state-machines", "dispatcher", "payment method handler", "APP_GUARD guard", "entity hydration", "GraphQL resolver", "args-any"];
  check("lr-gate: DISPATCH_RE matches @Inject, plurals, payment method handler, guard, hydration, resolver, args-any",
    mustMatch.every((s) => dRe.test(s)), mustMatch.filter((s) => !dRe.test(s)).join(", "));

  // Cross-field rejection: dispatch_dependent=yes with static_chain_verified=not-applicable
  writeFileSync(join(p2Dir, "r-pass2-missing-cols.csv"), toCsv(["change_id", "step", "verdict"], [{ change_id: "C01", step: "J1-S1", verdict: "agree" }]));
  const beBadP2 = run("gate-adapter.mjs", ["build-eval", "--run-dir", runDir, "--changes", join(lrDir, "changes.json"), "--entrypoints", join(lrDir, "entry.json"), "--r-pass3", join(p3Dir, "r-pass3.csv"), "--r-pass2", join(p2Dir, "r-pass2-missing-cols.csv"), "--analyzer-commit", "abc123", "--out-pair", join(adDir, "pair-report-badp2.json")], true);
  writeFileSync(join(p2Dir, "r-pass2-crossbad.csv"), toCsv(["change_id", "step", "dispatch_dependent", "static_chain_verified"], [{ change_id: "C01", step: "J1-S1", dispatch_dependent: "yes", static_chain_verified: "not-applicable" }]));
  const beCrossBad = run("gate-adapter.mjs", ["build-eval", "--run-dir", runDir, "--changes", join(lrDir, "changes.json"), "--entrypoints", join(lrDir, "entry.json"), "--r-pass3", join(p3Dir, "r-pass3.csv"), "--r-pass2", join(p2Dir, "r-pass2-crossbad.csv"), "--analyzer-commit", "abc123", "--out-pair", join(adDir, "pair-report-crossbad.json")], true);
  // dispatch_dependent=unsure enters G1b-D denominator as unverified (strict Lock 8.5 rule 6 / 9.3)
  writeFileSync(join(p2Dir, "r-pass2-unsure.csv"), toCsv(["change_id", "step", "dispatch_dependent", "static_chain_verified"], [{ change_id: "C01", step: "J1-S1", dispatch_dependent: "unsure", static_chain_verified: "unsure" }]));
  const beUnsure = run("gate-adapter.mjs", ["build-eval", "--run-dir", runDir, "--changes", join(lrDir, "changes.json"), "--entrypoints", join(lrDir, "entry.json"), "--r-pass3", join(p3Dir, "r-pass3.csv"), "--r-pass2", join(p2Dir, "r-pass2-unsure.csv"), "--analyzer-commit", "abc123", "--out-pair", join(adDir, "pair-report-unsure.json")]);
  const prUnsure = JSON.parse(readFileSync(join(adDir, "pair-report-unsure.json"), "utf8"));
  const c01Unsure = prUnsure.pairs.find((p) => p.change_id === "C01");
  check("gate-adapter: validates --r-pass2 columns & cross-fields and treats dispatch_dependent=unsure as unverified dispatch",
    !beBadP2.ok && /missing column dispatch_dependent/.test(beBadP2.out) && !beCrossBad.ok && /cannot have static_chain_verified=not-applicable/.test(beCrossBad.out) && beUnsure.ok && c01Unsure.dispatchDependent === true && c01Unsure.staticChainVerified === false);
}

console.log(failures === 0 ? "ALL SELF-TESTS PASSED" : `${failures} SELF-TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
