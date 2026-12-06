import { AnalysisError } from "../errors.js";
import { cmp, type Graph } from "../graph/model.js";

export const DEFAULT_COMPLETENESS_LIMIT = 10000;

export interface Completeness {
  /** Number of distinct unresolved-site ids whose enclosing symbol is reachable (a set size, not a traversal count). */
  unresolvedSites: number;
  byReason: Record<string, number>;
  reachableSymbols: number;
  /** True when the symbol limit stopped the traversal: both numbers are then lower bounds. */
  truncated: boolean;
  limit: number;
}

export interface CompletenessDetail extends Completeness {
  /** The distinct site ids, sorted. Used to take unions across steps and journeys; never summed. */
  siteIds: string[];
  /** The reachable symbol ids, sorted, so that unions have a true size. */
  symbolIds: string[];
}

/** Constant text that every rendering of a completeness value must show (MVP_SPEC 4.3.1). */
export const COMPLETENESS_NOTE =
  "Zero unresolved sites does not mean fully analyzed: structural and object-literal implementations, decorators, framework routing and top-level module code are not counted.";

/**
 * Forward reachability from a step's entrypoint symbol over `calls`, `references`, `extends`, and over
 * `implements_member` against its stored direction (a declared member to its known implementations).
 * Not limited by depth. `limit` is a safety bound on the number of symbols.
 */
export function completenessOf(graph: Graph, entrypoint: string, limit = DEFAULT_COMPLETENESS_LIMIT): CompletenessDetail {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new AnalysisError("USAGE", `completeness limit must be a positive safe integer, got ${String(limit)}`,
      "set analysis.completenessMaxSymbols to an integer between 1 and 9007199254740991");
  }
  const fwd = new Map<string, string[]>();
  const add = (a: string, b: string): void => { const l = fwd.get(a); if (l) l.push(b); else fwd.set(a, [b]); };
  for (const e of graph.edges) {
    if (e.type === "calls" || e.type === "references" || e.type === "extends") add(e.from, e.to);
    else if (e.type === "implements_member") add(e.to, e.from);
  }
  for (const l of fwd.values()) l.sort(cmp);
  const seen = new Set<string>([entrypoint]);
  const queue = [entrypoint];
  let truncated = false;
  outer: for (let i = 0; i < queue.length; i++) {
    for (const n of fwd.get(queue[i]!) ?? []) {
      if (seen.has(n)) continue;
      if (seen.size >= limit) { truncated = true; break outer; }
      seen.add(n);
      queue.push(n);
    }
  }
  const ids: string[] = [];
  const byReason: Record<string, number> = {};
  for (const u of graph.unresolved) {
    if (!seen.has(u.enclosing)) continue;
    ids.push(u.id);
    byReason[u.reason] = (byReason[u.reason] ?? 0) + 1;
  }
  const sorted: Record<string, number> = {};
  for (const k of Object.keys(byReason).sort(cmp)) sorted[k] = byReason[k]!;
  return { unresolvedSites: ids.length, byReason: sorted, reachableSymbols: seen.size, truncated, limit, siteIds: ids.sort(cmp), symbolIds: [...seen].sort(cmp) };
}

/** Union of several completeness values (a journey, or the whole report). Never a sum. */
export function unionCompleteness(graph: Graph, parts: CompletenessDetail[]): CompletenessDetail {
  const ids = new Set<string>();
  const syms = new Set<string>();
  let truncated = false;
  let limit = DEFAULT_COMPLETENESS_LIMIT;
  for (const p of parts) {
    for (const id of p.siteIds) ids.add(id);
    for (const s of p.symbolIds) syms.add(s);
    truncated ||= p.truncated;
    limit = p.limit;
  }
  const reason = new Map(graph.unresolved.map((u) => [u.id, u.reason]));
  const byReason: Record<string, number> = {};
  for (const id of ids) { const r = reason.get(id)!; byReason[r] = (byReason[r] ?? 0) + 1; }
  const sorted: Record<string, number> = {};
  for (const k of Object.keys(byReason).sort(cmp)) sorted[k] = byReason[k]!;
  return { unresolvedSites: ids.size, byReason: sorted, reachableSymbols: syms.size, truncated, limit, siteIds: [...ids].sort(cmp), symbolIds: [...syms].sort(cmp) };
}
