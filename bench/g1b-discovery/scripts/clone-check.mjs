// Record of the state of a clone for an attempt (lock 3.3a step 5, 3.3b point 5; DECISIONS row ec). Usage:
//   node clone-check.mjs --clone DIR --out clone-check.json
// Writes the commit HEAD of the clone and the status of the TRACKED files (`git status --porcelain=v1 --untracked-files=no -z`), then whether the commit is the pinned one and
// whether the tracked files are unchanged. Untracked files are not part of this record (the tree hash of src covers the directory the analysis reads). It changes nothing in the clone.
import { execFileSync } from "node:child_process";
import { PINNED_COMMIT } from "./gate-attempt.mjs";
import { args, writeNew } from "./lib.mjs";

export function cloneCheck(clone) {
  const git = (...argv) => execFileSync("git", ["-C", clone, ...argv], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });
  const head = git("rev-parse", "HEAD").trim();
  const trackedStatus = git("status", "--porcelain=v1", "--untracked-files=no", "-z").split("\0").filter(Boolean);
  return { kind: "clone-check", checkedAt: new Date().toISOString(), clone: clone.split("\\").join("/"), head, pinnedCommit: PINNED_COMMIT, headEqualsPinned: head === PINNED_COMMIT, trackedStatus, trackedFilesUnchanged: trackedStatus.length === 0 };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("clone-check.mjs")) {
  const a = args();
  try {
    if (typeof a.clone !== "string" || typeof a.out !== "string") throw new Error("need --clone DIR and --out FILE");
    const rec = cloneCheck(a.clone);
    writeNew(a.out, JSON.stringify(rec, null, 2));
    console.log(JSON.stringify({ head: rec.head, headEqualsPinned: rec.headEqualsPinned, trackedFilesUnchanged: rec.trackedFilesUnchanged, changed: rec.trackedStatus.length }));
  } catch (e) { console.error("Error: " + e.message); process.exit(1); }
}
