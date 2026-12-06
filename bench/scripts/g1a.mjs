// G1a benchmark harness. Usage: node bench/scripts/g1a.mjs <target-name> [--out bench/results]
// Reads bench/g1a.config.json (locked before the first run). Writes raw outputs and blank review sheets.
// It never labels anything: precision and classification verdicts are left empty for an independent reviewer.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildIndex, canonicalJson, extractGraph, globToRegExp, loadProject, matchesAny,
} from "../../dist/src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");
const cfg = JSON.parse(readFileSync(join(repoRoot, "bench/g1a.config.json"), "utf8"));
const name = process.argv[2];
const target = cfg.targets.find((t) => t.name === name);
if (!target) { console.error(`unknown target ${name}; known: ${cfg.targets.map((t) => t.name).join(", ")}`); process.exit(2); }
const outDir = join(repoRoot, process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "bench/results", name);
mkdirSync(outDir, { recursive: true });

const root = join(repoRoot, target.path);
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
if (git("rev-parse", "HEAD") !== target.commit) { console.error(`checkout is not at the pinned commit ${target.commit}`); process.exit(3); }
if (git("status", "--porcelain", "--untracked-files=no") !== "") { console.error("pinned checkout has local modifications"); process.exit(3); }

const scopeRes = target.sourceScope.map(globToRegExp);
const inScope = (file) => matchesAny(file, scopeRes);
const sha = (s) => createHash("sha256").update(s).digest("hex");

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Deterministic sample: sort by key, seeded Fisher-Yates, take the first `size`. */
function sample(pool, key, size, seed) {
  const a = [...pool].sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
  const rnd = mulberry32(seed);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, size);
}
const csv = (rows) => rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""').replace(/\r?\n/g, "\\n")}"`).join(",")).join("\n") + "\n";
const fileOfId = (id) => (id.startsWith("sym:") ? id.slice(4, id.indexOf("#")) : id.startsWith("file:") ? id.slice(5) : null);
const srcLines = new Map();
function context(file, line, before = 2, after = 2) {
  if (!srcLines.has(file)) srcLines.set(file, readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n").split("\n"));
  const L = srcLines.get(file);
  const out = [];
  for (let i = Math.max(1, line - before); i <= Math.min(L.length, line + after); i++) out.push(`${i === line ? ">" : " "}${String(i).padStart(5)} | ${L[i - 1]}`);
  return out.join("\n");
}

// ---- run -------------------------------------------------------------------------------------------
const t0 = Date.now();
const project = loadProject({ root, tsconfig: target.tsconfig });
const index = buildIndex(project);
const log = [];
const graph = extractGraph(project, index, { callSiteLog: log });
const extractMs = Date.now() - t0;
const graphJson = canonicalJson(graph);

// environment health: semantic diagnostics in scope files (explains unresolved-symbol, never used to adjust anything)
const diagCodes = {};
let diagCount = 0;
for (const f of project.files) {
  if (!inScope(f.path)) continue;
  for (const d of project.program.getSemanticDiagnostics(f.sourceFile)) { diagCount++; diagCodes[`TS${d.code}`] = (diagCodes[`TS${d.code}`] ?? 0) + 1; }
}

// ---- metrics ---------------------------------------------------------------------------------------
const scoped = log.filter((r) => inScope(r.file));
const cls = { R: 0, H: 0, A: 0, U: 0, E: 0, I: 0 };
const uByReason = {};
for (const r of scoped) { cls[r.class]++; if (r.class === "U") uByReason[r.reason] = (uByReason[r.reason] ?? 0) + 1; }
const N = cls.R + cls.H + cls.A + cls.U;
const rate = (x) => (N === 0 ? null : +(x / N).toFixed(4));
const T = cfg.thresholds;
const rates = {
  "G1a-1_uniqueResolution": { value: rate(cls.R), threshold: `>= ${T["G1a-1_minUniqueResolution"]}`, pass: N > 0 && cls.R / N >= T["G1a-1_minUniqueResolution"] },
  "G1a-2_unresolvedSymbol": { value: rate(uByReason["unresolved-symbol"] ?? 0), threshold: `<= ${T["G1a-2_maxUnresolvedSymbol"]}`, pass: N > 0 && (uByReason["unresolved-symbol"] ?? 0) / N <= T["G1a-2_maxUnresolvedSymbol"] },
  "G1a-3_unresolvedPlusAmbiguous": { value: rate(cls.A + cls.U), threshold: `<= ${T["G1a-3_maxUnresolvedPlusAmbiguous"]}`, pass: N > 0 && (cls.A + cls.U) / N <= T["G1a-3_maxUnresolvedPlusAmbiguous"] },
  "G1a-4_precision": { value: null, threshold: `>= ${T["G1a-4_minCorrectOf100"]} correct of 100 and 0 fabricated`, pass: null, status: "pending independent review" },
  "G1a-5_classification": { value: null, threshold: `>= ${T["G1a-5_minClassificationAccuracy"]}`, pass: null, status: "pending independent review" },
  "info_HRate": { value: rate(cls.H), alert: N > 0 && cls.H / N > T["info_alertHRate"] },
};
const edgeTable = {};
const edgeTableInScope = {};
for (const e of graph.edges) {
  const k = `${e.type}/${e.confidence}`;
  edgeTable[k] = (edgeTable[k] ?? 0) + 1;
  const f = fileOfId(e.from);
  if (f && inScope(f)) edgeTableInScope[k] = (edgeTableInScope[k] ?? 0) + 1;
}
const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
const unresolvedInScope = graph.unresolved.filter((u) => { const f = fileOfId(u.enclosing); return f && inScope(f); }).length;

// ---- samples ---------------------------------------------------------------------------------------
const prec = cfg.precisionSample;
const edgePool = graph.edges.filter((e) => prec.edgeTypes.includes(e.type) && (fileOfId(e.from) ? inScope(fileOfId(e.from)) : false));
const precPick = sample(edgePool, (e) => e.id, prec.size, prec.seed);
const precRows = [["sample_no", "edge_id", "type", "from", "to", "claimed_confidence", "reason", "evidence_file", "evidence_line", "evidence_excerpt", "evidence_note", "source_context", "VERDICT (correct | wrong-target | fabricated)", "reviewer_comment"]];
precPick.forEach((e, i) => {
  const ev = e.evidence[0];
  precRows.push([i + 1, e.id, e.type, e.from, e.to, e.confidence, e.reason, ev.file, ev.range.start.line, ev.excerpt, ev.note ?? "", context(ev.file, ev.range.start.line), "", ""]);
});

const cs = cfg.classificationSample;
const sitePool = scoped.filter((r) => cs.classes.includes(r.class));
const sitePick = sample(sitePool, (r) => `${r.file}:${String(r.line).padStart(8, "0")}:${String(r.col).padStart(8, "0")}`, cs.size, cs.seed);
const edgesByEnclosing = new Map();
for (const e of graph.edges) if (e.type === "calls") { const l = edgesByEnclosing.get(e.from) ?? []; l.push(e); edgesByEnclosing.set(e.from, l); }
const clsRows = [["sample_no", "file", "line", "col", "assigned_class (H=interface/abstract member, A=ambiguous, U=unresolved)", "assigned_reason", "targets_in_graph", "source_context", "VERDICT (accurate | inaccurate)", "reviewer_comment"]];
sitePick.forEach((r, i) => {
  const targets = (edgesByEnclosing.get(r.enclosing) ?? []).filter((e) => e.evidence[0].file === r.file && e.evidence[0].range.start.line === r.line && e.evidence[0].range.start.col === r.col).map((e) => `${e.to} [${e.confidence}]`).join("; ");
  clsRows.push([i + 1, r.file, r.line, r.col, r.class, r.reason ?? (r.class === "H" ? "declared-member" : "ambiguous-target"), targets, context(r.file, r.line), "", ""]);
});

// ---- write -----------------------------------------------------------------------------------------
const lock = ["package-lock.json", "yarn.lock", "pnpm-lock.yaml"].map((f) => join(root, f)).find((f) => { try { readFileSync(f); return true; } catch { return false; } });
const runInfo = {
  target: name, repo: target.repo, commit: target.commit, license: target.license, tsconfig: target.tsconfig,
  install: target.install, sourceScope: target.sourceScope, scopeNote: target.scopeNote,
  tool: { name: "impactgraph", commit: execFileSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" }).trim(), typescript: project.typescriptVersion },
  node: process.version, platform: process.platform,
  lockfile: lock ? { file: lock.slice(root.length + 1), sha256: sha(readFileSync(lock, "utf8").replace(/\r\n/g, "\n")) } : null,
  graphSha256: sha(graphJson), samples: { precision: { size: precPick.length, poolSize: edgePool.length, seed: prec.seed }, classification: { size: sitePick.length, poolSize: sitePool.length, seed: cs.seed } },
  extractMs, command: `node bench/scripts/g1a.mjs ${name}`,
};
const metrics = {
  programFiles: project.files.length, inScopeFiles: project.files.filter((f) => inScope(f.path)).length,
  callSitesInScope: { ...cls, N, uByReason: sortKeys(uByReason) }, callSitesOutOfScope: log.length - scoped.length,
  rates, graphNodes: graph.nodes.length, graphEdgesByTypeAndConfidence: sortKeys(edgeTable), graphEdgesInScope: sortKeys(edgeTableInScope),
  unresolvedSitesInScope: unresolvedInScope, semanticDiagnosticsInScopeFiles: { total: diagCount, byCode: sortKeys(diagCodes) },
};
writeFileSync(join(outDir, "run.json"), JSON.stringify(runInfo, null, 2) + "\n");
writeFileSync(join(outDir, "metrics.json"), JSON.stringify(metrics, null, 2) + "\n");
writeFileSync(join(outDir, "callsites.jsonl"), log.map((r) => JSON.stringify({ ...r, inScope: inScope(r.file) })).join("\n") + "\n");
writeFileSync(join(outDir, "sample-precision.csv"), csv(precRows));
writeFileSync(join(outDir, "sample-classification.csv"), csv(clsRows));
writeFileSync(join(outDir, "graph.json"), graphJson);
console.log(JSON.stringify({ target: name, N, ...cls, rates: Object.fromEntries(Object.entries(rates).map(([k, v]) => [k, v.value])), sampleSizes: [precPick.length, sitePick.length] }, null, 1));
