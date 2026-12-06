import { AnalysisError } from "../errors.js";
import { git, tryGit } from "./run.js";

export function repoRoot(cwd: string): string {
  const out = tryGit(cwd, ["rev-parse", "--show-toplevel"]);
  if (out === null) throw new AnalysisError("NOT_A_REPO", `${cwd} is not inside a git repository`, "run impactgraph inside a git checkout");
  return out.trim();
}

export function isShallow(cwd: string): boolean {
  return (tryGit(cwd, ["rev-parse", "--is-shallow-repository"]) ?? "").trim() === "true";
}

/** Resolve a ref to a full commit SHA. */
export function resolveCommit(cwd: string, ref: string): string {
  const out = tryGit(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  if (out === null || out.trim() === "") {
    if (isShallow(cwd)) {
      throw new AnalysisError("GIT_SHALLOW", `ref "${ref}" not found in a shallow clone`,
        "fetch more history (for example `git fetch --unshallow`, or `fetch-depth: 0` in actions/checkout)");
    }
    throw new AnalysisError("GIT_REF", `ref "${ref}" does not resolve to a commit`, "check the spelling, or fetch the branch first");
  }
  return out.trim();
}

/** merge-base of baseSha and headSha; typed errors for shallow clones and unrelated histories. */
export function mergeBase(cwd: string, baseSha: string, headSha: string): string {
  const out = tryGit(cwd, ["merge-base", baseSha, headSha]);
  if (out === null || out.trim() === "") {
    if (isShallow(cwd)) {
      throw new AnalysisError("GIT_SHALLOW", "no merge base found in a shallow clone",
        "fetch more history (for example `git fetch --unshallow`, or `fetch-depth: 0` in actions/checkout)");
    }
    throw new AnalysisError("GIT_NO_MERGE_BASE", "base and head have no common ancestor", "choose a --base that shares history with HEAD");
  }
  return out.trim();
}

export function headSha(cwd: string): string {
  const out = tryGit(cwd, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]);
  if (out === null) throw new AnalysisError("GIT_REF", "repository has no commits", "make at least one commit");
  return out.trim();
}

export { git };
