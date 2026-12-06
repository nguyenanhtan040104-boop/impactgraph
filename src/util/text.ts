import { createHash } from "node:crypto";

/** Normalize line endings to LF and strip a leading BOM. All hashes and excerpts use this. */
export function normalizeText(s: string): string {
  const noBom = s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
  return noBom.replace(/\r\n/g, "\n");
}

export function sha256Hex(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Repo-relative POSIX path from an absolute or relative path. */
export function toPosix(p: string): string {
  return p.split("\\").join("/");
}
