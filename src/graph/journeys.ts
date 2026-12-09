import { AnalysisError } from "../errors.js";
import { edgeId, sha256, TOOL_VERSION, cmp, type Graph, type GraphNode, type GraphEdge, type Provenance } from "./model.js";

/** Where a value was declared in a journey file. Required so every journey edge carries evidence. */
export interface DeclaredAt { file: string; line: number; col: number; text: string }

export interface StepSpec { name: string; entrypoint: string; entrypointAt: DeclaredAt; nameAt: DeclaredAt }
export interface JourneySpec { id: string; criticality?: string; /** Where `criticality` is declared (used as evidence by M6 ranking). */ criticalityAt?: DeclaredAt; steps: StepSpec[] }

const provenance: Provenance = { provider: "journey-binding", providerVersion: TOOL_VERSION, method: "declared" };

const ev = (a: DeclaredAt): GraphEdge["evidence"][number] => ({
  kind: "journey-declaration", file: a.file,
  range: { start: { line: a.line, col: a.col }, end: { line: a.line, col: a.col + a.text.length } },
  excerpt: a.text, excerptSha256: sha256(a.text),
});

export const stepNodeId = (journey: string, step: string): string => `step:${journey}/${step}`;

/**
 * Bind declared journeys to a graph: `journey:` and `step:` nodes, an `entrypoint` edge from each step to its
 * entrypoint symbol, and a `step_of` edge from each step to its journey. The M4 YAML loader calls this same function,
 * so propagation tests that use it reach real step nodes through real edges. Returns a new graph; the input is unchanged.
 */
export function bindJourneys(graph: Graph, journeys: JourneySpec[]): Graph {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const edges = new Map(graph.edges.map((e) => [e.id, e]));
  for (const j of journeys) {
    const jid = `journey:${j.id}`;
    const jn: GraphNode = { id: jid, kind: "journey", name: j.id, provenance, ...(j.criticality !== undefined ? { criticality: j.criticality } : {}) };
    nodes.set(jid, jn);
    for (const s of j.steps) {
      const target = nodes.get(s.entrypoint);
      if (!target || target.kind === "module" || target.kind === "step" || target.kind === "journey" || target.kind === "test") {
        throw new AnalysisError("JOURNEY", `entrypoint "${s.entrypoint}" of step ${j.id}/${s.name} is not a symbol of the analyzed project`,
          "entrypoints must name a declared function, method or class");
      }
      const sid = stepNodeId(j.id, s.name);
      nodes.set(sid, { id: sid, kind: "step", name: `${j.id}/${s.name}`, provenance });
      const ep = edgeId("entrypoint", sid, s.entrypoint, s.entrypointAt.file, s.entrypointAt.line, s.entrypointAt.col);
      edges.set(ep, { id: ep, type: "entrypoint", from: sid, to: s.entrypoint, confidence: "confirmed", reason: "declared-and-resolved", evidence: [ev(s.entrypointAt)], provenance });
      const so = edgeId("step_of", sid, jid, s.nameAt.file, s.nameAt.line, s.nameAt.col);
      edges.set(so, { id: so, type: "step_of", from: sid, to: jid, confidence: "confirmed", reason: "structural", evidence: [ev(s.nameAt)], provenance });
    }
  }
  return {
    ...graph,
    nodes: [...nodes.values()].sort((a, b) => cmp(a.id, b.id)),
    edges: [...edges.values()].sort((a, b) => cmp(a.id, b.id)),
  };
}
