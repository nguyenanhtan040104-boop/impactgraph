import {
  clampFrameworkConfidence, cmp, sortEvidence, TOOL_VERSION,
  type Graph, type GraphEdge, type UnresolvedSite,
} from "../graph/model.js";
import type { LoadedProject } from "../ts/program.js";
import type { ProjectIndex } from "../ts/symbols.js";
import { nestjsDiAdapter } from "./nestjs-di.js";
import { typeormSubscribersAdapter } from "./typeorm-subscribers.js";
import { graphqlFieldsAdapter } from "./graphql-fields.js";
import type { AdapterName, FrameworkAdapter } from "./types.js";

export { KNOWN_ADAPTERS, type AdapterName, type FrameworkAdapter } from "./types.js";

const REGISTRY: Record<AdapterName, FrameworkAdapter> = {
  "nestjs-di": nestjsDiAdapter,
  "typeorm-subscribers": typeormSubscribersAdapter,
  "graphql-fields": graphqlFieldsAdapter,
};

/**
 * Run enabled built-in framework adapters on an extracted graph.
 * - When `adapterNames` is empty, returns `graph` unchanged (zero overhead, byte-identical to v0.1).
 * - Never overwrites existing core edges.
 * - Enforces the trust ceiling centrally: every adapter edge is stamped `origin: "framework"`
 *   and clamped via `clampFrameworkConfidence` (never `confirmed`).
 */
export function applyFrameworkAdapters(
  project: LoadedProject,
  index: ProjectIndex,
  graph: Graph,
  adapterNames: readonly AdapterName[],
  /** Test-only seam to inject a custom adapter (e.g., to test engine trust-ceiling clamping). */
  extraAdapters: readonly FrameworkAdapter[] = [],
): Graph {
  const uniqueNames = [...new Set(adapterNames)].sort(cmp) as AdapterName[];
  const adapters: FrameworkAdapter[] = [
    ...uniqueNames.map((n) => {
      const a = REGISTRY[n];
      if (!a) throw new Error(`unknown framework adapter "${String(n)}"`);
      return a;
    }),
    ...extraAdapters,
  ];
  if (adapters.length === 0) return graph;

  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const edgeMap = new Map<string, GraphEdge>(graph.edges.map((e) => [e.id, { ...e, evidence: [...e.evidence] }]));
  const siteMap = new Map<string, UnresolvedSite>(graph.unresolved.map((u) => [u.id, { ...u, evidence: [...u.evidence] }]));

  for (const adapter of adapters) {
    const out = adapter.extract({ project, index, graph });
    const provider = `adapter:${adapter.id}`;

    for (const e of out.edges) {
      if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) continue;
      const existing = edgeMap.get(e.id);
      if (existing) {
        // Never overwrite or mutate a core edge; merge evidence only if another framework edge shares the exact id.
        if (existing.origin === "framework" && existing.reason === e.reason) {
          existing.evidence.push(e.evidence);
        }
        continue;
      }
      edgeMap.set(e.id, {
        id: e.id,
        type: e.type,
        from: e.from,
        to: e.to,
        confidence: clampFrameworkConfidence(e.confidence),
        reason: e.reason,
        origin: "framework",
        evidence: [e.evidence],
        provenance: { provider, providerVersion: TOOL_VERSION, method: e.method },
      });
    }

    for (const u of out.unresolved) {
      if (!nodeIds.has(u.enclosing)) continue;
      // Namespace adapter unresolved site ids so they never collide with core unresolved sites.
      const namespacedId = u.id.startsWith(`u:adapter:${adapter.id}:`) ? u.id : `u:adapter:${adapter.id}:${u.id}`;
      const existing = siteMap.get(namespacedId);
      if (existing) {
        existing.evidence.push(u.evidence);
        continue;
      }
      siteMap.set(namespacedId, {
        id: namespacedId,
        enclosing: u.enclosing,
        reason: u.reason,
        evidence: [u.evidence],
        provenance: { provider, providerVersion: TOOL_VERSION, method: u.method },
      });
    }
  }

  return {
    ...graph,
    edges: [...edgeMap.values()].map((e) => ({ ...e, evidence: sortEvidence(e.evidence) })).sort((a, b) => cmp(a.id, b.id)),
    unresolved: [...siteMap.values()].map((u) => ({ ...u, evidence: sortEvidence(u.evidence) })).sort((a, b) => cmp(a.id, b.id)),
  };
}
