// Read-only SIMULATION of proposal P-B on the baseline graph. Nothing here changes the analyzer or any stored file except
// the new output. Usage: node bench/scripts/simulate-alias-impact.mjs <target> [--out bench/results]
// It loads the baseline graph.json, adds in memory ONE hypothetical `calls` edge (caller -> alias symbol, strongly_supported)
// per (caller, alias) pair that the audit says qualifies, and then asks the real flow engine the question that matters for
// a product that explains impact: "if the final target function changes, does the change reach the caller that calls it
// through the alias, and at what level, with what path?" Compared with the same question on the unmodified baseline graph.
// Output: <out>/<target>/simulation-alias-impact.json (new file). Hypothetical edges are labelled and never persisted.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bindJourneys, buildFlow, edgeId, sha256, stepImpacts } from "../../dist/src/index.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const name = process.argv[2];
const outDir = join(repoRoot, process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "bench/results", name);
const graph = JSON.parse(readFileSync(join(outDir, "graph.json"), "utf8"));
const audit = JSON.parse(readFileSync(join(outDir, "audit-alias-declarations.json"), "utf8"));
const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
const fileOf = (id) => (id.startsWith("sym:") ? id.slice(4, id.indexOf("#")) : "unknown");

const prov = { provider: "HYPOTHETICAL-overlay", providerVersion: "simulation", method: "not-produced-by-the-analyzer" };
const overlayEdges = [];
const pairs = []; // { alias, target, caller }
for (const row of audit.rows) {
  if (!row.qualifies || !row.aliasId || row.finalIds.length !== 1) continue;
  for (const caller of row.callers) {
    const n = nodeById.get(caller);
    if (!n || n.kind === "module") continue;
    const text = "(hypothetical call through alias)";
    overlayEdges.push({
      id: edgeId("calls", caller, row.aliasId, fileOf(caller), 1, 1), type: "calls", from: caller, to: row.aliasId,
      confidence: "strongly_supported", reason: "resolved-const-alias",
      evidence: [{ kind: "call-site", file: fileOf(caller), range: { start: { line: 1, col: 1 }, end: { line: 1, col: 2 } }, excerpt: text, excerptSha256: sha256(text), note: "HYPOTHETICAL overlay edge for simulation only" }],
      provenance: prov,
    });
    pairs.push({ alias: row.alias, aliasId: row.aliasId, target: row.finalIds[0], caller });
  }
}
const withOverlay = { ...graph, edges: [...graph.edges, ...overlayEdges.filter((e) => !graph.edges.some((x) => x.id === e.id))] };

// one journey, one step per distinct caller; the entrypoint is the caller symbol
const callers = [...new Set(pairs.map((p) => p.caller))].sort();
const stepName = (c) => c.replace(/[^A-Za-z0-9_.#/-]/g, "_");
const mk = (text, i) => ({ file: ".impactgraph/journeys/sim.yml", line: i + 1, col: 3, text });
const spec = { id: "sim", steps: callers.map((c, i) => ({ name: stepName(c), entrypoint: c, nameAt: mk(stepName(c), 2 * i), entrypointAt: mk(c, 2 * i + 1) })) };
const targets = [...new Set(pairs.map((p) => p.target))].sort();

function run(g) {
  const bound = bindJourneys(g, [spec]);
  const flow = buildFlow(bound);
  const out = new Map();
  for (const imp of stepImpacts(bound, flow, targets, 12)) out.set(`${imp.changed}|${imp.step}`, imp);
  return out;
}
const base = run(graph), over = run(withOverlay);
const stepId = (c) => `step:sim/${stepName(c)}`;
const levels = (m) => { const o = {}; for (const p of pairs) { const i = m.get(`${p.target}|${stepId(p.caller)}`); const k = i ? i.level : "no-evidence"; o[k] = (o[k] ?? 0) + 1; } return o; };
let newlyReached = 0, upgraded = 0, unchanged = 0, viaAlias = 0, other = 0;
const ORDER = { "no-evidence": 0, unknown: 1, potential: 2, strongly_supported: 3, confirmed: 4 };
const detail = [];
for (const p of pairs) {
  const b = base.get(`${p.target}|${stepId(p.caller)}`), o = over.get(`${p.target}|${stepId(p.caller)}`);
  const bl = b ? b.level : "no-evidence", ol = o ? o.level : "no-evidence";
  const path = o?.flow ?? null;
  const goesThroughAlias = !!path && path.some((s) => s.edge.includes(p.aliasId));
  if (bl === "no-evidence" && ol !== "no-evidence") newlyReached++;
  else if (ORDER[ol] > ORDER[bl]) upgraded++;
  else if (ol === bl) unchanged++;
  else other++;
  if (goesThroughAlias) viaAlias++;
  detail.push({ ...p, baseline: bl, baselineWeak: b?.weakEvidence ?? [], overlay: ol, overlayDistance: o?.distance ?? null, overlayWeak: o?.weakEvidence ?? [], pathThroughAlias: goesThroughAlias });
}
const example = detail.find((d) => d.pathThroughAlias && d.baseline === "no-evidence") ?? detail.find((d) => d.pathThroughAlias);
const exampleFlow = example ? over.get(`${example.target}|${stepId(example.caller)}`).flow.map((s) => `${s.direction} ${s.hop} ${s.edge}`) : null;
const distinctPairs = new Set(pairs.map((p) => `${p.target}|${p.caller}`)).size;
const result = {
  target: name, note: "SIMULATION: hypothetical overlay edges added in memory to the baseline graph; analyzer unchanged; nothing persisted but this summary",
  qualifyingAliasDeclarations: new Set(pairs.map((p) => p.alias)).size, callerAliasPairs: pairs.length, distinctTargetCallerPairs: distinctPairs, distinctCallers: callers.length, distinctTargets: targets.length,
  overlayEdges: overlayEdges.length,
  levelOfTargetChangeReachingCaller: { baselineGraph: levels(base), withAliasCallEdges: levels(over) },
  pairs: { newlyReachedFromNoEvidence: newlyReached, levelRaised: upgraded, unchanged, otherChange: other, overlayPathGoesThroughAliasSymbol: viaAlias },
  example: example ? { ...example, flow: exampleFlow } : null,
  caution: "Levels depend on the existing flow rules (MVP_SPEC 3.2.1, 4.2); module-level or import-only weak paths in the baseline can already reach some callers at potential. A reached caller does not prove the call is affected, only that the graph has an explainable path.",
  detailSample: detail.slice(0, 15),
};
writeFileSync(join(outDir, "simulation-alias-impact.json"), JSON.stringify({ ...result, detail }, null, 2) + "\n");
console.log(JSON.stringify(result, null, 1));
