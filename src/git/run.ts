import { execFileSync, spawnSync } from "node:child_process";

const BASE_ARGS = ["-c", "core.quotepath=off", "-c", "color.ui=never"];

export class GitFailure extends Error {
  readonly status: number | null;
  readonly stderr: string;
  constructor(args: string[], status: number | null, stderr: string) {
    super(`git ${args.join(" ")} failed (${status}): ${stderr.trim()}`);
    this.status = status;
    this.stderr = stderr;
  }
}

/** Run git and return stdout as text. Throws GitFailure on a non-zero exit. */
export function git(cwd: string, args: string[]): string {
  const r = spawnSync("git", [...BASE_ARGS, ...args], {
    cwd, encoding: "utf8", maxBuffer: 1024 * 1024 * 512,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" },
  });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new GitFailure(args, r.status, r.stderr ?? "");
  return r.stdout;
}

/** Like git() but returns null instead of throwing on a non-zero exit. */
export function tryGit(cwd: string, args: string[]): string | null {
  try { return git(cwd, args); } catch (e) { if (e instanceof GitFailure) return null; throw e; }
}

/** Raw bytes of `git show <rev>:<path>`, or null if the path does not exist at rev. */
export function showFile(cwd: string, rev: string, path: string): string | null {
  try {
    const buf = execFileSync("git", [...BASE_ARGS, "show", `${rev}:${path}`], {
      cwd, maxBuffer: 1024 * 1024 * 512, stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
    });
    return buf.toString("utf8");
  } catch { return null; }
}
