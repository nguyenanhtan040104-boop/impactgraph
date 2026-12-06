import { STRENGTH, weaker, type FlowGraph, type Level } from "../../src/index.js";

/** Exhaustive reference: best (level, distance) per node over all simple paths of the flow graph. */
export function bruteForce(flow: FlowGraph, start: string): Map<string, { level: Level; distance: number }> {
  const best = new Map<string, { level: Level; distance: number }>();
  const visit = (node: string, level: Level, dist: number, seen: Set<string>): void => {
    const cur = best.get(node);
    if (!cur || STRENGTH[level] > STRENGTH[cur.level] || (level === cur.level && dist < cur.distance)) best.set(node, { level, distance: dist });
    for (const fe of flow.adj.get(node) ?? []) {
      if (seen.has(fe.to)) continue;
      seen.add(fe.to);
      visit(fe.to, weaker(level, fe.hop), dist + 1, seen);
      seen.delete(fe.to);
    }
  };
  visit(start, "confirmed", 0, new Set([start]));
  return best;
}
