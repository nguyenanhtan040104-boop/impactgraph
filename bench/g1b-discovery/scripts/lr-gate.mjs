// L/R gate orchestration, validation, and S10 agreement check (lock 8.5, 9.2, 9.3, S10; lr-prep items 5 & 6). No ImpactGraph import. Never overwrites.
// Usage:
//   node lr-gate.mjs build-manifest  --dir DIR --files f1,f2,... --out INPUT_MANIFEST.json [--pass-label TEXT] [--checkout-commit SHA]
//   node lr-gate.mjs prepare-r-pass1 --sample sample-20.json --changes changes.json --entrypoints entry.json --out-dir DIR
//   node lr-gate.mjs validate-r-pass1 --pass1 r-pass1.csv --sample sample-20.json --changes changes.json
//   node lr-gate.mjs agreement       --labels-l labels-L.csv --r-pass1 r-pass1.csv --sample sample-20.json --out agreement-check.json
//   node lr-gate.mjs prepare-r-pass2 --labels-joined labels-joined.csv --r-pass1 r-pass1.csv --sample sample-20.json --runs runs.json --u-report u-report.json --out-dir DIR
//   node lr-gate.mjs validate-r-pass2 --pass2 r-pass2.csv --inputs r-pass2-inputs.csv
//   node lr-gate.mjs validate-r-pass3 --pass3 r-pass3.csv --reported pass3-reported-pairs.json
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { RESERVED_GATE_SEEDS, REVIEW_SAMPLE_K, args, normalizeLf, ordinalCompare, parseCsv, readJson, sha256, toCsv, writeNew } from "./lib.mjs";

export const PINNED_COMMIT = "13b5a596ca20c251c4e0005a091cc2d7354021e3";
export const L_HEADER = ["change_id", "category", "file", "symbol", "journey", "step", "impact", "impact_basis", "chain", "confidence"];
export const R_PASS2_HEADER = ["change_id", "step", "selection", "l_impact", "r_pass1_impact", "verdict", "reason", "chain_check", "dispatch_dependent", "static_chain_verified"];
export const R_PASS3_HEADER = ["pair_id", "level", "dispatch_kind", "hops_verified", "note"];
export const DISPATCH_KINDS = ["none", "event-bus", "payment-handler", "fulfillment-handler", "strategies", "state-machines", "di-decorators", "args-any"];
export const MAX_DISAGREEMENTS = 2;

const pairKey = (c, s) => `${c}|${s}`;
const journeyOf = (s) => s.split("-")[0];
export const DISPATCH_RE = /(?:^|[^\w])(event[\s-]*bus\w*|eventbus\w*|payment[\s-]*(?:method[\s-]*)?handler\w*|paymentmethodhandler\w*|fulfil+ment[\s-]*handler\w*|fulfillmenthandler\w*|strateg(?:y|ies)|state[\s-]*machine\w*|@inject\w*|di[\s-]*container\w*|decorator\w*|dispatch\w*|interceptor\w*|subscriber\w*|guard\w*|hydrat\w*|resolver\w*|args[\s-]*any)(?=$|[^\w])/i;

function checkSampleDoc(sample) {
  if (sample.purpose !== "review-sample") throw new Error(`sample purpose must be "review-sample", got ${JSON.stringify(sample.purpose)}`);
  if (sample.mode === "gate" && sample.seed !== RESERVED_GATE_SEEDS["review-sample"]) throw new Error(`gate review sample must use seed ${RESERVED_GATE_SEEDS["review-sample"]}`);
  if (!Array.isArray(sample.selected) || sample.selected.length !== REVIEW_SAMPLE_K) throw new Error(`review sample must have exactly ${REVIEW_SAMPLE_K} pairs, got ${sample.selected?.length}`);
  const keys = sample.selected.map((x) => {
    const cid = x.change_id ?? x.file;
    const step = x.step ?? x.symbol;
    if (!cid || !step) throw new Error("sample entry missing change_id/step");
    return { change_id: cid, step, key: pairKey(cid, step) };
  });
  if (new Set(keys.map((k) => k.key)).size !== REVIEW_SAMPLE_K) throw new Error("review sample has duplicate pairs");
  return keys;
}

export function buildManifest({ dir, files, out, passLabel, checkoutCommit }) {
  const baseDir = resolve(dir);
  const items = files.map((f) => {
    const rel = f.replace(/\\/g, "/");
    const full = join(baseDir, rel);
    if (!existsSync(full)) throw new Error(`manifest file missing: ${full}`);
    const buf = readFileSync(full);
    return { file: rel, sha256: sha256(buf), size: statSync(full).size };
  }).sort((x, y) => ordinalCompare(x.file, y.file));
  const doc = {
    kind: "lr-input-manifest",
    pass: passLabel ?? "unspecified",
    createdAt: new Date().toISOString(),
    vendureCheckout: {
      commit: checkoutCommit ?? PINNED_COMMIT,
      form: "F1-read-only-pointer",
      copyMade: false,
      note: "Read in place from existing read-only checkout; no code packet or spec copy made (DECISIONS rows em, ep).",
    },
    fileCount: items.length,
    files: items,
    manifestSha256: sha256(items.map((x) => `${x.file}\t${x.sha256}\t${x.size}\n`).join("")),
  };
  writeNew(out, JSON.stringify(doc, null, 2));
  return doc;
}

export function prepareRPass1({ samplePath, changesPath, entrypointsPath, outDir }) {
  const sample = readJson(samplePath);
  const pairs = checkSampleDoc(sample);
  const changes = readJson(changesPath);
  const entry = readJson(entrypointsPath);
  const byId = new Map(changes.map((c) => [c.change_id, c]));
  const usedIds = new Set();
  const rows = [];
  for (const p of pairs) {
    const c = byId.get(p.change_id);
    if (!c) throw new Error(`sampled change ${p.change_id} not found in changes.json`);
    if (!(p.step in entry)) throw new Error(`sampled step ${p.step} not found in entrypoints`);
    usedIds.add(p.change_id);
    rows.push({ change_id: c.change_id, category: c.category, file: c.file, symbol: c.symbol, journey: journeyOf(p.step), step: p.step, impact: "", impact_basis: "", chain: "", confidence: "" });
  }
  const subChanges = changes.filter((c) => usedIds.has(c.change_id));
  const csvPath = join(outDir, "r-pass1-blank.csv");
  const chPath = join(outDir, "r-pass1-changes.json");
  const csvText = toCsv(L_HEADER, rows);
  const chText = JSON.stringify(subChanges, null, 2);
  writeNew(csvPath, csvText);
  writeNew(chPath, chText);
  return { csvPath, chPath, pairCount: rows.length, changeCount: subChanges.length, csvSha256: sha256(csvText), changesSha256: sha256(chText) };
}

export function validateRPass1({ pass1Path, samplePath, changesPath }) {
  const sample = readJson(samplePath);
  const pairs = checkSampleDoc(sample);
  const expected = new Set(pairs.map((p) => p.key));
  const changes = new Map(readJson(changesPath).map((c) => [c.change_id, c]));
  const { header, rows } = parseCsv(normalizeLf(readFileSync(pass1Path, "utf8")));
  const problems = [];
  for (const h of L_HEADER) if (!header.includes(h)) problems.push(`missing column ${h}`);
  if (header.includes("reachable")) problems.push("pass 1 file must not contain reachable column (lock 8.5 rule 4)");
  const seen = new Set();
  for (const r of rows) {
    const k = pairKey(r.change_id, r.step);
    if (seen.has(k)) problems.push(`duplicate row ${k}`);
    seen.add(k);
    if (!expected.has(k)) problems.push(`unexpected pair ${k} not in 20-pair sample`);
    if (!["impacted", "not-impacted"].includes(r.impact)) problems.push(`${k}: invalid impact "${r.impact}"`);
    if (r.impact === "impacted" && !r.impact_basis.trim()) problems.push(`${k}: impacted needs impact_basis`);
    const ch = changes.get(r.change_id);
    if (ch && ch.category === "cosmetic" && r.impact === "impacted") problems.push(`${k}: cosmetic change labeled impacted`);
    if (!["", "sure", "unsure"].includes(r.confidence)) problems.push(`${k}: invalid confidence "${r.confidence}"`);
  }
  for (const k of expected) if (!seen.has(k)) problems.push(`missing sampled pair ${k}`);
  return { rows: rows.length, problems };
}

export function computeAgreement({ labelsLPath, rPass1Path, samplePath, outPath }) {
  const sample = readJson(samplePath);
  const pairs = checkSampleDoc(sample);
  const lText = normalizeLf(readFileSync(labelsLPath, "utf8"));
  const rText = normalizeLf(readFileSync(rPass1Path, "utf8"));
  const lRows = new Map(parseCsv(lText).rows.map((r) => [pairKey(r.change_id, r.step), r]));
  const rRows = new Map(parseCsv(rText).rows.map((r) => [pairKey(r.change_id, r.step), r]));
  const details = [];
  let disagreements = 0;
  for (const p of pairs) {
    const l = lRows.get(p.key), r = rRows.get(p.key);
    if (!l) throw new Error(`missing pair ${p.key} in L labels`);
    if (!r) throw new Error(`missing pair ${p.key} in R pass 1 labels`);
    const impactDiff = l.impact !== r.impact;
    const lUnsure = l.confidence === "unsure";
    const rUnsure = r.confidence === "unsure";
    const isDisagreement = impactDiff || lUnsure || rUnsure;
    if (isDisagreement) disagreements++;
    details.push({ change_id: p.change_id, step: p.step, l_impact: l.impact, l_confidence: l.confidence, r_pass1_impact: r.impact, r_pass1_confidence: r.confidence, disagreement: isDisagreement, reasons: [impactDiff ? "impact-differs" : null, lUnsure ? "l-unsure" : null, rUnsure ? "r-unsure" : null].filter(Boolean) });
  }
  const status = disagreements <= MAX_DISAGREEMENTS ? "pass" : "stop-s10";
  const doc = {
    kind: "lr-agreement-check",
    rule: "lock 8.5 rule 7 & S10: at most 2 disagreements out of 20 (unsure from either chat counts as a disagreement)",
    sampleSize: pairs.length,
    disagreements,
    maxAllowed: MAX_DISAGREEMENTS,
    status,
    labelsLSha256: sha256(lText),
    rPass1Sha256: sha256(rText),
    sampleSha256: sha256(readFileSync(samplePath)),
    pairs: details,
  };
  writeNew(outPath, JSON.stringify(doc, null, 2));
  return doc;
}

export function prepareRPass2({ labelsJoinedPath, rPass1Path, samplePath, runsPath, uReportPath, outDir }) {
  const sample = readJson(samplePath);
  const samplePairs = checkSampleDoc(sample);
  const sampleSet = new Set(samplePairs.map((p) => p.key));
  const lRows = parseCsv(normalizeLf(readFileSync(labelsJoinedPath, "utf8"))).rows;
  const r1Map = new Map(parseCsv(normalizeLf(readFileSync(rPass1Path, "utf8"))).rows.map((r) => [pairKey(r.change_id, r.step), r]));
  const runsMap = readJson(runsPath);
  const uReport = readJson(uReportPath);
  // Load step coverage sets per run for mechanical not-executed evidence (lock 8.5 rule 5).
  const groups = Object.entries(runsMap).map(([name, paths]) => ({ name, paths, docs: paths.map((p) => ({ path: p, sha256: sha256(readFileSync(p)), doc: readJson(p) })) }));
  const uByStep = new Map();
  for (const row of uReport.rows ?? []) {
    if (!uByStep.has(row.step)) uByStep.set(row.step, []);
    uByStep.get(row.step).push({ label: row.label, mappedCount: row.mappedCount, unmappedInScopeCount: row.unmappedInScopeCount, u: row.u });
  }

  const inputRows = [];
  const blankRows = [];
  const mechEvidence = [];
  for (const r of lRows) {
    const k = pairKey(r.change_id, r.step);
    const inSample = sampleSet.has(k);
    const hasDispatch = Boolean(r.chain && DISPATCH_RE.test(r.chain));
    const isNotExec = r.reachable === "not-executed" && r.impact === "impacted";
    if (!inSample && !hasDispatch && !isNotExec) continue;
    const tags = [inSample ? "sample" : null, hasDispatch ? "dispatch" : null, isNotExec ? "not-executed" : null].filter(Boolean);
    const selection = tags.join("+");
    const r1Impact = inSample ? (r1Map.get(k)?.impact ?? "") : "";
    inputRows.push({
      change_id: r.change_id,
      step: r.step,
      selection,
      category: r.category,
      file: r.file,
      symbol: r.symbol,
      reachable: r.reachable,
      l_impact: r.impact,
      l_impact_basis: r.impact_basis,
      l_chain: r.chain,
      l_confidence: r.confidence,
      r_pass1_impact: r1Impact,
    });
    blankRows.push({
      change_id: r.change_id,
      step: r.step,
      selection,
      l_impact: r.impact,
      r_pass1_impact: r1Impact,
      verdict: "",
      reason: "",
      chain_check: "",
      dispatch_dependent: "",
      static_chain_verified: "",
    });
    if (r.reachable === "not-executed") {
      const holders = groups.filter((g) => g.docs.every((d) => d.doc.steps?.[r.step]));
      const stepRuns = holders.length === 1 ? holders[0].docs.map((d, idx) => {
        const mapped = d.doc.steps[r.step].mapped ?? [];
        const at = r.symbol.lastIndexOf("@");
        const start = at >= 0 ? Number(r.symbol.slice(at + 1)) : -1;
        const name = at >= 0 ? r.symbol.slice(0, at).split(".").pop() : r.symbol;
        const matched = mapped.filter((m) => {
          const [mf, ml, ...rest] = m.split(":");
          const mn = rest.join(":").replace(/^(get|set|async|static) /, "");
          return mf === r.file && mn === name && (start < 0 || Math.abs(Number(ml) - start) <= 5);
        });
        return { run: idx + 1, conversionSha256: d.sha256, stepMappedCount: mapped.length, symbolPresent: matched.length > 0, matchedKeys: matched };
      }) : [];
      mechEvidence.push({ change_id: r.change_id, step: r.step, file: r.file, symbol: r.symbol, reachable: r.reachable, stepDeltaRuns: stepRuns, uReportRows: uByStep.get(r.step) ?? [] });
    }
  }
  const inHeader = ["change_id", "step", "selection", "category", "file", "symbol", "reachable", "l_impact", "l_impact_basis", "l_chain", "l_confidence", "r_pass1_impact"];
  const inCsv = toCsv(inHeader, inputRows);
  const blankCsv = toCsv(R_PASS2_HEADER, blankRows);
  const mechJson = JSON.stringify({ kind: "r-pass2-mechanical-evidence", uReportRowsSha256: uReport.rowsSha256 ?? null, notExecutedCount: mechEvidence.length, items: mechEvidence }, null, 2);
  writeNew(join(outDir, "r-pass2-inputs.csv"), inCsv);
  writeNew(join(outDir, "r-pass2-blank.csv"), blankCsv);
  writeNew(join(outDir, "r-pass2-mechanical-evidence.json"), mechJson);
  return { totalRows: inputRows.length, notExecutedEvidenceCount: mechEvidence.length };
}

export function validateRPass2({ pass2Path, inputsPath }) {
  const inRows = parseCsv(normalizeLf(readFileSync(inputsPath, "utf8"))).rows;
  const expected = new Map(inRows.map((r) => [pairKey(r.change_id, r.step), r]));
  const { header, rows } = parseCsv(normalizeLf(readFileSync(pass2Path, "utf8")));
  const problems = [];
  for (const h of R_PASS2_HEADER) if (!header.includes(h)) problems.push(`missing column ${h}`);
  const seen = new Set();
  for (const r of rows) {
    const k = pairKey(r.change_id, r.step);
    if (seen.has(k)) problems.push(`duplicate row ${k}`);
    seen.add(k);
    const exp = expected.get(k);
    if (!exp) { problems.push(`unexpected row ${k}`); continue; }
    if (r.selection !== exp.selection) problems.push(`${k}: selection "${r.selection}" != expected "${exp.selection}"`);
    if (r.l_impact !== exp.l_impact) problems.push(`${k}: l_impact "${r.l_impact}" != expected "${exp.l_impact}"`);
    if (r.r_pass1_impact !== exp.r_pass1_impact) problems.push(`${k}: r_pass1_impact differs from pass 1`);
    if (!["agree", "disagree", "unsure"].includes(r.verdict)) problems.push(`${k}: invalid verdict "${r.verdict}"`);
    if (!r.reason.trim()) problems.push(`${k}: reason must not be empty`);
    if (!["verified", "not-verified", "not-applicable"].includes(r.chain_check)) problems.push(`${k}: invalid chain_check "${r.chain_check}"`);
    if (!["yes", "no", "unsure"].includes(r.dispatch_dependent)) problems.push(`${k}: invalid dispatch_dependent "${r.dispatch_dependent}"`);
    if (!["yes", "no", "unsure", "not-applicable"].includes(r.static_chain_verified)) problems.push(`${k}: invalid static_chain_verified "${r.static_chain_verified}"`);
    if (r.dispatch_dependent === "yes" && r.static_chain_verified === "not-applicable") problems.push(`${k}: dispatch_dependent=yes cannot have static_chain_verified=not-applicable`);
  }
  for (const k of expected.keys()) if (!seen.has(k)) problems.push(`missing row ${k}`);
  return { rows: rows.length, problems };
}

export function validateRPass3Rows({ pass3Path, reportedPairs }) {
  const expected = new Map((reportedPairs ?? []).map((p) => [p.pair_id, p]));
  const { header, rows } = parseCsv(normalizeLf(readFileSync(pass3Path, "utf8")));
  const problems = [];
  for (const h of R_PASS3_HEADER) if (!header.includes(h)) problems.push(`missing column ${h}`);
  const seen = new Set();
  for (const r of rows) {
    const k = r.pair_id;
    if (seen.has(k)) problems.push(`duplicate pair_id ${k}`);
    seen.add(k);
    const exp = expected.get(k);
    if (!exp) { problems.push(`unexpected pair_id ${k}`); continue; }
    if (r.level !== exp.level) problems.push(`${k}: level "${r.level}" != reported "${exp.level}"`);
    const kinds = r.dispatch_kind.split("|").map((s) => s.trim()).filter(Boolean);
    if (kinds.length === 0 || kinds.some((x) => !DISPATCH_KINDS.includes(x))) problems.push(`${k}: invalid dispatch_kind "${r.dispatch_kind}" (catalog 9.2 only)`);
    if (kinds.includes("none") && kinds.length > 1) problems.push(`${k}: dispatch_kind cannot combine "none" with another kind`);
    if (!["yes", "no", "unsure", "not-applicable"].includes(r.hops_verified)) problems.push(`${k}: invalid hops_verified "${r.hops_verified}"`);
    const isDispatch = !kinds.includes("none");
    if (isDispatch && ["confirmed", "strongly_supported"].includes(r.level) && r.hops_verified === "not-applicable") {
      problems.push(`${k}: dispatch-dependent ${r.level} pair must have hops_verified yes, no, or unsure (lock 8.5 rule 6)`);
    }
    if (!r.note.trim()) problems.push(`${k}: note must not be empty`);
  }
  for (const k of expected.keys()) if (!seen.has(k)) problems.push(`missing reported pair ${k}`);
  return { rows: rows.length, problems };
}

export function validateRPass3({ pass3Path, reportedPath }) {
  const rep = readJson(reportedPath);
  return validateRPass3Rows({ pass3Path, reportedPairs: rep.pairs ?? [] });
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("lr-gate.mjs")) {
  const a = args(), cmd = a._[0];
  try {
    if (cmd === "build-manifest") {
      for (const k of ["dir", "files", "out"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const r = buildManifest({ dir: a.dir, files: a.files.split(",").filter(Boolean), out: resolve(a.out), passLabel: typeof a["pass-label"] === "string" ? a["pass-label"] : undefined, checkoutCommit: typeof a["checkout-commit"] === "string" ? a["checkout-commit"] : undefined });
      console.log(JSON.stringify({ out: resolve(a.out), fileCount: r.fileCount, manifestSha256: r.manifestSha256 }));
    } else if (cmd === "prepare-r-pass1") {
      for (const k of ["sample", "changes", "entrypoints", "out-dir"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      console.log(JSON.stringify(prepareRPass1({ samplePath: resolve(a.sample), changesPath: resolve(a.changes), entrypointsPath: resolve(a.entrypoints), outDir: resolve(a["out-dir"]) })));
    } else if (cmd === "validate-r-pass1") {
      for (const k of ["pass1", "sample", "changes"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const r = validateRPass1({ pass1Path: resolve(a.pass1), samplePath: resolve(a.sample), changesPath: resolve(a.changes) });
      console.log(JSON.stringify({ rows: r.rows, problems: r.problems.length }));
      for (const p of r.problems) console.log(p);
      process.exit(r.problems.length ? 1 : 0);
    } else if (cmd === "agreement") {
      for (const k of ["labels-l", "r-pass1", "sample", "out"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const r = computeAgreement({ labelsLPath: resolve(a["labels-l"]), rPass1Path: resolve(a["r-pass1"]), samplePath: resolve(a.sample), outPath: resolve(a.out) });
      console.log(JSON.stringify({ status: r.status, disagreements: r.disagreements, sampleSize: r.sampleSize, maxAllowed: r.maxAllowed }));
      process.exit(r.status === "pass" ? 0 : 2);
    } else if (cmd === "prepare-r-pass2") {
      for (const k of ["labels-joined", "r-pass1", "sample", "runs", "u-report", "out-dir"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      console.log(JSON.stringify(prepareRPass2({ labelsJoinedPath: resolve(a["labels-joined"]), rPass1Path: resolve(a["r-pass1"]), samplePath: resolve(a.sample), runsPath: resolve(a.runs), uReportPath: resolve(a["u-report"]), outDir: resolve(a["out-dir"]) })));
    } else if (cmd === "validate-r-pass2") {
      for (const k of ["pass2", "inputs"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const r = validateRPass2({ pass2Path: resolve(a.pass2), inputsPath: resolve(a.inputs) });
      console.log(JSON.stringify({ rows: r.rows, problems: r.problems.length }));
      for (const p of r.problems) console.log(p);
      process.exit(r.problems.length ? 1 : 0);
    } else if (cmd === "validate-r-pass3") {
      for (const k of ["pass3", "reported"]) if (typeof a[k] !== "string") throw new Error(`missing --${k}`);
      const r = validateRPass3({ pass3Path: resolve(a.pass3), reportedPath: resolve(a.reported) });
      console.log(JSON.stringify({ rows: r.rows, problems: r.problems.length }));
      for (const p of r.problems) console.log(p);
      process.exit(r.problems.length ? 1 : 0);
    } else {
      throw new Error("usage: build-manifest | prepare-r-pass1 | validate-r-pass1 | agreement | prepare-r-pass2 | validate-r-pass2 | validate-r-pass3");
    }
  } catch (e) { console.error("Error: " + e.message); process.exit(1); }
}
