import {
  clampFrameworkConfidence, cmp, LEVELS_STRONGEST_FIRST, STRENGTH,
  type Graph, type GraphEdge, type Level,
} from "../graph/model.js";

/** One directed edge of the flow graph (MVP_SPEC 3.2.1). */
export interface FlowEdge {
  /** `<stored edge id>#against` or `<stored edge id>#along`. All tie-breaks use this id. */
  id: string;
  edge: string;
  direction: "against" | "along";
  from: string;
  to: string;
  hop: Level;
  reason: string;
  /** Present on `implements_member` hops: how many implementations the declared member has (MVP_SPEC 4.1.1). */
  dispatch?: { declared: string; implementations: number };
}

export interface FlowGraph {
  adj: Map<string, FlowEdge[]>;
  edgeCount: number;
}

function shuffle<T>(arr: T[], seed: number): T[] {
  let a = seed >>> 0;
  const rnd = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

/** Apply table 3.2.1 to one stored edge. Returns null for edges that are not traversed. */
export function flowOf(e: GraphEdge, implementations: (declared: string) => number): FlowEdge | null {
  // Engine-enforced trust ceiling: framework-origin edges can never traverse at `confirmed`.
  const hop = e.origin === "framework" ? clampFrameworkConfidence(e.confidence) : e.confidence;
  switch (e.type) {
    case "calls": case "references": case "references_type": case "extends": case "entrypoint": case "tests":
      return { id: `${e.id}#against`, edge: e.id, direction: "against", from: e.to, to: e.from, hop, reason: e.reason };
    case "imports":
      return { id: `${e.id}#against`, edge: e.id, direction: "against", from: e.to, to: e.from, hop: "potential", reason: "module-level-change" };
    case "implements_member":
      return {
        id: `${e.id}#along`, edge: e.id, direction: "along", from: e.from, to: e.to, hop: "unknown", reason: "dynamic-dispatch",
        dispatch: { declared: e.to, implementations: implementations(e.to) },
      };
    case "declares":
      return { id: `${e.id}#along`, edge: e.id, direction: "along", from: e.from, to: e.to, hop: "potential", reason: "module-level-change" };
    case "step_of":
      return null;
  }
}

/** Build the flow graph. `shuffleSeed` is a test-only seam: adjacency is sorted afterwards, so it must not matter. */
export function buildFlow(graph: Graph, opts: { shuffleSeed?: number } = {}): FlowGraph {
  const impl = new Map<string, number>();
  for (const e of graph.edges) if (e.type === "implements_member") impl.set(e.to, (impl.get(e.to) ?? 0) + 1);
  const implementations = (d: string): number => impl.get(d) ?? 0;
  let edges = graph.edges;
  if (opts.shuffleSeed !== undefined) edges = shuffle(edges, opts.shuffleSeed);
  const adj = new Map<string, FlowEdge[]>();
  let count = 0;
  for (const e of edges) {
    const f = flowOf(e, implementations);
    if (!f) continue;
    count++;
    let list = adj.get(f.from);
    if (!list) { list = []; adj.set(f.from, list); }
    list.push(f);
  }
  for (const list of adj.values()) list.sort((a, b) => cmp(a.id, b.id));
  return { adj, edgeCount: count };
}

/** Result of searching from one changed node. */
export interface SearchResult {
  start: string;
  /** Best level per reachable node (widest path); the start node is `confirmed`. */
  level: Map<string, Level>;
  /** Shortest distance per level threshold, by node: dist[t].get(node). Index follows LEVELS_STRONGEST_FIRST. */
  dist: Map<string, number>[];
  /** Predecessor flow edge per threshold. */
  pred: Map<string, FlowEdge>[];
}

/**
 * Two-phase search (MVP_SPEC 4.2). For each threshold t, a breadth-first search from the start uses only flow edges
 * with hop level at least t. A node's best level is the strongest t at which it is reached; its distance and path
 * come from the search at that t. Searches are nested (a node reached at t is reached at every weaker t), so the
 * four searches serve both phases. Tie-break: adjacency sorted by flow-edge id, FIFO queue, first discovery wins.
 */
export function search(flow: FlowGraph, start: string): SearchResult {
  const dist: Map<string, number>[] = [];
  const pred: Map<string, FlowEdge>[] = [];
  for (const t of LEVELS_STRONGEST_FIRST) {
    const d = new Map<string, number>([[start, 0]]);
    const p = new Map<string, FlowEdge>();
    const queue: string[] = [start];
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i]!;
      const dn = d.get(n)!;
      for (const fe of flow.adj.get(n) ?? []) {
        if (STRENGTH[fe.hop] < STRENGTH[t]) continue;
        if (d.has(fe.to)) continue;
        d.set(fe.to, dn + 1);
        p.set(fe.to, fe);
        queue.push(fe.to);
      }
    }
    dist.push(d);
    pred.push(p);
  }
  const level = new Map<string, Level>();
  for (let i = 0; i < LEVELS_STRONGEST_FIRST.length; i++) {
    for (const n of dist[i]!.keys()) if (!level.has(n)) level.set(n, LEVELS_STRONGEST_FIRST[i]!);
  }
  return { start, level, dist, pred };
}

/** The path from the start to `node` found at threshold index `ti`, as flow edges in order. */
export function pathAt(res: SearchResult, node: string, ti: number): FlowEdge[] {
  const out: FlowEdge[] = [];
  let cur = node;
  while (cur !== res.start) {
    const fe = res.pred[ti]!.get(cur);
    if (!fe) throw new Error(`no predecessor for ${cur} at threshold ${ti}`);
    out.push(fe);
    cur = fe.from;
  }
  return out.reverse();
}

export interface FlowStepView {
  edge: string;
  flowEdge: string;
  direction: "against" | "along";
  hop: Level;
  reason: string;
  dispatch?: { declared: string; implementations: number };
}

const view = (f: FlowEdge): FlowStepView => ({
  edge: f.edge, flowEdge: f.id, direction: f.direction, hop: f.hop, reason: f.reason, ...(f.dispatch ? { dispatch: f.dispatch } : {}),
});

export interface BestPath { level: Level; distance: number; flow: FlowStepView[] }

export interface NodeImpact {
  node: string;
  /** Global best level and distance. Independent of maxDepth. */
  level: Level;
  distance: number;
  truncated: boolean;
  /** Null when truncated. */
  flow: FlowStepView[] | null;
  flowOmittedReason?: "distance-exceeds-maxDepth";
  /** Strongest path within the limit, only when truncated and one exists. */
  bestWithinLimit: BestPath | null;
  /** Every weak or dynamic reason present on the best path. */
  weakEvidence: string[];
}

const WEAK = new Set(["module-level-change", "import-only", "mocked-module"]);

/**
 * Report view of the best path to `node` (policy B, MVP_SPEC 4.2.1). `distanceOffset` lets callers that count the
 * final `entrypoint` hop as not-a-step (journey steps) subtract it; the limit applies to the reported distance.
 */
export function impactOn(res: SearchResult, node: string, maxDepth: number, distanceOffset = 0): NodeImpact | null {
  const level = res.level.get(node);
  if (!level) return null;
  const ti = LEVELS_STRONGEST_FIRST.indexOf(level);
  const distance = res.dist[ti]!.get(node)! - distanceOffset;
  const flowEdges = pathAt(res, node, ti);
  const weak = [...new Set(flowEdges.map((f) => f.reason).filter((r) => WEAK.has(r)))].sort(cmp);
  if (distance <= maxDepth) {
    return { node, level, distance, truncated: false, flow: flowEdges.map(view), bestWithinLimit: null, weakEvidence: weak };
  }
  let within: BestPath | null = null;
  for (let t = ti + 1; t < LEVELS_STRONGEST_FIRST.length; t++) {
    const d = res.dist[t]!.get(node);
    if (d !== undefined && d - distanceOffset <= maxDepth) {
      within = { level: LEVELS_STRONGEST_FIRST[t]!, distance: d - distanceOffset, flow: pathAt(res, node, t).map(view) };
      break;
    }
  }
  return {
    node, level, distance, truncated: true, flow: null, flowOmittedReason: "distance-exceeds-maxDepth",
    bestWithinLimit: within, weakEvidence: weak,
  };
}

/** Implementations known to the graph for a declared member, or for an interface or class (through its members). Sorted. */
export function knownImplementations(graph: Graph, id: string): string[] {
  const parent = new Map(graph.nodes.map((n) => [n.id, n.parent]));
  const out = new Set<string>();
  for (const e of graph.edges) {
    if (e.type !== "implements_member") continue;
    if (e.to === id || parent.get(e.to) === id) out.add(e.from);
  }
  return [...out].sort(cmp);
}

export interface StepImpact extends NodeImpact {
  changed: string;
  step: string;
  journey: string | null;
}

/**
 * Impact of each changed node on each journey step. The reported distance does not count the final `entrypoint` hop
 * (MVP_SPEC 4.2), so a change inside the entrypoint symbol has distance 0.
 */
export function stepImpacts(graph: Graph, flow: FlowGraph, changed: string[], maxDepth: number): StepImpact[] {
  const journeyOf = new Map<string, string>();
  for (const e of graph.edges) if (e.type === "step_of") journeyOf.set(e.from, e.to);
  const steps = graph.nodes.filter((n) => n.kind === "step").map((n) => n.id).sort(cmp);
  const out: StepImpact[] = [];
  for (const c of [...changed].sort(cmp)) {
    const res = search(flow, c);
    for (const s of steps) {
      const imp = impactOn(res, s, maxDepth, 1);
      if (imp) out.push({ ...imp, changed: c, step: s, journey: journeyOf.get(s) ?? null });
    }
  }
  return out;
}

/** Strongest result per step across changed nodes (MVP_SPEC 4.3 `stepSummary`): strongest level, then shortest distance, then changed id. */
export function bestPerStep(impacts: StepImpact[]): Map<string, StepImpact> {
  const best = new Map<string, StepImpact>();
  for (const i of impacts) {
    const cur = best.get(i.step);
    if (!cur || STRENGTH[i.level] > STRENGTH[cur.level]
      || (i.level === cur.level && (i.distance < cur.distance || (i.distance === cur.distance && cmp(i.changed, cur.changed) < 0)))) best.set(i.step, i);
  }
  return best;
}
