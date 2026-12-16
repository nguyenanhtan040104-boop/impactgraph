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
import { R_PASS3_HEADER, validateRPass3 } from "./lr-gate.mjs";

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

export function buildEvalInputs({ runDir, changesPath, entrypointsPath, rPass3Path, analyzerCommit, outPairPath, mrRunDir, mustReachPath, outMrPath }) {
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
  // Validate r-pass3.csv against the reported pairs before building pair-report.json.
  const tmpReported = { pairs: reported };
  const { header, rows } = parseCsv(normalizeLf(readFileSync(rPass3Path, "utf8")));
  for (const h of R_PASS3_HEADER) if (!header.includes(h)) throw new Error(`r-pass3.csv missing column ${h}`);
  const pass3Map = new Map();
  for (const r of rows) {
    if (pass3Map.has(r.pair_id)) throw new Error(`r-pass3.csv duplicate pair_id ${r.pair_id}`);
    pass3Map.set(r.pair_id, r);
  }
  const pairOut = [];
  for (const p of reported.sort((a, b) => ordinalCompare(a.pair_id, b.pair_id))) {
    const r3 = pass3Map.get(p.pair_id);
    if (!r3) throw new Error(`r-pass3.csv missing reported pair ${p.pair_id}`);
    if (r3.level !== p.level) throw new Error(`${p.pair_id}: r-pass3 level "${r3.level}" != analyzer level "${p.level}"`);
    const kinds = r3.dispatch_kind.split("|").map((s) => s.trim()).filter(Boolean);
    const dispatchDependent = !kinds.includes("none");
    // Lock 8.5 rule 6 & 9.3: unsure counts as not verified (false).
    const entry = { change_id: p.change_id, step: p.step, level: p.level, dispatchDependent };
    if (dispatchDependent) entry.staticChainVerified = r3.hops_verified === "yes";
    pairOut.push(entry);
  }
  if (pass3Map.size !== reported.length) throw new Error(`r-pass3.csv has ${pass3Map.size} rows, expected ${reported.length}`);
  const pairDoc = { analyzerCommit, rPass3Sha256: sha256(readFileSync(rPass3Path)), pairs: pairOut };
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
