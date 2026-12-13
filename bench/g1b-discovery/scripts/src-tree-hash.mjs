// Hash of the file tree of a source directory, fixed for the gate run (lock 3.3a step 1 and 5, 3.3b; DECISIONS row ea). Usage:
//   node src-tree-hash.mjs hash --root DIR --out record.json [--clone REPO --git-prefix packages/core/src]
//   node src-tree-hash.mjs compare --a record.json --b record.json     (exit 0 equal, 2 different, the differing paths are printed)
// Algorithm (written here and in the record, nothing else is used):
//   1. Every regular file under DIR, at any depth, whatever git thinks of it (tracked, untracked, ignored). Directories are not listed, so an empty directory has no effect.
//      A symbolic link or any entry that is not a regular file or a directory stops the script (exit 1): nothing is skipped silently.
//   2. For each file: its path relative to DIR with "/" as separator, the SHA-256 of its bytes exactly as on disk (no line-ending change, no trimming) and its size in bytes.
//   3. Sorted by path with ordinal comparison of the UTF-16 code units (the sort of lib.mjs, not the locale).
//   4. One line per file: <path> TAB <sha256 lowercase hex> TAB <size decimal> LF. treeSha256 is the SHA-256 of the UTF-8 bytes of all lines joined (an empty tree: of nothing).
// With --clone and --git-prefix the set of paths is also compared with `git ls-files` of the prefix; the differences are written to the record, not hidden.
// A different path of the same bytes, a changed byte, an added file (in or out of git) and a removed file each change treeSha256. Build output outside DIR does not.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { args, ordinalCompare, sha256, writeNew } from "./lib.mjs";

export const TREE_ALGORITHM =
  "all regular files under the root at any depth; per file: relative path with '/', sha256 of the bytes as on disk, size; sorted by path with ordinal UTF-16 comparison; line = path TAB sha256 TAB size LF; treeSha256 = sha256 of the UTF-8 bytes of all lines; links and other entries stop the script; empty directories have no effect";

export function treeFiles(root) {
  const out = [];
  const walk = (dir, prefix) => {
    for (const ent of readdirSync(dir)) {
      const full = join(dir, ent), rel = prefix === "" ? ent : `${prefix}/${ent}`, st = lstatSync(full);
      if (st.isSymbolicLink()) throw new Error(`symbolic link in the tree: ${rel}`);
      if (st.isDirectory()) walk(full, rel);
      else if (st.isFile()) { const bytes = readFileSync(full); out.push({ path: rel, sha256: createHashHex(bytes), size: bytes.length }); }
      else throw new Error(`not a regular file or a directory: ${rel}`);
    }
  };
  walk(root, "");
  out.sort((x, y) => ordinalCompare(x.path, y.path));
  return out;
}
import { createHash } from "node:crypto";
const createHashHex = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function treeSha256(files) { return sha256(files.map((f) => `${f.path}\t${f.sha256}\t${f.size}\n`).join("")); }

export function treeRecord(root, { clone, gitPrefix } = {}) {
  const files = treeFiles(root);
  const rec = { kind: "src-tree-hash", algorithm: TREE_ALGORITHM, root: root.split("\\").join("/"), fileCount: files.length, totalBytes: files.reduce((s, f) => s + f.size, 0), treeSha256: treeSha256(files), files };
  if (clone !== undefined) {
    if (!gitPrefix) throw new Error("--clone needs --git-prefix");
    const raw = execFileSync("git", ["-C", clone, "ls-files", "-z", "--", gitPrefix], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });
    const p = gitPrefix.replace(/\/+$/, "") + "/";
    const tracked = raw.split("\0").filter(Boolean).map((x) => (x.startsWith(p) ? x.slice(p.length) : x));
    const onDisk = new Set(files.map((f) => f.path)), tr = new Set(tracked);
    rec.git = { trackedCount: tracked.length, trackedNotOnDisk: tracked.filter((x) => !onDisk.has(x)).sort(ordinalCompare), onDiskNotTracked: files.map((f) => f.path).filter((x) => !tr.has(x)) };
  }
  return rec;
}

export function compareRecords(a, b) {
  const ma = new Map(a.files.map((f) => [f.path, f])), mb = new Map(b.files.map((f) => [f.path, f]));
  return {
    equal: a.treeSha256 === b.treeSha256,
    onlyInA: [...ma.keys()].filter((k) => !mb.has(k)).sort(ordinalCompare), onlyInB: [...mb.keys()].filter((k) => !ma.has(k)).sort(ordinalCompare),
    changed: [...ma.keys()].filter((k) => mb.has(k) && (ma.get(k).sha256 !== mb.get(k).sha256 || ma.get(k).size !== mb.get(k).size)).sort(ordinalCompare),
  };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("src-tree-hash.mjs")) {
  const a = args();
  const cmd = a._[0];
  try {
    if (cmd === "hash") {
      for (const need of ["root", "out"]) if (typeof a[need] !== "string") throw new Error(`missing --${need}`);
      const rec = treeRecord(a.root, { clone: a.clone, gitPrefix: a["git-prefix"] });
      writeNew(a.out, JSON.stringify(rec, null, 2));
      console.log(JSON.stringify({ fileCount: rec.fileCount, totalBytes: rec.totalBytes, treeSha256: rec.treeSha256, git: rec.git ? { trackedCount: rec.git.trackedCount, trackedNotOnDisk: rec.git.trackedNotOnDisk.length, onDiskNotTracked: rec.git.onDiskNotTracked.length } : undefined }));
    } else if (cmd === "compare") {
      for (const need of ["a", "b"]) if (typeof a[need] !== "string") throw new Error(`missing --${need}`);
      const r = compareRecords(JSON.parse(readFileSync(a.a, "utf8")), JSON.parse(readFileSync(a.b, "utf8")));
      console.log(JSON.stringify(r));
      process.exit(r.equal ? 0 : 2);
    } else throw new Error("usage: hash --root DIR --out FILE | compare --a FILE --b FILE");
  } catch (e) { console.error("Error: " + e.message); process.exit(1); }
}
