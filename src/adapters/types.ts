import ts from "typescript";
import {
  sha256, type EdgeType, type Evidence, type EvidenceKind, type Graph, type Level, type UnresolvedReason,
} from "../graph/model.js";
import type { LoadedProject } from "../ts/program.js";
import type { ProjectIndex, Range } from "../ts/symbols.js";
import { normalizeText } from "../util/text.js";

export type AdapterName = "nestjs-di" | "typeorm-subscribers" | "graphql-fields";

export const KNOWN_ADAPTERS: readonly AdapterName[] = ["nestjs-di", "typeorm-subscribers", "graphql-fields"];

export interface AdapterEdgeInput {
  id: string;
  type: EdgeType;
  from: string;
  to: string;
  confidence: Level;
  reason: string;
  evidence: Evidence;
  method: string;
}

export interface AdapterUnresolvedInput {
  id: string;
  enclosing: string;
  reason: UnresolvedReason;
  evidence: Evidence;
  method: string;
}

export interface AdapterContext {
  project: LoadedProject;
  index: ProjectIndex;
  graph: Graph;
}

export interface AdapterOutput {
  edges: AdapterEdgeInput[];
  unresolved: AdapterUnresolvedInput[];
}

/**
 * Statically compiled, opt-in framework adapter (PROPOSAL_V02_FRAMEWORK_ADAPTERS.md).
 * Adapters never load dynamic plugins, never mutate core edges, and every emitted edge
 * is stamped `origin: "framework"` and clamped below `confirmed` by the engine.
 */
export interface FrameworkAdapter {
  readonly id: AdapterName;
  readonly reasonCode: string;
  extract(ctx: AdapterContext): AdapterOutput;
}

export function rangeOf(sf: ts.SourceFile, start: number, end: number): Range {
  const s = sf.getLineAndCharacterOfPosition(start);
  const e = sf.getLineAndCharacterOfPosition(end);
  return { start: { line: s.line + 1, col: s.character + 1 }, end: { line: e.line + 1, col: e.character + 1 } };
}

export function makeAdapterEvidence(
  sf: ts.SourceFile,
  filePath: string,
  kind: EvidenceKind,
  start: number,
  end: number,
  note?: string,
): Evidence {
  const excerpt = normalizeText(sf.text.slice(start, end));
  return {
    kind,
    file: filePath,
    range: rangeOf(sf, start, end),
    excerpt,
    excerptSha256: sha256(excerpt),
    ...(note ? { note } : {}),
  };
}
