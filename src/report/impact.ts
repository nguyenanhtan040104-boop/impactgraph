import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AnalysisError } from "../errors.js";
import { computeInputDigest, type DigestFile } from "../git/snapshot.js";
import { sha256Hex } from "../util/text.js";
import { repoRoot } from "../git/refs.js";
import { resolveSnapshot, type Snapshot } from "../git/snapshot.js";
import { diffAgainst, untrackedDiffs } from "../git/diff.js";
import { showFile } from "../git/run.js";
import { hasBuildConfigChange, unmappedChanges, type UnmappedChange } from "../git/classify.js";
import { bindJourneys, type JourneySpec } from "../graph/journeys.js";
import { cmp, STRENGTH, type Graph, type Level } from "../graph/model.js";
import { buildFlow, stepImpacts, bestPerStep, type BestPath, type StepImpact } from "../impact/flow.js";
import { completenessOf, unionCompleteness, COMPLETENESS_NOTE, type CompletenessDetail } from "../impact/completeness.js";
import { rankTests, type RankedTest } from "../impact/tests.js";
import { addTests } from "../ts/tests.js";
import { loadConfig } from "../journey/config.js";
import { formatJourneyError } from "../journey/load.js";
import { loadJourneys } from "../journey/validate.js";
import { buildIndex } from "../ts/symbols.js";
import { loadProject } from "../ts/program.js";
import { extractGraph } from "../ts/edges.js";
import { mapChanges, type ChangeSet } from "../ts/changes.js";

export type StepLevel = Level | "no-evidence";

/** What a completeness value does not count (MVP_SPEC 4.3.1). Printed with every completeness value. */
export const NOT_COUNTED = [
  "structural-implementations", "object-literal-implementations", "decorators", "framework-routing", "top-level-module-code",
];

export interface ReportCompleteness {
  unresolvedSites: number;
  byReason: Record<string, number>;
  reachableSymbols: number;
  truncated: boolean;
  limit: number;
  notCounted: string[];
}

export interface JourneyImpact {
  journey: string;
  step: string;
  criticality: string;
  /** Entrypoint symbol id of the step. */
  entrypoint: string;
  /** Changed symbol (or `file:` module id) that gives the best path; null when no path exists. */
  changedSymbol: string | null;
  level: StepLevel;
  distance: number | null;
  bestPath: BestPath | null;
  truncated: boolean;
  flowOmittedReason?: "distance-exceeds-maxDepth";
  bestWithinLimit: BestPath | null;
  weakEvidence: string[];
  completeness: ReportCompleteness;
}

export interface ImpactReport {
  schemaVersion: "0.1";
  /** File name of the graph written beside this report. */
  graph: string;
  meta: Graph["meta"];
  snapshot: Snapshot | null;
  analysis: { maxDepth: number; completenessMaxSymbols: number };
  summary: {
    changedSymbols: number;
    cosmeticChanges: number;
    stepSummary: Record<StepLevel, number>;
    testsRecommended: number;
    unresolvedSites: number;
    unresolvedSitesTruncated: boolean;
  };
  changes: { symbol: string; file: string; module: boolean; cosmetic: boolean; evidence: never[] }[];
  unmappedChanges: UnmappedChange[];
  journeyImpacts: JourneyImpact[];
  /** Tests ranked by MVP_SPEC 5.2. Empty when the project has no test files or no test reaches a changed symbol. */
  tests: RankedTest[];
  limitations: string[];
  /** Names for every id the text and HTML renderings print. Not part of the stable schema. */
  display: { nodes: Record<string, string>; edges: Record<string, { type: string; from: string; to: string; at: string; reason: string }> };
}

const LIMITATIONS = [
  "coverage-not-provided", "deleted-and-renamed-symbols-not-traced", "history-not-used",
  "interface-change-not-propagated-to-implementations", "object-literal-implementations-not-linked",
  "object-literal-method-attribution", "readonly-function-property-assumed-fixed", "single-tsconfig",
];

const LEVEL_ORDER: StepLevel[] = ["confirmed", "strongly_supported", "potential", "unknown", "no-evidence"];

export interface ComputeInput {
  graph: Graph;
  journeys: JourneySpec[];
  changes: ChangeSet;
  unmapped?: UnmappedChange[];
  snapshot?: Snapshot | null;
  maxDepth: number;
  completenessMaxSymbols: number;
}

const toCompleteness = (c: CompletenessDetail): ReportCompleteness => ({
  unresolvedSites: c.unresolvedSites, byReason: c.byReason, reachableSymbols: c.reachableSymbols,
  truncated: c.truncated, limit: c.limit, notCounted: NOT_COUNTED,
});

/**
 * Journey impacts from a graph, declared journeys and a change set. Pure: no git, no disk. Cosmetic changes are listed
 * but never searched (AC-09). Every declared step appears, with `no-evidence` when no path exists, because a missing
 * row would read as "checked and clear".
 */
export function computeImpact(input: ComputeInput): ImpactReport {
  const { journeys, changes, maxDepth } = input;
  const bound = bindJourneys(input.graph, journeys);
  const flow = buildFlow(bound);
  const critOf = new Map(journeys.map((j) => [j.id, j.criticality ?? "unspecified"]));
  const nodeIds = new Set(bound.nodes.map((n) => n.id));

  const entries = [
    ...changes.symbols.map((s) => ({ id: s.id, file: s.file, module: false, cosmetic: s.cosmetic })),
    ...changes.modules.map((m) => ({ id: `file:${m.file}`, file: m.file, module: true, cosmetic: m.cosmetic })),
  ].sort((a, b) => cmp(a.id, b.id));
  const searched = entries.filter((e) => !e.cosmetic && nodeIds.has(e.id)).map((e) => e.id);

  const allImpacts = stepImpacts(bound, flow, searched, maxDepth);
  const best = bestPerStep(allImpacts);
  const entryOf = new Map<string, string>();
  for (const e of bound.edges) if (e.type === "entrypoint") entryOf.set(e.from, e.to);

  const cache = new Map<string, CompletenessDetail>();
  const completeness = (ep: string): CompletenessDetail => {
    let c = cache.get(ep);
    if (!c) { c = completenessOf(bound, ep, input.completenessMaxSymbols); cache.set(ep, c); }
    return c;
  };

  const rows: JourneyImpact[] = [];
  const steps = bound.nodes.filter((n) => n.kind === "step").map((n) => n.id).sort(cmp);
  const stepSummary: Record<StepLevel, number> = { confirmed: 0, strongly_supported: 0, potential: 0, unknown: 0, "no-evidence": 0 };
  const parts: CompletenessDetail[] = [];
  for (const sid of steps) {
    const ep = entryOf.get(sid)!;
    const [journey, step] = sid.slice("step:".length).split("/") as [string, string];
    const cd = completeness(ep);
    parts.push(cd);
    const imp: StepImpact | undefined = best.get(sid);
    const base = { journey, step, criticality: critOf.get(journey) ?? "unspecified", entrypoint: ep, completeness: toCompleteness(cd) };
    if (!imp) {
      stepSummary["no-evidence"]++;
      rows.push({ ...base, changedSymbol: null, level: "no-evidence", distance: null, bestPath: null, truncated: false, bestWithinLimit: null, weakEvidence: [] });
      continue;
    }
    stepSummary[imp.level]++;
    rows.push({
      ...base, changedSymbol: imp.changed, level: imp.level, distance: imp.distance,
      bestPath: imp.flow ? { level: imp.level, distance: imp.distance, flow: imp.flow } : null,
      truncated: imp.truncated,
      ...(imp.flowOmittedReason ? { flowOmittedReason: imp.flowOmittedReason } : {}),
      bestWithinLimit: imp.bestWithinLimit, weakEvidence: imp.weakEvidence,
    });
  }
  rows.sort((a, b) => cmp(a.journey, b.journey) || cmp(a.step, b.step));
  const union = unionCompleteness(bound, parts);
  const critMap = new Map(journeys.map((j) => [j.id, { value: j.criticality ?? "unspecified", at: j.criticalityAt ? { file: j.criticalityAt.file, line: j.criticalityAt.line } : null }]));
  const tests = rankTests({ graph: bound, flow, changed: searched, impacts: allImpacts, criticality: critMap });

  const unmapped = [...(input.unmapped ?? [])];
  for (const f of changes.notInProgram) if (!unmapped.some((u) => u.file === f)) unmapped.push({ file: f, reason: "not-in-program" });
  unmapped.sort((a, b) => cmp(a.file, b.file));
  const limitations = [...LIMITATIONS];
  if (hasBuildConfigChange(unmapped)) limitations.push("build-config-changed");
  limitations.sort(cmp);

  // Names for the renderers: only nodes and edges that appear on a printed path.
  const nodes: Record<string, string> = {};
  const nameOf = new Map(bound.nodes.map((n) => [n.id, n.name]));
  const edgeOf = new Map(bound.edges.map((e) => [e.id, e]));
  const edges: ImpactReport["display"]["edges"] = {};
  const touch = (id: string): void => { nodes[id] = nameOf.get(id) ?? id; };
  for (const r of rows) {
    touch(r.entrypoint);
    if (r.changedSymbol) touch(r.changedSymbol);
    for (const p of [r.bestPath, r.bestWithinLimit]) {
      for (const f of p?.flow ?? []) {
        const e = edgeOf.get(f.edge)!;
        touch(e.from); touch(e.to);
        const ev = e.evidence[0];
        edges[f.edge] = { type: e.type, from: e.from, to: e.to, at: ev ? `${ev.file}:${ev.range.start.line}` : "", reason: e.reason };
      }
    }
  }

  for (const tt of tests) {
    touch(tt.id); touch(tt.changedSymbol);
    for (const f of tt.testPath.flow) {
      const e = edgeOf.get(f.edge)!;
      touch(e.from); touch(e.to);
      const ev = e.evidence[0];
      edges[f.edge] = { type: e.type, from: e.from, to: e.to, at: ev ? `${ev.file}:${ev.range.start.line}` : "", reason: e.reason };
    }
  }

  return {
    schemaVersion: "0.1",
    graph: "graph.json",
    meta: bound.meta,
    snapshot: input.snapshot ?? null,
    analysis: { maxDepth, completenessMaxSymbols: input.completenessMaxSymbols },
    summary: {
      changedSymbols: entries.filter((e) => !e.cosmetic).length,
      cosmeticChanges: entries.filter((e) => e.cosmetic).length,
      stepSummary, testsRecommended: tests.length, unresolvedSites: union.unresolvedSites, unresolvedSitesTruncated: union.truncated,
    },
    changes: entries.map((e) => ({ symbol: e.id, file: e.file, module: e.module, cosmetic: e.cosmetic, evidence: [] as never[] })),
    unmappedChanges: unmapped,
    journeyImpacts: rows,
    tests,
    limitations,
    display: { nodes, edges },
  };
}

export interface AnalyzeOptions { cwd: string; baseRef: string; head?: string; /** Repo-relative output directory inside the repository, excluded from the snapshot. */ exclude?: string[] }

export interface FullAnalysis { report: ImpactReport; graph: Graph }

/**
 * The pipeline for a repository: snapshot, project, graph, diff, change mapping, YAML journeys bound to the graph,
 * flow search. Journey errors stop the analysis (exit 2): an impact report over a half-valid journey set would hide steps.
 */
export function analyzeRepository(opts: AnalyzeOptions): ImpactReport {
  return analyzeFull(opts).report;
}

const LOCKFILES = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock"];

export function analyzeFull(opts: AnalyzeOptions): FullAnalysis {
  const root = repoRoot(opts.cwd);
  const config = loadConfig(root);
  const resolved = resolveSnapshot({ cwd: root, baseRef: opts.baseRef, ...(opts.head !== undefined ? { head: opts.head } : {}), ...(opts.exclude ? { exclude: opts.exclude } : {}) });
  const project = loadProject({ root, tsconfig: config.tsconfig, testPatterns: config.testPatterns });
  const index = buildIndex(project);
  const graph = addTests(project, index, extractGraph(project, index));
  const diffs = [...diffAgainst(root, resolved.snapshot.mergeBaseSha), ...untrackedDiffs(root, opts.exclude)];
  const changes = mapChanges(index, project, diffs, (p) => showFile(root, resolved.snapshot.mergeBaseSha, p));
  const loaded = loadJourneys(root, index);
  if (loaded.errors.length > 0) {
    throw new AnalysisError("JOURNEY", `${loaded.errors.length} journey error${loaded.errors.length === 1 ? "" : "s"}:\n` + loaded.errors.map(formatJourneyError).join("\n"),
      "run `impactgraph journey validate` and fix them");
  }
  // inputDigest (MVP_SPEC 3.7): program sources, the tsconfig, the config file and every journey file.
  const digestFiles: DigestFile[] = project.files.map((f) => ({ path: f.path, content: f.sourceFile.text }));
  for (const p of [config.tsconfig, ".impactgraph/config.yml", ...loaded.files]) {
    if (existsSync(join(root, p))) digestFiles.push({ path: p, content: readFileSync(join(root, p)) });
  }
  const lock = LOCKFILES.find((l) => existsSync(join(root, l)));
  const snapshot = {
    ...resolved.snapshot,
    inputDigest: computeInputDigest(digestFiles),
    dependencyFingerprint: lock ? "sha256:" + sha256Hex(readFileSync(join(root, lock), "utf8").replace(/\r\n/g, "\n")) : null,
  };
  const report = computeImpact({
    graph, journeys: loaded.specs, changes, unmapped: unmappedChanges(diffs, resolved.status), snapshot,
    maxDepth: config.maxDepth, completenessMaxSymbols: config.completenessMaxSymbols,
  });
  return { report, graph: bindJourneys(graph, loaded.specs) };
}

// ---------------------------------------------------------------------------------------------------------
// Wording (shared by the text and HTML renderings). MVP_SPEC 4.3, 4.3.1, 4.5.
// ---------------------------------------------------------------------------------------------------------

export const LEVEL_MEANING: Record<StepLevel, string> = {
  confirmed: "A resolved call chain connects the change to this step. This is not proof that behavior changes.",
  strongly_supported: "A resolved reference or type relationship connects them; the effect depends on usage.",
  potential: "A weaker relationship (module-level, import-only, mocked) connects them. Possibly related; this is not evidence of a changed user-visible behavior.",
  unknown: "A path exists only through dynamic dispatch or ambiguous targets. Needs human review.",
  "no-evidence": "No static path found. This is not a claim of no impact. Read the completeness before concluding anything.",
};

export const LEVEL_LABEL: Record<StepLevel, string> = {
  confirmed: "CONFIRMED", strongly_supported: "STRONGLY SUPPORTED", potential: "POTENTIAL (possibly related)", unknown: "UNKNOWN", "no-evidence": "NO EVIDENCE",
};

export function weakSentence(reason: string, changedFile: string | null): string {
  switch (reason) {
    case "module-level-change":
      return `A top-level statement or import in ${changedFile ?? "a module"} changed. Anything that imports or lives in that module may be related; no specific behavior is identified.`;
    case "import-only":
      return "This test imports a module but no call to a changed symbol was found. Importing is not exercising.";
    case "mocked-module":
      return "This test replaces a module with a mock, so the real code may not run.";
    default:
      return reason;
  }
}

export function completenessSentence(c: ReportCompleteness): string {
  const n = `${c.truncated ? "at least " : ""}${c.unresolvedSites} unresolved site${c.unresolvedSites === 1 ? "" : "s"} in ${c.truncated ? "at least " : ""}${c.reachableSymbols} reachable symbol${c.reachableSymbols === 1 ? "" : "s"}`;
  const reasons = Object.entries(c.byReason).map(([k, v]) => `${k}: ${v}`).join(", ");
  return `${n}${reasons ? ` (${reasons})` : ""}. ${COMPLETENESS_NOTE}`;
}

export function truncationSentence(r: JourneyImpact, maxDepth: number): string {
  return `A ${r.level} impact path of ${r.distance} steps exists beyond the display limit (maxDepth ${maxDepth}), so it is not drawn here. It still counts as ${r.level}. Run \`impactgraph explain step:${r.journey}/${r.step}\` to see the full chain.`;
}

/** Changed symbol's own file, for the module-level sentence. */
const fileOfModule = (id: string | null): string | null => (id !== null && id.startsWith("file:") ? id.slice(5) : null);

/** One line per journey link of a test, saying plainly when a link is shown but not used for ranking. */
export function linkLine(l: RankedTest["journeyLinks"][number]): string {
  const crit = l.criticalityEvidence ? `${l.criticality}, declared at ${l.criticalityEvidence.file}:${l.criticalityEvidence.line}` : l.criticality;
  const note = l.usedForRanking ? "" : " (unknown link: shown, not used for ranking)";
  return `${l.journey}/${l.step} (criticality ${crit}); impact ${l.impactLevel}${l.exercisesStep ? "; the test exercises this step" : ""}${note}`;
}

export function testLines(r: ImpactReport, t: RankedTest): string[] {
  const nm = (id: string): string => r.display.nodes[id] ?? id;
  const out = [`${t.rank}. ${nm(t.id)}: ${LEVEL_LABEL[t.sortKey.level]}, distance ${t.sortKey.distance}, from ${nm(t.changedSymbol)}; journey criticality ${t.sortKey.criticality}; exercises a step: ${t.sortKey.exercisesStep ? "yes" : "no"}`];
  for (const w of t.weakEvidence) out.push(`   Weak evidence (${w}): ${weakSentence(w, null)}`);
  for (const l of flowLines(r, t.testPath)) out.push(`   ${l}`);
  for (const l of t.journeyLinks) out.push(`   journey link: ${linkLine(l)}`);
  return out;
}

export function flowLines(r: ImpactReport, p: { flow: BestPath["flow"] }): string[] {
  const nm = (id: string): string => r.display.nodes[id] ?? id;
  return p.flow.map((f) => {
    const e = r.display.edges[f.edge];
    const what = e ? `${e.type} ${nm(e.from)} to ${nm(e.to)}${e.at ? ` (${e.at})` : ""}` : f.edge;
    const disp = f.dispatch ? `, ${f.dispatch.implementations} known implementation${f.dispatch.implementations === 1 ? "" : "s"}` : "";
    return `${what} [${f.direction}, ${f.hop}, ${f.reason}${disp}]`;
  });
}

// ---------------------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------------------

export function renderText(r: ImpactReport): string {
  const nm = (id: string): string => r.display.nodes[id] ?? id;
  const out: string[] = [];
  out.push("ImpactGraph impact report");
  if (r.snapshot) {
    out.push(`Base ${r.snapshot.baseRef} (${r.snapshot.baseSha.slice(0, 7)}), merge base ${r.snapshot.mergeBaseSha.slice(0, 7)}`);
    if (r.snapshot.dirty) out.push("Analyzed uncommitted changes (working tree), not a commit.");
  }
  const s = r.summary;
  out.push(`Changed: ${s.changedSymbols} symbol${s.changedSymbols === 1 ? "" : "s"} or module${s.changedSymbols === 1 ? "" : "s"}; ${s.cosmeticChanges} cosmetic (comments or blank lines only, not searched).`);
  out.push(`Steps: ${LEVEL_ORDER.map((l) => `${s.stepSummary[l]} ${l}`).join(", ")}.`);
  out.push(`Unresolved sites reachable from any step: ${s.unresolvedSitesTruncated ? "at least " : ""}${s.unresolvedSites}.`);
  out.push("");
  let journey = "";
  for (const row of r.journeyImpacts) {
    if (row.journey !== journey) {
      journey = row.journey;
      out.push(`Journey ${journey} (criticality: ${row.criticality})`);
    }
    out.push(`  ${row.step}: ${LEVEL_LABEL[row.level]}${row.distance !== null ? `, distance ${row.distance}` : ""}${row.changedSymbol ? `, from ${nm(row.changedSymbol)}` : ""}`);
    out.push(`    ${LEVEL_MEANING[row.level]}`);
    for (const w of row.weakEvidence) out.push(`    Weak evidence (${w}): ${weakSentence(w, fileOfModule(row.changedSymbol))}`);
    if (row.truncated) out.push(`    ${truncationSentence(row, r.analysis.maxDepth)}`);
    if (row.truncated && row.bestWithinLimit) {
      out.push(`    Strongest path within the limit: ${row.bestWithinLimit.level}, distance ${row.bestWithinLimit.distance}.`);
      for (const l of flowLines(r, row.bestWithinLimit)) out.push(`      ${l}`);
    }
    if (row.bestPath) for (const l of flowLines(r, row.bestPath)) out.push(`      ${l}`);
    out.push(`    Completeness: ${completenessSentence(row.completeness)}`);
  }
  out.push("", `Tests to run first: ${r.tests.length} found${r.tests.length === 0 ? " (no test file reaches a changed symbol, or the project has no tests)" : ""}. Ranking uses tests-path level, journey criticality, whether the test exercises a step, and distance. Coverage is not provided and history is not used.`);
  for (const t of r.tests) for (const l of testLines(r, t)) out.push(`  ${l}`);
  if (r.unmappedChanges.length > 0) {
    out.push("", "Changed files not mapped to TypeScript symbols:");
    for (const u of r.unmappedChanges) out.push(`  ${u.file} (${u.reason})`);
  }
  out.push("", `Limitations: ${r.limitations.join(", ")}.`);
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------------------------------------------------
// HTML: one file, no scripts, no external URLs; every string from the repository is escaped.
// ---------------------------------------------------------------------------------------------------------

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]!);

export function renderHtml(r: ImpactReport): string {
  const e = escapeHtml;
  const nm = (id: string): string => r.display.nodes[id] ?? id;
  const rows = r.journeyImpacts.map((row) => {
    const parts: string[] = [`<p>${e(LEVEL_MEANING[row.level])}</p>`];
    for (const w of row.weakEvidence) parts.push(`<p><strong>Weak evidence (${e(w)}).</strong> ${e(weakSentence(w, fileOfModule(row.changedSymbol)))}</p>`);
    if (row.truncated) parts.push(`<p><strong>Longer path.</strong> ${e(truncationSentence(row, r.analysis.maxDepth))}</p>`);
    const list = (p: BestPath, title: string): void => {
      parts.push(`<p>${e(title)}</p><ol>${flowLines(r, p).map((l) => `<li>${e(l)}</li>`).join("")}</ol>`);
    };
    if (row.truncated && row.bestWithinLimit) list(row.bestWithinLimit, `Strongest path within the limit: ${row.bestWithinLimit.level}, distance ${row.bestWithinLimit.distance}.`);
    if (row.bestPath) list(row.bestPath, "Path:");
    parts.push(`<p><strong>Completeness.</strong> ${e(completenessSentence(row.completeness))}</p>`);
    return `<tr><td>${e(row.journey)}</td><td>${e(row.step)}</td><td>${e(row.criticality)}</td><td>${e(LEVEL_LABEL[row.level])}</td>`
      + `<td>${row.distance ?? ""}</td><td>${row.changedSymbol ? e(nm(row.changedSymbol)) : ""}</td>`
      + `<td><details><summary>Evidence</summary>${parts.join("")}</details></td></tr>`;
  });
  const banner = r.snapshot?.dirty ? `<p role="status"><strong>Analyzed uncommitted changes</strong> (working tree), not a commit.</p>` : "";
  const testsHtml = `<h2>Tests to run first</h2><p>${r.tests.length} found. Coverage is not provided and history is not used.</p>`
    + (r.tests.length ? `<ol>${r.tests.map((t) => `<li>${testLines(r, t).map((l) => e(l)).join("<br>")}</li>`).join("")}</ol>` : "");
  const unmapped = r.unmappedChanges.length
    ? `<h2>Changed files not mapped to TypeScript symbols</h2><ul>${r.unmappedChanges.map((u) => `<li>${e(u.file)} (${e(u.reason)})</li>`).join("")}</ul>` : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>ImpactGraph impact report</title></head>
<body><header><h1>ImpactGraph impact report</h1>${banner}</header>
<main>
<p>${r.summary.changedSymbols} changed, ${r.summary.cosmeticChanges} cosmetic. Steps: ${LEVEL_ORDER.map((l) => `${r.summary.stepSummary[l]} ${e(l)}`).join(", ")}.</p>
<h2>Journey impacts</h2>
<table><thead><tr><th>Journey</th><th>Step</th><th>Criticality</th><th>Level</th><th>Distance</th><th>Changed</th><th>Detail</th></tr></thead>
<tbody>${rows.join("\n")}</tbody></table>
${testsHtml}
${unmapped}
<h2>Limitations</h2><p>${e(r.limitations.join(", "))}</p>
</main></body></html>
`;
}

/** Strongest-first rank of a level, for sorting callers. */
export const levelRank = (l: StepLevel): number => (l === "no-evidence" ? -1 : STRENGTH[l]);
