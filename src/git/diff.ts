import { readFileSync } from "node:fs";
import { join } from "node:path";
import { git } from "./run.js";
import { excludeSpecs } from "./status.js";
import { toPosix } from "../util/text.js";

export interface Hunk {
  oldStart: number; oldLen: number;
  newStart: number; newLen: number;
}

export type FileStatus = "added" | "modified" | "deleted" | "renamed";

export interface FileDiff {
  status: FileStatus;
  /** Path at the merge base (absent for added files). */
  oldPath?: string;
  /** Path in the analyzed snapshot (absent for deleted files). */
  newPath?: string;
  binary: boolean;
  hunks: Hunk[];
  origin: "tracked" | "untracked";
}

/** Decode a git C-style quoted path ("a\tb", octal bytes). Unquoted input is returned as is. */
export function unquotePath(p: string): string {
  if (!(p.startsWith('"') && p.endsWith('"') && p.length >= 2)) return p;
  const s = p.slice(1, -1);
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c !== "\\") { for (const b of Buffer.from(c, "utf8")) bytes.push(b); continue; }
    const n = s[++i]!;
    if (n >= "0" && n <= "7") {
      let oct = n; while (oct.length < 3 && s[i + 1] !== undefined && s[i + 1]! >= "0" && s[i + 1]! <= "7") oct += s[++i];
      bytes.push(parseInt(oct, 8));
    } else {
      const map: Record<string, number> = { n: 10, t: 9, r: 13, a: 7, b: 8, f: 12, v: 11, '"': 34, "\\": 92 };
      bytes.push(map[n] ?? n.charCodeAt(0));
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

function stripPrefix(p: string, prefix: string): string {
  return p.startsWith(prefix) ? p.slice(prefix.length) : p;
}

const HUNK = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** Parse the output of `git diff --unified=0 -M` into per-file hunks. */
export function parseUnifiedDiff(text: string): FileDiff[] {
  const files: FileDiff[] = [];
  const blocks = text.split(/^diff --git /m).slice(1);
  for (const block of blocks) {
    const lines = block.split("\n");
    const header = lines[0] ?? "";
    let status: FileStatus = "modified";
    let renameFrom: string | undefined, renameTo: string | undefined;
    let minus: string | undefined, plus: string | undefined;
    let binary = false;
    const hunks: Hunk[] = [];
    for (let i = 1; i < lines.length; i++) {
      const ln = lines[i]!;
      if (ln.startsWith("@@")) {
        const m = HUNK.exec(ln);
        if (m) hunks.push({
          oldStart: +m[1]!, oldLen: m[2] === undefined ? 1 : +m[2],
          newStart: +m[3]!, newLen: m[4] === undefined ? 1 : +m[4],
        });
      } else if (hunks.length === 0) {
        if (ln.startsWith("new file mode")) status = "added";
        else if (ln.startsWith("deleted file mode")) status = "deleted";
        else if (ln.startsWith("rename from ")) { renameFrom = unquotePath(ln.slice(12)); status = "renamed"; }
        else if (ln.startsWith("rename to ")) renameTo = unquotePath(ln.slice(10));
        else if (ln.startsWith("--- ")) minus = ln.slice(4).replace(/\t$/, "");
        else if (ln.startsWith("+++ ")) plus = ln.slice(4).replace(/\t$/, "");
        else if (ln.startsWith("Binary files ") || ln.startsWith("GIT binary patch")) binary = true;
      }
    }
    let oldPath: string | undefined, newPath: string | undefined;
    if (status === "renamed") { oldPath = renameFrom; newPath = renameTo; }
    else {
      if (minus !== undefined && minus !== "/dev/null") oldPath = stripPrefix(unquotePath(minus), "a/");
      if (plus !== undefined && plus !== "/dev/null") newPath = stripPrefix(unquotePath(plus), "b/");
    }
    if (oldPath === undefined && newPath === undefined) {
      // Mode-only or binary change: recover the path from the "a/X b/X" header.
      const rest = header;
      let found: string | undefined;
      for (let idx = rest.indexOf(" b/"); idx !== -1; idx = rest.indexOf(" b/", idx + 1)) {
        const left = stripPrefix(unquotePath(rest.slice(0, idx)), "a/");
        const right = stripPrefix(unquotePath(rest.slice(idx + 1)), "b/");
        if (left === right) { found = left; break; }
      }
      if (found !== undefined) { if (status !== "added") oldPath = found; if (status !== "deleted") newPath = found; }
    }
    if (status === "added") oldPath = undefined;
    if (status === "deleted") newPath = undefined;
    const fd: FileDiff = { status, binary, hunks, origin: "tracked" };
    if (oldPath !== undefined) fd.oldPath = toPosix(oldPath);
    if (newPath !== undefined) fd.newPath = toPosix(newPath);
    files.push(fd);
  }
  return files;
}

/** Tracked changes between the merge base and the files on disk (staged and unstaged together). */
export function diffAgainst(cwd: string, mergeBaseSha: string): FileDiff[] {
  const out = git(cwd, ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--unified=0", "-M",
    "--src-prefix=a/", "--dst-prefix=b/", mergeBaseSha]);
  return parseUnifiedDiff(out);
}

/** Untracked, non-ignored files as whole-file additions. */
export function untrackedDiffs(cwd: string, extraExcludes: string[] = []): FileDiff[] {
  const raw = git(cwd, ["ls-files", "--others", "--exclude-standard", "-z", "--", ...excludeSpecs(extraExcludes)]);
  const out: FileDiff[] = [];
  for (const p of raw.split("\0")) {
    if (!p) continue;
    const buf = readFileSync(join(cwd, p));
    const binary = buf.includes(0);
    const text = binary ? "" : buf.toString("utf8");
    const normalized = text.replace(/\r\n/g, "\n");
    const n = normalized === "" ? 0 : normalized.split("\n").length - (normalized.endsWith("\n") ? 1 : 0);
    out.push({
      status: "added", newPath: toPosix(p), binary, origin: "untracked",
      hunks: n > 0 ? [{ oldStart: 0, oldLen: 0, newStart: 1, newLen: n }] : [],
    });
  }
  return out.sort((a, b) => (a.newPath! < b.newPath! ? -1 : 1));
}
