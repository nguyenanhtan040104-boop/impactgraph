import { cmp, STRENGTH, type Graph, type Level } from "../graph/model.js";
import { impactOn, search, type FlowGraph, type FlowStepView, type SearchResult, type StepImpact } from "./flow.js";

export type Criticality = "high" | "medium" | "low" | "unspecified" | "none";
const CRIT_RANK: Record<Criticality, number> = { high: 0, medium: 1, low: 2, unspecified: 3, none: 4 };

export interface CriticalityEvidence { file: string; line: number }

export interface JourneyLink {
  journey: string;
  step: string;
  criticality: Exclude<Criticality, "none">;
  /** Journey-file line that declares the criticality; null when it is `unspecified`. */
  criticalityEvidence: CriticalityEvidence | null;
  changedSymbol: string;
  impactLevel: Level;
  /** Edge ids of the impact chain, or null when the chain is truncated by maxDepth (use `explain`). */
  impactEdges: string[] | null;
  /** The tests path (changed symbol to test) edge ids. */
  testEdges: string[];
  /** False when the impact link is `unknown`: shown, never used for ranking (MVP_SPEC 5.1). */
  usedForRanking: boolean;
  exercisesStep: boolean;
}

export interface RankedTest {
  id: string;
  rank: number;
  changedSymbol: string;
  sortKey: { level: Level; criticality: Criticality; exercisesStep: boolean; distance: number };
  testPath: { level: Level; distance: number; flow: FlowStepView[] };
  weakEvidence: string[];
  journeyLinks: JourneyLink[];
}

export interface RankInput {
  graph: Graph;
  flow: FlowGraph;
  changed: string[];
  /** Every (changed symbol, step) impact, not only the best per step. */
  impacts: StepImpact[];
  criticality: Map<string, { value: string; at: CriticalityEvidence | null }>;
}

/**
 * Cap a flow graph for one test file (MVP_SPEC 4.1, last row): every hop that enters or leaves a symbol or module of a
 * file the test mocks is at most `potential`, with reason `mocked-module`. Hops already weaker keep their level.
 */
export function capMocked(flow: FlowGraph, mockedFiles: Set<string>, fileOf: (id: string) => string | undefined): FlowGraph {
  const adj = new Map<string, typeof flow.adj extends Map<string, infer V> ? V : never>();
  for (const [k, list] of flow.adj) {
    adj.set(k, list.map((fe) => {
      const touches = mockedFiles.has(fileOf(fe.from) ?? "") || mockedFiles.has(fileOf(fe.to) ?? "");
      return touches && STRENGTH[fe.hop] > STRENGTH.potential ? { ...fe, hop: "potential" as const, reason: "mocked-module" } : fe;
    }));
  }
  return { adj, edgeCount: flow.edgeCount };
}

const bestLevelOf = (a: Level, b: Level): boolean => STRENGTH[a] > STRENGTH[b];

/**
 * Ranking of tests (MVP_SPEC 5.2), lexicographic, earlier wins: strongest tests-path level, highest criticality among the
 * used journey links, exercisesStep, smallest distance, test id. No coverage and no history are used.
 * Tests whose only paths are `unknown` are listed (never hidden) and rank after every stronger test.
 */
export function rankTests(input: RankInput): RankedTest[] {
  const { graph, flow, changed } = input;
  const nodeFile = new Map(graph.nodes.map((n) => [n.id, n.file]));
  const fileOf = (id: string): string | undefined => nodeFile.get(id);
  const tests = graph.nodes.filter((n) => n.kind === "test").sort((a, b) => cmp(a.id, b.id));
  const entryOf = new Map<string, string>();
  for (const e of graph.edges) if (e.type === "entrypoint") entryOf.set(e.from, e.to);

  const plain = new Map<string, SearchResult>();
  const searchPlain = (start: string): SearchResult => {
    let r = plain.get(start);
    if (!r) { r = search(flow, start); plain.set(start, r); }
    return r;
  };

  const out: Omit<RankedTest, "rank">[] = [];
  for (const t of tests) {
    const mocked = new Set(t.mocks ?? []);
    const tf = mocked.size > 0 ? capMocked(flow, mocked, fileOf) : flow;
    const searchFor = (start: string): SearchResult => (mocked.size > 0 ? search(tf, start) : searchPlain(start));

    const cands: { c: string; res: SearchResult; level: Level; dt: number }[] = [];
    for (const c of changed) {
      const res = searchFor(c);
      const level = res.level.get(t.id);
      if (level === undefined) continue;
      cands.push({ c, res, level, dt: res.dist[["confirmed", "strongly_supported", "potential", "unknown"].indexOf(level)]!.get(t.id)! });
    }
    if (cands.length === 0) continue;
    cands.sort((a, b) => (bestLevelOf(a.level, b.level) ? -1 : bestLevelOf(b.level, a.level) ? 1 : a.dt - b.dt || cmp(a.c, b.c)));
    const best = cands[0]!;
    const view = impactOn(best.res, t.id, Number.MAX_SAFE_INTEGER, 0)!;

    const exercisesCache = new Map<string, boolean>();
    const exercises = (step: string): boolean => {
      let v = exercisesCache.get(step);
      if (v === undefined) {
        const ep = entryOf.get(step);
        const lv = ep ? searchFor(ep).level.get(t.id) : undefined;
        v = lv === "confirmed" || lv === "strongly_supported";
        exercisesCache.set(step, v);
      }
      return v;
    };

    const links: JourneyLink[] = [];
    for (const cand of cands) {
      if (cand.level === "unknown") continue;
      const testEdges = impactOn(cand.res, t.id, Number.MAX_SAFE_INTEGER, 0)!.flow!.map((f) => f.edge);
      for (const imp of input.impacts.filter((i) => i.changed === cand.c && i.journey !== null)) {
        const jid = imp.journey!.replace(/^journey:/, "");
        const crit = input.criticality.get(jid);
        links.push({
          journey: jid, step: imp.step.slice(`step:${jid}/`.length),
          criticality: (crit?.value ?? "unspecified") as JourneyLink["criticality"],
          criticalityEvidence: crit?.at ?? null,
          changedSymbol: cand.c, impactLevel: imp.level,
          impactEdges: imp.flow ? imp.flow.map((f) => f.edge) : null,
          testEdges, usedForRanking: imp.level !== "unknown", exercisesStep: exercises(imp.step),
        });
      }
    }
    links.sort((a, b) => cmp(a.journey, b.journey) || cmp(a.step, b.step) || cmp(a.changedSymbol, b.changedSymbol));
    const used = links.filter((l) => l.usedForRanking);
    const criticality: Criticality = used.length === 0 ? "none"
      : used.map((l) => l.criticality).sort((a, b) => CRIT_RANK[a] - CRIT_RANK[b])[0]!;
    out.push({
      id: t.id, changedSymbol: best.c,
      sortKey: { level: best.level, criticality, exercisesStep: used.some((l) => l.exercisesStep), distance: best.dt },
      testPath: { level: best.level, distance: best.dt, flow: view.flow! },
      weakEvidence: view.weakEvidence, journeyLinks: links,
    });
  }
  out.sort((a, b) =>
    STRENGTH[b.sortKey.level] - STRENGTH[a.sortKey.level]
    || CRIT_RANK[a.sortKey.criticality] - CRIT_RANK[b.sortKey.criticality]
    || Number(b.sortKey.exercisesStep) - Number(a.sortKey.exercisesStep)
    || a.sortKey.distance - b.sortKey.distance
    || cmp(a.id, b.id));
  return out.map((t, i) => ({ ...t, rank: i + 1 }));
}
