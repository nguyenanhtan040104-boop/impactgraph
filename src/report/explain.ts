import { AnalysisError } from "../errors.js";
import { bindJourneys } from "../graph/journeys.js";
import { clampFrameworkConfidence, cmp, type Evidence, type Graph, type GraphEdge } from "../graph/model.js";
import { bestPerStep, buildFlow, stepImpacts } from "../impact/flow.js";
import { closestMatches } from "../util/closest.js";
import type { ImpactReport } from "./impact.js";

const at = (e: Evidence): string => `${e.file}:${e.range.start.line}`;

function evidenceLines(list: Evidence[], indent: string): string[] {
  return list.flatMap((e) => [`${indent}${at(e)} (${e.kind})`, ...e.excerpt.split("\n").map((l) => `${indent}  | ${l}`)]);
}

function edgeLines(e: GraphEdge, name: (id: string) => string): string[] {
  const conf = e.origin === "framework" ? clampFrameworkConfidence(e.confidence) : e.confidence;
  const originTag = e.origin === "framework" ? ", origin framework" : "";
  return [
    `${e.type}: ${name(e.from)} to ${name(e.to)}`,
    `  confidence ${conf}, reason ${e.reason}${originTag}`,
    ...evidenceLines(e.evidence, "  "),
  ];
}

/**
 * `impactgraph explain <id>`: node, edge or step. Everything is re-derived from `graph.json`, ignoring `maxDepth`,
 * so the full chain of a truncated result is available here (MVP_SPEC 4.2.1). Test ids belong to milestone M6.
 */
export function explain(id: string, report: ImpactReport, graph: Graph): string {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const edges = new Map(graph.edges.map((e) => [e.id, e]));
  const name = (x: string): string => nodes.get(x)?.name ?? x;

  if (id.startsWith("test:") && nodes.has(id)) {
    const t = report.tests.find((x) => x.id === id);
    const lines = [`test ${name(id)}`];
    if (!t) {
      lines.push("not recommended: no flow from any changed symbol reaches this test.");
      return lines.join("\n") + "\n";
    }
    lines.push(`rank ${t.rank}: ${t.sortKey.level}, distance ${t.sortKey.distance}, from ${name(t.changedSymbol)}`);
    lines.push(`sort key: level ${t.sortKey.level}, criticality ${t.sortKey.criticality}, exercisesStep ${t.sortKey.exercisesStep}, distance ${t.sortKey.distance}`);
    for (const w of t.weakEvidence) lines.push(`weak evidence: ${w}`);
    t.testPath.flow.forEach((f, i) => {
      const e = edges.get(f.edge);
      lines.push(`${i + 1}. ${f.direction} ${f.hop} (${f.reason})`);
      if (e) for (const l of edgeLines(e, name)) lines.push(`   ${l}`);
    });
    for (const l of t.journeyLinks) {
      const c = l.criticalityEvidence ? `${l.criticality} at ${l.criticalityEvidence.file}:${l.criticalityEvidence.line}` : l.criticality;
      lines.push(`journey link ${l.journey}/${l.step}: criticality ${c}; impact ${l.impactLevel}; ${l.usedForRanking ? "used for ranking" : "shown, not used for ranking (unknown)"}; exercisesStep ${l.exercisesStep}`);
    }
    return lines.join("\n") + "\n";
  }

  const edge = edges.get(id);
  if (edge) return edgeLines(edge, name).join("\n") + "\n";

  if (id.startsWith("step:") && nodes.has(id)) {
    const bound = bindJourneys(graph, []);
    const changed = report.changes.filter((c) => !c.cosmetic && nodes.has(c.symbol)).map((c) => c.symbol);
    const best = bestPerStep(stepImpacts(bound, buildFlow(bound), changed, Number.MAX_SAFE_INTEGER)).get(id);
    const lines = [`step ${nodes.get(id)!.name}`];
    if (!best) {
      lines.push("no-evidence: no static path from any changed symbol reaches this step.");
      lines.push("This is not a claim of no impact; see the completeness in the report.");
      return lines.join("\n") + "\n";
    }
    lines.push(`${best.level}, distance ${best.distance}, from ${name(best.changed)}`);
    best.flow!.forEach((f, i) => {
      const e = edges.get(f.edge);
      lines.push(`${i + 1}. ${f.direction} ${f.hop} (${f.reason})`);
      if (e) for (const l of edgeLines(e, name)) lines.push(`   ${l}`);
    });
    return lines.join("\n") + "\n";
  }

  const node = nodes.get(id);
  if (node) {
    const lines = [`${node.kind} ${node.name}`];
    if (node.file && node.range) lines.push(`  declared at ${node.file}:${node.range.start.line}`);
    const out = graph.edges.filter((e) => e.from === id).map((e) => e.id).sort(cmp);
    const inn = graph.edges.filter((e) => e.to === id).map((e) => e.id).sort(cmp);
    lines.push(`  ${out.length} outgoing edge${out.length === 1 ? "" : "s"}, ${inn.length} incoming`);
    for (const e of out) lines.push(`  out ${e}`);
    for (const e of inn) lines.push(`  in  ${e}`);
    return lines.join("\n") + "\n";
  }

  const near = closestMatches(id, [...nodes.keys(), ...edges.keys()], 3);
  throw new AnalysisError("USAGE", `unknown id "${id}"` + (near.length ? `. Did you mean ${near.map((n) => `"${n}"`).join(" or ")}?` : ""),
    "ids are the node, edge and step ids found in report.json and graph.json");
}
