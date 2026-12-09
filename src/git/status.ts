import { git } from "./run.js";

export type StatusKind = "ordinary" | "renamed" | "unmerged" | "untracked" | "submodule";

export interface StatusEntry {
  kind: StatusKind;
  /** Two-letter XY code; X is the index state, Y is the working tree state ("." means unchanged). */
  xy: string;
  path: string;
  origPath?: string;
}

/** Parse `git status --porcelain=v2 -z --untracked-files=all`. Ignored files are never listed. */
/** Generated output is never part of the analyzed snapshot: `.impactgraph/out` and any `extraExcludes` (repo-relative). */
export const DEFAULT_EXCLUDES = [".impactgraph/out"];
export const excludeSpecs = (extra: string[] = []): string[] => [".", ...[...DEFAULT_EXCLUDES, ...extra].map((p) => `:(exclude)${p}`)];

export function readStatus(cwd: string, extraExcludes: string[] = []): StatusEntry[] {
  const raw = git(cwd, ["status", "--porcelain=v2", "-z", "--untracked-files=all", "--", ...excludeSpecs(extraExcludes)]);
  const parts = raw.split("\0");
  const out: StatusEntry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const rec = parts[i];
    if (!rec) continue;
    const t = rec[0];
    if (t === "?") {
      out.push({ kind: "untracked", xy: "??", path: rec.slice(2) });
    } else if (t === "1") {
      const f = rec.split(" ");
      const path = f.slice(8).join(" ");
      out.push({ kind: (f[2] ?? "").startsWith("S") ? "submodule" : "ordinary", xy: f[1] ?? "..", path });
    } else if (t === "2") {
      const f = rec.split(" ");
      const path = f.slice(9).join(" ");
      const orig = parts[++i] ?? "";
      out.push({ kind: "renamed", xy: f[1] ?? "..", path, origPath: orig });
    } else if (t === "u") {
      const f = rec.split(" ");
      out.push({ kind: "unmerged", xy: f[1] ?? "UU", path: f.slice(10).join(" ") });
    }
    // "!" (ignored) and header lines are not requested and are skipped.
  }
  return out;
}

export interface DirtySummary {
  /** Tracked entries with changed or added content (not deletions or renames). */
  modified: number;
  /** Entries with any change recorded in the index (X is not "."). */
  staged: number;
  deleted: number;
  renamed: number;
  untracked: number;
}

export function summarize(entries: StatusEntry[]): DirtySummary {
  let modified = 0, staged = 0, deleted = 0, renamed = 0, untracked = 0;
  for (const e of entries) {
    if (e.kind === "untracked") { untracked++; continue; }
    if (e.xy[0] !== ".") staged++;
    if (e.kind === "renamed") { renamed++; continue; }
    if (e.xy.includes("D")) { deleted++; continue; }
    modified++;
  }
  return { modified, staged, deleted, renamed, untracked };
}
