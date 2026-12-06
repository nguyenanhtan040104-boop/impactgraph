import type { FileDiff, Hunk } from "../git/diff.js";
import { isMappedSource } from "../git/classify.js";
import { normalizeText } from "../util/text.js";
import type { LoadedProject } from "./program.js";
import type { FileIndex, ProjectIndex, SymbolRecord } from "./symbols.js";
import { allTrivia, codeLines } from "./trivia.js";

export interface ChangedSymbol { id: string; file: string; cosmetic: boolean }
export interface ChangedModule { file: string; cosmetic: boolean }

export interface ChangeSet {
  /** Symbols whose declaration span contains a changed line. Sorted by id. */
  symbols: ChangedSymbol[];
  /** Files with changes outside any symbol (imports, top-level statements, comments between symbols). */
  modules: ChangedModule[];
  /** Renamed TypeScript files. `changed` is false for a pure rename. */
  renamedFiles: { from: string; to: string; changed: boolean }[];
  /** Deleted TypeScript files. Deleted symbols are not traced (limitation). */
  deletedFiles: string[];
  /** Changed TypeScript files that the tsconfig did not load. Reported as unmapped, never dropped. */
  notInProgram: string[];
}

const byStr = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function span(s: SymbolRecord): number {
  return (s.range.end.line - s.range.start.line) * 100000 + (s.range.end.col - s.range.start.col);
}

function containsLine(s: SymbolRecord, line: number): boolean {
  return line >= s.range.start.line && line <= s.range.end.line;
}

/** Smallest symbol containing every given line, or null (the module). */
function innermost(fi: FileIndex, lines: number[]): SymbolRecord | null {
  let best: SymbolRecord | null = null;
  for (const s of fi.symbols) {
    if (!lines.every((l) => containsLine(s, l))) continue;
    if (best === null || span(s) < span(best)) best = s;
  }
  return best;
}

/** Targets (symbol ids or the module id) touched by one hunk. */
function hunkTargets(fi: FileIndex, h: Hunk): string[] {
  const targets = new Set<string>();
  if (h.newLen > 0) {
    for (let l = h.newStart; l < h.newStart + h.newLen; l++) {
      targets.add((innermost(fi, [l]) ?? fi.module).id);
    }
  } else {
    // Pure deletion: git reports the line before the deletion point as newStart.
    const before = h.newStart;
    const after = h.newStart + 1;
    if (before < 1 || after > fi.lineCount) targets.add(fi.module.id);
    else targets.add((innermost(fi, [before, after]) ?? fi.module).id);
  }
  return [...targets];
}

/**
 * Map diff hunks to changed symbols (ARCHITECTURE 5.1).
 * `readBase(path)` returns the file text at the merge base, or null when unavailable.
 */
export function mapChanges(
  index: ProjectIndex, project: LoadedProject, diffs: FileDiff[], readBase: (path: string) => string | null,
): ChangeSet {
  const sourceByPath = new Map(project.files.map((f) => [f.path, f.sourceFile]));
  const symbolCosmetic = new Map<string, { file: string; cosmetic: boolean }>();
  const moduleCosmetic = new Map<string, boolean>();
  const renamedFiles: ChangeSet["renamedFiles"] = [];
  const deletedFiles: string[] = [];
  const notInProgram: string[] = [];

  const mark = (fi: FileIndex, id: string, cosmetic: boolean): void => {
    if (id === fi.module.id) {
      moduleCosmetic.set(fi.path, (moduleCosmetic.get(fi.path) ?? true) && cosmetic);
      return;
    }
    const prev = symbolCosmetic.get(id);
    symbolCosmetic.set(id, { file: fi.path, cosmetic: (prev?.cosmetic ?? true) && cosmetic });
  };

  for (const d of diffs) {
    if (d.status === "deleted") {
      if (d.oldPath !== undefined && isMappedSource(d.oldPath)) deletedFiles.push(d.oldPath);
      continue;
    }
    const path = d.newPath;
    if (path === undefined || !isMappedSource(path) || d.binary) continue;
    if (d.status === "renamed" && d.oldPath !== undefined) {
      renamedFiles.push({ from: d.oldPath, to: path, changed: d.hunks.length > 0 });
    }
    const fi = index.byFile.get(path);
    const sf = sourceByPath.get(path);
    if (!fi || !sf) { notInProgram.push(path); continue; }
    if (d.hunks.length === 0) continue;

    const headCode = codeLines(normalizeText(sf.text), path);
    let baseCode: Set<number> | null | undefined;
    const baseCodeLines = (): Set<number> | null => {
      if (baseCode === undefined) {
        const t = readBase(d.oldPath ?? path);
        baseCode = t === null ? null : codeLines(normalizeText(t), d.oldPath ?? path);
      }
      return baseCode;
    };

    for (const h of d.hunks) {
      let cosmetic = allTrivia(headCode, h.newStart, h.newLen);
      if (cosmetic && h.oldLen > 0) {
        const bc = baseCodeLines();
        cosmetic = bc !== null && allTrivia(bc, h.oldStart, h.oldLen);
      }
      for (const id of hunkTargets(fi, h)) {
        mark(fi, id, cosmetic);
        // Interface and enum members have no behavior of their own: the parent declaration changes too.
        const sym = index.byId.get(id);
        if (sym?.shapeMember && sym.parent !== undefined) mark(fi, sym.parent, cosmetic);
      }
    }
  }

  const symbols = [...symbolCosmetic.entries()]
    .map(([id, v]) => ({ id, file: v.file, cosmetic: v.cosmetic }))
    .sort((a, b) => byStr(a.id, b.id));
  const modules = [...moduleCosmetic.entries()]
    .map(([file, cosmetic]) => ({ file, cosmetic }))
    .sort((a, b) => byStr(a.file, b.file));
  return {
    symbols, modules,
    renamedFiles: renamedFiles.sort((a, b) => byStr(a.to, b.to)),
    deletedFiles: deletedFiles.sort(byStr),
    notInProgram: notInProgram.sort(byStr),
  };
}
