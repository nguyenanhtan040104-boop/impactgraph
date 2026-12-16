// Official ImpactGraph report.json adapter for G1b gate evaluation (lock 8.5 rule 6, 9.3, 10). No ImpactGraph import. Never overwrites.
// Turns official `impactgraph analyze` report.json files (schema 0.1) + chat R pass 3 verdicts into:
//   (1) Pass 3 inputs (identifiers, levels, and symbol-to-symbol hops with file:line only — zero Vendure source text);
//   (2) pair-report.json and must-reach-report.json matching evaluate-g1b.mjs --mode gate.
// Usage:
//   node gate-adapter.mjs extract-pass3 --run-dir DIR --changes changes.json --entrypoints entry.json --out-dir DIR
//   node gate-adapter.mjs build-eval    --run-dir DIR --changes changes.json --entrypoints entry.json --r-pass3 r-pass3.csv
//                                       --analyzer-commit SHA --out-pair pair-report.json
//                                       [--mr-run-dir DIR --must-reach mr-manifest.json --out-mr must-reach-report.json]
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { args, normalizeLf, ordinalCompare, parseCsv, readJson, sha256, toCsv, writeNew } from "./lib.mjs";
import { R_PASS3_HEADER, validateRPass3Rows } from "./lr-gate.mjs";

const RANK = { confirmed: 4, strongly_supported: 3, potential: 2, unknown: 1, "no-evidence": 0 };
const normStep = (s) => s.toLowerCase().replace("-", "_");

function bestStepImpact(report, stepId) {
  const target = normStep(stepId);
  let best = null;
  for (const ji of report.journeyImpacts ?? []) {
    if (ji.step !== target && ji.step !== stepId) continue;
    if (!best || (RANK[ji.level] ?? -1) > (RANK[best.level] ?? -1)) best = ji;
  }
  return best;
}

function summarizeFlow(report, ji) {
  const pathObj = ji.bestPath ?? ji.bestWithinLimit ?? null;
  if (!pathObj || !Array.isArray(pathObj.flow)) return [];
  const nodes = report.display?.nodes ?? {};
  const edges = report.display?.edges ?? {};
  return pathObj.flow.map((f) => {
    const e = edges[f.edge] ?? {};
    return {
      edgeId: f.edge,
      edgeType: e.type ?? null,
      from: nodes[e.from] ?? e.from ?? null,
      to: nodes[e.to] ?? e.to ?? null,
      at: e.at ?? "",
      direction: f.direction,
      hopLevel: f.hop,
      reason: f.reason,
      ...(f.dispatch ? { dispatch: f.dispatch } : {}),
    };
  });
}

export function extractPass3({ runDir, changesPath, entrypointsPath, outDir }) {
  const changes = readJson(changesPath);
  const steps = Object.keys(readJson(entrypointsPath));
  const pairs = [];
  const blankRows = [];
  for (const c of changes) {
    const repPath = join(runDir, c.change_id, "report.json");
    if (!existsSync(repPath)) throw new Error(`missing analyzer report.json for ${c.change_id}: ${repPath}`);
    const rep = readJson(repPath);
    if (rep.schemaVersion !== "0.1") throw new Error(`${repPath}: unexpected schemaVersion ${rep.schemaVersion}`);
    for (const step of steps) {
      const ji = bestStepImpact(rep, step);
      if (!ji || ji.level === "no-evidence") continue;
      const pairId = `${c.change_id}|${step}`;
      pairs.push({
        pair_id: pairId,
        change_id: c.change_id,
        step,
        level: ji.level,
        distance: ji.distance,
        truncated: ji.truncated,
        changedSymbol: rep.display?.nodes?.[ji.changedSymbol] ?? ji.changedSymbol,
        entrypoint: rep.display?.nodes?.[ji.entrypoint] ?? ji.entrypoint,
        weakEvidence: ji.weakEvidence ?? [],
        hops: summarizeFlow(rep, ji),
      });
      blankRows.push({ pair_id: pairId, level: ji.level, dispatch_kind: "", hops_verified: "", note: "" });
    }
  }
  pairs.sort((a, b) => ordinalCompare(a.pair_id, b.pair_id));
  blankRows.sort((a, b) => ordinalCompare(a.pair_id, b.pair_id));
  const repDoc = {
    kind: "pass3-reported-pairs",
    note: "Identifiers, levels, and symbol-to-symbol hops with file:line only; no Vendure source excerpts (lock 8.5 rule 6, U10).",
    pairCount: pairs.length,
    pairs,
  };
  const jsonText = JSON.stringify(repDoc, null, 2);
  const csvText = toCsv(R_PASS3_HEADER, blankRows);
  writeNew(join(outDir, "pass3-reported-pairs.json"), jsonText);
  writeNew(join(outDir, "r-pass3-blank.csv"), csvText);
  return { pairCount: pairs.length, jsonSha256: sha256(jsonText), csvSha256: sha256(csvText) };
}

export function buildEvalInputs({ runDir, changesPath, entrypointsPath, rPass3Path, rPass2Path, analyzerCommit, outPairPath, mrRunDir, mustReachPath, outMrPath }) {
  const changes = readJson(changesPath);
  const steps = Object.keys(readJson(entrypointsPath));
  const reported = [];
  for (const c of changes) {
    const repPath = join(runDir, c.change_id, "report.json");
    if (!existsSync(repPath)) throw new Error(`missing analyzer report.json for ${c.change_id}: ${repPath}`);
    const rep = readJson(repPath);
    for (const step of steps) {
      const ji = bestStepImpact(rep, step);
      const level = ji ? ji.level : "no-evidence";
      if (level !== "no-evidence") reported.push({ pair_id: `${c.change_id}|${step}`, change_id: c.change_id, step, level });
    }
  }
  // Enforce full catalog 9.2 + hops_verified validation on r-pass3.csv (DECISIONS row fd fix).
  const val3 = validateRPass3Rows({ pass3Path: rPass3Path, reportedPairs: reported });
  if (val3.problems.length) throw new Error("r-pass3.csv validation failed:\n  " + val3.problems.slice(0, 20).join("\n  "));

  const { rows } = parseCsv(normalizeLf(readFileSync(rPass3Path, "utf8")));
  const pass3Map = new Map(rows.map((r) => [r.pair_id, r]));

  // Lock 9.3 union: optional --r-pass2 merges reviewer's dispatch_dependent annotation on L's chain.
  const pass2Map = new Map();
  if (rPass2Path) {
    const p2 = parseCsv(normalizeLf(readFileSync(rPass2Path, "utf8")));
    const p2Problems = [];
    for (const col of ["change_id", "step", "dispatch_dependent", "static_chain_verified"]) {
      if (!p2.header.includes(col)) p2Problems.push(`missing column ${col}`);
    }
    if (!p2Problems.length) {
      for (const r of p2.rows) {
        const k = `${r.change_id}|${r.step}`;
        if (!["yes", "no", "unsure"].includes(r.dispatch_dependent)) p2Problems.push(`${k}: invalid dispatch_dependent "${r.dispatch_dependent}"`);
        if (!["yes", "no", "unsure", "not-applicable"].includes(r.static_chain_verified)) p2Problems.push(`${k}: invalid static_chain_verified "${r.static_chain_verified}"`);
        if (r.dispatch_dependent === "yes" && r.static_chain_verified === "not-applicable") p2Problems.push(`${k}: dispatch_dependent=yes cannot have static_chain_verified=not-applicable`);
        pass2Map.set(k, r);
      }
    }
    if (p2Problems.length) throw new Error("r-pass2.csv validation failed:\n  " + p2Problems.slice(0, 20).join("\n  "));
  }

  const pairOut = [];
  for (const p of reported.sort((a, b) => ordinalCompare(a.pair_id, b.pair_id))) {
    const r3 = pass3Map.get(p.pair_id);
    const kinds = r3.dispatch_kind.split("|").map((s) => s.trim()).filter(Boolean);
    const r3Dispatch = !kinds.includes("none");
    const r2 = pass2Map.get(p.pair_id);
    // Strict Lock 8.5 rule 6 & 9.3: dispatch_dependent "yes" or "unsure" enters the G1b-D denominator; "unsure" is unverified.
    const r2Dispatch = r2?.dispatch_dependent === "yes" || r2?.dispatch_dependent === "unsure";
    const dispatchDependent = r3Dispatch || r2Dispatch;
    const entry = { change_id: p.change_id, step: p.step, level: p.level, dispatchDependent };
    if (dispatchDependent) {
      const v3 = !r3Dispatch || r3.hops_verified === "yes";
      const v2 = !r2Dispatch || (r2.dispatch_dependent === "yes" && r2.static_chain_verified === "yes");
      entry.staticChainVerified = v3 && v2;
    }
    pairOut.push(entry);
  }
  const pairDoc = { analyzerCommit, rPass3Sha256: sha256(readFileSync(rPass3Path)), ...(rPass2Path ? { rPass2Sha256: sha256(readFileSync(rPass2Path)) } : {}), pairs: pairOut };
  const pairText = JSON.stringify(pairDoc, null, 2);
  writeNew(outPairPath, pairText);

  let mrSummary = null;
  if (mrRunDir && mustReachPath && outMrPath) {
    // mustReachPath: JSON array of { id, step, symbol } where <mrRunDir>/<id>/report.json holds the official analyzer report.
    const mrItems = readJson(mustReachPath);
    const mrRows = [];
    for (const item of mrItems) {
      const repPath = join(mrRunDir, item.id, "report.json");
      if (!existsSync(repPath)) throw new Error(`missing must-reach report.json for ${item.id}: ${repPath}`);
      const rep = readJson(repPath);
      const ji = bestStepImpact(rep, item.step);
      mrRows.push({ step: item.step, symbol: item.symbol, level: ji ? ji.level : "no-evidence" });
    }
    const mrText = JSON.stringify({ analyzerCommit, rows: mrRows }, null, 2);
    writeNew(outMrPath, mrText);
    mrSummary = { rows: mrRows.length, sha256: sha256(mrText) };
  }
  return { reportedPairs: pairOut.length, pairReportSha256: sha256(pairText), mustReach: mrSummary };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("gate-adapter.mjs")) {
  const a = args(), cmd = a._[0];
  try {
    if (cmd === "extract-pass3") {
      for (const k of ["run-dir", "changes", "entrypoints", "out-dir"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      console.log(JSON.stringify(extractPass3({ runDir: resolve(a["run-dir"]), changesPath: resolve(a.changes), entrypointsPath: resolve(a.entrypoints), outDir: resolve(a["out-dir"]) })));
    } else if (cmd === "build-eval") {
      for (const k of ["run-dir", "changes", "entrypoints", "r-pass3", "analyzer-commit", "out-pair"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      console.log(JSON.stringify(buildEvalInputs({
        runDir: resolve(a["run-dir"]),
        changesPath: resolve(a.changes),
        entrypointsPath: resolve(a.entrypoints),
        rPass3Path: resolve(a["r-pass3"]),
        rPass2Path: typeof a["r-pass2"] === "string" ? resolve(a["r-pass2"]) : undefined,
        analyzerCommit: String(a["analyzer-commit"]),
        outPairPath: resolve(a["out-pair"]),
        mrRunDir: typeof a["mr-run-dir"] === "string" ? resolve(a["mr-run-dir"]) : undefined,
        mustReachPath: typeof a["must-reach"] === "string" ? resolve(a["must-reach"]) : undefined,
        outMrPath: typeof a["out-mr"] === "string" ? resolve(a["out-mr"]) : undefined,
      })));
    } else {
      throw new Error("usage: extract-pass3 | build-eval");
    }
  } catch (e) { console.error("Error: " + e.message); process.exit(1); }
}
