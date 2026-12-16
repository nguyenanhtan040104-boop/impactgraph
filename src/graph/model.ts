import { createHash } from "node:crypto";
import type { Range, SymbolKind } from "../ts/symbols.js";

export type Level = "confirmed" | "strongly_supported" | "potential" | "unknown";
/** Strength: higher is stronger. Used only to compare levels. */
export const STRENGTH: Record<Level, number> = { confirmed: 3, strongly_supported: 2, potential: 1, unknown: 0 };
export const LEVELS_STRONGEST_FIRST: Level[] = ["confirmed", "strongly_supported", "potential", "unknown"];
export const weaker = (a: Level, b: Level): Level => (STRENGTH[a] <= STRENGTH[b] ? a : b);
/** Engine-enforced trust ceiling: framework-origin edges can NEVER reach `confirmed`. */
export const clampFrameworkConfidence = (level: Level): Level => (level === "confirmed" ? "strongly_supported" : level);

export type EdgeOrigin = "core" | "framework";

export type EdgeType =
  | "declares" | "calls" | "references" | "references_type" | "extends" | "implements_member"
  | "imports" | "tests" | "entrypoint" | "step_of";

export type EvidenceKind =
  | "call-site" | "reference" | "type-reference" | "declaration" | "import" | "journey-declaration"
  | "test-body" | "mock" | "diff-hunk";

export interface Evidence {
  kind: EvidenceKind;
  file: string;
  range: Range;
  excerpt: string;
  excerptSha256: string;
  note?: string;
}

export interface Provenance { provider: string; providerVersion: string; method: string }

export type NodeKind = SymbolKind | "step" | "journey" | "test";

export interface GraphNode {
  id: string;
  kind: NodeKind;
  name: string;
  file?: string;
  range?: Range;
  role?: "source" | "test";
  /** Test nodes only: project files this test file replaces with a mock (`jest.mock`, `vi.mock`, `mock.module`). Sorted. */
  mocks?: string[];
  parent?: string;
  shapeMember?: boolean;
  /** Journey criticality, only on journey nodes, only when declared. */
  criticality?: string;
  provenance: Provenance;
}

export interface GraphEdge {
  id: string;
  type: EdgeType;
  from: string;
  to: string;
  confidence: Level;
  reason: string;
  /** Omitted for core edges (preserving v0.1 byte-identical output); `"framework"` for opt-in adapter edges. */
  origin?: EdgeOrigin;
  evidence: Evidence[];
  provenance: Provenance;
}

export type UnresolvedReason =
  | "computed-member-call" | "any-typed-call" | "dynamic-callee" | "dynamic-import" | "eval-like" | "unresolved-symbol";

export interface UnresolvedSite {
  id: string;
  enclosing: string;
  reason: UnresolvedReason;
  evidence: Evidence[];
  provenance: Provenance;
}

export interface CallSiteStats {
  resolved: number;
  declaredMember: number;
  ambiguous: number;
  external: number;
  internal: number;
  unresolved: Record<string, number>;
}

export interface Graph {
  schemaVersion: "0.1";
  meta: { tool: "impactgraph"; toolVersion: string; typescriptVersion: string };
  nodes: GraphNode[];
  edges: GraphEdge[];
  unresolved: UnresolvedSite[];
  stats: { callSites: CallSiteStats };
}

export const TOOL_VERSION = "0.3.0";

export const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function evidenceKey(e: Evidence): string {
  return `${e.file}\0${String(e.range.start.line).padStart(9, "0")}:${String(e.range.start.col).padStart(9, "0")}\0${e.kind}\0${e.range.end.line}:${e.range.end.col}`;
}

export function sortEvidence(list: Evidence[]): Evidence[] {
  const seen = new Set<string>();
  const out: Evidence[] = [];
  for (const e of [...list].sort((a, b) => cmp(evidenceKey(a), evidenceKey(b)))) {
    const k = evidenceKey(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}

/** JSON with object keys sorted at every depth, so output never depends on construction order. */
export function canonicalJson(value: unknown): string {
  const norm = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const r: Record<string, unknown> = {};
      for (const k of Object.keys(o).sort(cmp)) if (o[k] !== undefined) r[k] = norm(o[k]);
      return r;
    }
    return v;
  };
  return JSON.stringify(norm(value), null, 2) + "\n";
}

export const edgeId = (type: EdgeType, from: string, to: string, file: string, line: number, col: number): string =>
  `e:${type}:${from}>${to}@${file}:${line}:${col}`;
