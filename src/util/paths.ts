import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { toPosix } from "./text.js";

/**
 * The real, long-form path of `p`, even when `p` does not exist yet: the deepest existing ancestor is resolved
 * with the native realpath (which also expands Windows 8.3 short names such as RUNNER~1) and the missing tail is
 * appended unchanged. `path.relative` compares strings, so two spellings of one directory must never meet in it.
 */
export function canonicalPath(p: string): string {
  const missing: string[] = [];
  let cur = p;
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) return p;
    missing.unshift(basename(cur));
    cur = parent;
  }
  return join(realpathSync.native(cur), ...missing);
}

/** POSIX path of `p` relative to `root`, with both sides canonicalised first. `..`-prefixed or absolute means outside. */
export function relativeToRoot(root: string, p: string): string {
  const rel = relative(canonicalPath(root), canonicalPath(p));
  return isAbsolute(rel) ? rel : toPosix(rel);
}
