import {
  cmp, sortEvidence, TOOL_VERSION,
  type CallSiteStats, type EdgeType, type Evidence, type Graph, type GraphEdge, type GraphNode, type Level,
  type Provenance, type UnresolvedReason, type UnresolvedSite,
} from "./model.js";

export const prov = (method: string): Provenance => ({ provider: "ts-checker", providerVersion: TOOL_VERSION, method });

export interface EdgeInput {
  id: string;
  type: EdgeType;
  from: string;
  to: string;
  confidence: Level;
  reason: string;
  evidence: Evidence;
  method: string;
}

/**
 * Collects nodes, edges and unresolved sites into maps keyed by id. Two extractions of the same
 * relationship have the same id and are merged (evidence unioned, strongest confidence kept only if
 * the reason is identical; a differing reason for the same id is a bug and throws).
 */
export class GraphBuilder {
  private nodes = new Map<string, GraphNode>();
  private edges = new Map<string, GraphEdge>();
  private sites = new Map<string, UnresolvedSite>();
  readonly callSites: CallSiteStats = { resolved: 0, declaredMember: 0, ambiguous: 0, external: 0, internal: 0, unresolved: {} };

  addNode(n: GraphNode): void {
    if (!this.nodes.has(n.id)) this.nodes.set(n.id, n);
  }

  addEdge(e: EdgeInput): void {
    const prev = this.edges.get(e.id);
    if (prev) {
      if (prev.confidence !== e.confidence || prev.reason !== e.reason) {
        throw new Error(`edge ${e.id} extracted twice with different level or reason`);
      }
      prev.evidence.push(e.evidence);
      return;
    }
    this.edges.set(e.id, {
      id: e.id, type: e.type, from: e.from, to: e.to, confidence: e.confidence, reason: e.reason,
      evidence: [e.evidence], provenance: prov(e.method),
    });
  }

  addSite(id: string, enclosing: string, reason: UnresolvedReason, evidence: Evidence): void {
    const prev = this.sites.get(id);
    if (prev) { prev.evidence.push(evidence); return; }
    this.sites.set(id, { id, enclosing, reason, evidence: [evidence], provenance: prov("TypeChecker.getTypeAtLocation") });
  }

  countUnresolved(reason: string): void {
    this.callSites.unresolved[reason] = (this.callSites.unresolved[reason] ?? 0) + 1;
  }

  hasNode(id: string): boolean { return this.nodes.has(id); }

  finish(typescriptVersion: string): Graph {
    const edges = [...this.edges.values()]
      .map((e) => ({ ...e, evidence: sortEvidence(e.evidence) }))
      .sort((a, b) => cmp(a.id, b.id));
    const unresolved = [...this.sites.values()]
      .map((s) => ({ ...s, evidence: sortEvidence(s.evidence) }))
      .sort((a, b) => cmp(a.id, b.id));
    const nodes = [...this.nodes.values()].sort((a, b) => cmp(a.id, b.id));
    const unresolvedCounts: Record<string, number> = {};
    for (const k of Object.keys(this.callSites.unresolved).sort(cmp)) unresolvedCounts[k] = this.callSites.unresolved[k]!;
    return {
      schemaVersion: "0.1",
      meta: { tool: "impactgraph", toolVersion: TOOL_VERSION, typescriptVersion },
      nodes, edges, unresolved,
      stats: { callSites: { ...this.callSites, unresolved: unresolvedCounts } },
    };
  }
}
