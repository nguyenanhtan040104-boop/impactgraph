import { AnalysisError } from "../errors.js";
import { normalizeText, sha256Hex } from "../util/text.js";
import { headSha, mergeBase, resolveCommit } from "./refs.js";
import { readStatus, summarize, type DirtySummary, type StatusEntry } from "./status.js";

export interface SnapshotWarning { code: "index-differs-from-disk"; path: string }

export interface Snapshot {
  kind: "commit" | "worktree-dirty";
  baseRef: string;
  baseSha: string;
  mergeBaseSha: string;
  headSha: string;
  dirty: boolean;
  dirtySummary?: DirtySummary;
  warnings: SnapshotWarning[];
  /** sha256 over the analyzed inputs (MVP_SPEC 3.7). Set by the pipeline, which knows the loaded files. */
  inputDigest?: string;
  dependencyFingerprint?: string | null;
}

export interface SnapshotRequest {
  cwd: string;
  baseRef: string;
  /** "WORKTREE" (default), "HEAD", or a ref that resolves to the checked-out commit. */
  head?: string;
  /** Extra repo-relative paths (a custom --out inside the repository) that are not part of the snapshot. */
  exclude?: string[];
}

export interface ResolvedSnapshot { snapshot: Snapshot; status: StatusEntry[] }

/**
 * Decide what is being analyzed (MVP_SPEC 3.7). The tool analyzes the files on disk, so --head can only
 * name the checked-out commit; a dirty tree is never reported as a commit.
 */
export function resolveSnapshot(req: SnapshotRequest): ResolvedSnapshot {
  const head = req.head ?? "WORKTREE";
  const headCommit = headSha(req.cwd);
  const baseSha = resolveCommit(req.cwd, req.baseRef);
  const status = readStatus(req.cwd, req.exclude);
  const dirty = status.length > 0;

  if (head !== "WORKTREE") {
    const asked = resolveCommit(req.cwd, head);
    if (asked !== headCommit) {
      throw new AnalysisError("HEAD_UNSUPPORTED",
        `--head ${head} is not the checked-out commit; the MVP analyzes the files on disk`,
        `check out ${head} first, or use --head WORKTREE`);
    }
    if (dirty) {
      const s = summarize(status);
      throw new AnalysisError("DIRTY_HEAD_COMMIT",
        `working tree has uncommitted changes (modified ${s.modified}, deleted ${s.deleted}, renamed ${s.renamed}, untracked ${s.untracked}); --head ${head} would label them as a commit`,
        "use --head WORKTREE, or commit or stash the changes");
    }
  }

  const mb = mergeBase(req.cwd, baseSha, headCommit);
  const warnings: SnapshotWarning[] = status
    .filter((e) => e.kind !== "untracked" && e.xy[0] !== "." && e.xy[1] !== "." && e.xy[1] !== undefined)
    .map((e) => ({ code: "index-differs-from-disk" as const, path: e.path }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const snapshot: Snapshot = {
    kind: dirty ? "worktree-dirty" : "commit",
    baseRef: req.baseRef, baseSha, mergeBaseSha: mb, headSha: headCommit,
    dirty, warnings,
  };
  if (dirty) snapshot.dirtySummary = summarize(status);
  return { snapshot, status };
}

export interface DigestFile { path: string; content: string | Buffer }

/**
 * Identity of the analyzed content: SHA-256 over sorted "<path>\0<sha256(normalized content)>\n" records.
 * Line endings are normalized so Windows and Linux checkouts of the same content agree.
 */
export function computeInputDigest(files: DigestFile[]): string {
  const recs = files
    .map((f) => {
      const text = typeof f.content === "string" ? f.content : f.content.toString("utf8");
      return `${f.path}\0${sha256Hex(normalizeText(text))}\n`;
    })
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return "sha256:" + sha256Hex(recs.join(""));
}
