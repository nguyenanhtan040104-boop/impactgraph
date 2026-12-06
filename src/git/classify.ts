import type { FileDiff } from "./diff.js";
import type { StatusEntry } from "./status.js";

export type UnmappedReason =
  | "not-typescript-source" | "declaration-file" | "build-config" | "lockfile"
  | "submodule" | "binary" | "impactgraph-input" | "non-source-file" | "not-in-program";

export interface UnmappedChange { file: string; reason: UnmappedReason }

const TS_EXT = /\.(?:ts|tsx|mts|cts)$/;
const DTS = /\.d\.(?:ts|mts|cts)$/;
const JS_EXT = /\.(?:js|jsx|mjs|cjs)$/;
const LOCKFILES = new Set(["package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"]);

export function baseName(p: string): string { return p.slice(p.lastIndexOf("/") + 1); }

/** TypeScript source that the analyzer maps to symbols. */
export function isMappedSource(path: string): boolean {
  return TS_EXT.test(path) && !DTS.test(path);
}

export function classifyFile(path: string): UnmappedReason | null {
  if (isMappedSource(path)) return null;
  if (path.startsWith(".impactgraph/") && !path.startsWith(".impactgraph/out/")) return "impactgraph-input";
  if (DTS.test(path)) return "declaration-file";
  const b = baseName(path);
  if (LOCKFILES.has(b)) return "lockfile";
  if (/^tsconfig.*\.json$/.test(b) || b === "package.json") return "build-config";
  if (JS_EXT.test(path)) return "not-typescript-source";
  return "non-source-file";
}

/** Every changed file that is not mapped to TypeScript symbols, with a reason. Nothing is dropped silently. */
export function unmappedChanges(diffs: FileDiff[], status: StatusEntry[]): UnmappedChange[] {
  const seen = new Map<string, UnmappedChange>();
  for (const d of diffs) {
    const file = d.newPath ?? d.oldPath;
    if (file === undefined) continue;
    const reason: UnmappedReason | null = d.binary && isMappedSource(file) ? "binary" : classifyFile(file);
    if (reason) seen.set(file, { file, reason });
  }
  for (const e of status) {
    if (e.kind === "submodule") seen.set(e.path, { file: e.path, reason: "submodule" });
  }
  return [...seen.values()].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

/** The limitation raised when build inputs changed (MVP_SPEC section 8). */
export function hasBuildConfigChange(list: UnmappedChange[]): boolean {
  return list.some((u) => u.reason === "build-config" || u.reason === "lockfile");
}
