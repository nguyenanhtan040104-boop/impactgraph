import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestRepo, lines } from "./helpers/repo.js";
import {
  AnalysisError, computeInputDigest, diffAgainst, readStatus, resolveSnapshot, summarize,
  untrackedDiffs, unmappedChanges, hasBuildConfigChange, classifyFile, parseUnifiedDiff,
  resolveCommit, mergeBase, type FileDiff, type StatusEntry,
} from "../src/index.js";

function withRepo(fn: (r: TestRepo, t: test.TestContext) => void | Promise<void>) {
  return async (t: test.TestContext) => {
    const r = TestRepo.init();
    t.after(() => r.cleanup());
    await fn(r, t);
  };
}

const byPath = (ds: FileDiff[], p: string): FileDiff => {
  const d = ds.find((x) => (x.newPath ?? x.oldPath) === p);
  assert.ok(d, `no diff for ${p}; have ${ds.map((x) => x.newPath ?? x.oldPath).join(", ")}`);
  return d;
};

// ---------------------------------------------------------------------------------------------
// Diff parsing against real git output
// ---------------------------------------------------------------------------------------------
test("diffAgainst parses real git output: hunks, add, delete, rename, spaces, binary, pure deletion", withRepo((r) => {
  r.write("a.ts", lines(10));
  r.write("b.ts", lines(8, "b"));
  r.write("my file.ts", lines(3, "sp"));
  r.write("tệp.ts", lines(3, "u"));
  r.write("bin.dat", Buffer.from([1, 2, 0, 3, 4]));
  r.write("rename-me.ts", lines(20, "r"));
  r.write("pure-old.ts", lines(6, "p"));
  r.write("del.ts", lines(2, "d"));
  const base = r.commitAll("base");

  r.write("a.ts", lines(10).replace("line 2\n", "CHANGED 2\n").replace("line 8\n", "CHANGED 8\n"));
  r.write("b.ts", lines(8, "b").replace("b 4\nb 5\n", ""));
  r.write("my file.ts", lines(3, "sp").replace("sp 2", "sp two"));
  r.write("tệp.ts", lines(3, "u").replace("u 1", "u one"));
  r.write("bin.dat", Buffer.from([9, 2, 0, 3, 4]));
  r.remove("del.ts");
  r.write("new.ts", lines(4, "n"));
  r.git("mv", "rename-me.ts", "renamed.ts");
  r.write("renamed.ts", lines(20, "r").replace("r 10", "r ten"));
  r.git("mv", "pure-old.ts", "pure-new.ts");
  r.git("add", "-A");

  const ds = diffAgainst(r.dir, base);

  const a = byPath(ds, "a.ts");
  assert.equal(a.status, "modified");
  assert.deepEqual(a.hunks.map((h) => [h.newStart, h.newLen, h.oldLen]), [[2, 1, 1], [8, 1, 1]]);

  const b = byPath(ds, "b.ts");
  assert.deepEqual(b.hunks, [{ oldStart: 4, oldLen: 2, newStart: 3, newLen: 0 }], "pure deletion keeps newLen 0");

  assert.equal(byPath(ds, "my file.ts").status, "modified");
  assert.equal(byPath(ds, "tệp.ts").status, "modified");
  assert.equal(byPath(ds, "bin.dat").binary, true);
  assert.equal(byPath(ds, "del.ts").status, "deleted");
  assert.equal(byPath(ds, "del.ts").newPath, undefined);

  const n = byPath(ds, "new.ts");
  assert.equal(n.status, "added");
  assert.equal(n.oldPath, undefined);
  assert.deepEqual(n.hunks, [{ oldStart: 0, oldLen: 0, newStart: 1, newLen: 4 }]);

  const rn = byPath(ds, "renamed.ts");
  assert.equal(rn.status, "renamed");
  assert.equal(rn.oldPath, "rename-me.ts");
  assert.equal(rn.hunks.length, 1);

  const pr = byPath(ds, "pure-new.ts");
  assert.equal(pr.status, "renamed");
  assert.equal(pr.oldPath, "pure-old.ts");
  assert.deepEqual(pr.hunks, []);
}));

test("parseUnifiedDiff handles quoted paths", () => {
  const text = [
    'diff --git "a/we\\tird.ts" "b/we\\tird.ts"',
    "index 111..222 100644",
    '--- "a/we\\tird.ts"',
    '+++ "b/we\\tird.ts"',
    "@@ -1 +1 @@",
    "-x",
    "+y",
    "",
  ].join("\n");
  const [d] = parseUnifiedDiff(text);
  assert.equal(d!.newPath, "we\tird.ts");
});

test("untracked files become whole-file additions; ignored files are absent", withRepo((r) => {
  r.write(".gitignore", "ignored/\n");
  r.write("src/a.ts", lines(3));
  r.commitAll("base");
  r.write("src/new.ts", lines(5, "n"));
  r.write("src/crlf.ts", "a\r\nb\r\nc\r\n");
  r.write("ignored/x.ts", lines(9));
  const u = untrackedDiffs(r.dir);
  assert.deepEqual(u.map((d) => d.newPath), ["src/crlf.ts", "src/new.ts"]);
  assert.deepEqual(byPath(u, "src/new.ts").hunks, [{ oldStart: 0, oldLen: 0, newStart: 1, newLen: 5 }]);
  assert.deepEqual(byPath(u, "src/crlf.ts").hunks, [{ oldStart: 0, oldLen: 0, newStart: 1, newLen: 3 }], "CRLF counts lines once");
  assert.ok(u.every((d) => d.origin === "untracked"));
}));

// ---------------------------------------------------------------------------------------------
// Snapshot identity matrix (AC-22, git parts)
// ---------------------------------------------------------------------------------------------
function twoCommitRepo(r: TestRepo): { first: string; second: string } {
  r.write(".gitignore", "ignored/\n");
  r.write("src/a.ts", lines(4));
  r.write("src/b.ts", lines(4, "b"));
  const first = r.commitAll("one");
  r.write("src/a.ts", lines(4).replace("line 1", "line one"));
  const second = r.commitAll("two");
  return { first, second };
}

test("clean tree: kind commit, for WORKTREE, HEAD and the HEAD sha alike", withRepo((r) => {
  const { first, second } = twoCommitRepo(r);
  for (const head of [undefined, "WORKTREE", "HEAD", second]) {
    const { snapshot } = resolveSnapshot({ cwd: r.dir, baseRef: first, ...(head ? { head } : {}) });
    assert.equal(snapshot.kind, "commit", String(head));
    assert.equal(snapshot.dirty, false);
    assert.equal(snapshot.dirtySummary, undefined);
    assert.equal(snapshot.headSha, second);
    assert.equal(snapshot.mergeBaseSha, first);
    assert.deepEqual(snapshot.warnings, []);
  }
}));

test("unstaged edit: worktree-dirty with counts", withRepo((r) => {
  const { first } = twoCommitRepo(r);
  r.write("src/b.ts", lines(4, "b").replace("b 2", "edited"));
  const { snapshot } = resolveSnapshot({ cwd: r.dir, baseRef: first });
  assert.equal(snapshot.kind, "worktree-dirty");
  assert.deepEqual(snapshot.dirtySummary, { modified: 1, staged: 0, deleted: 0, renamed: 0, untracked: 0 });
}));

test("staged edit: still worktree-dirty, staged counted", withRepo((r) => {
  const { first } = twoCommitRepo(r);
  r.write("src/b.ts", lines(4, "b").replace("b 2", "edited"));
  r.git("add", "src/b.ts");
  const { snapshot } = resolveSnapshot({ cwd: r.dir, baseRef: first });
  assert.equal(snapshot.kind, "worktree-dirty");
  assert.deepEqual(snapshot.dirtySummary, { modified: 1, staged: 1, deleted: 0, renamed: 0, untracked: 0 });
  assert.deepEqual(snapshot.warnings, []);
}));

test("staged then changed again on disk: index-differs-from-disk warning", withRepo((r) => {
  const { first } = twoCommitRepo(r);
  r.write("src/b.ts", lines(4, "b").replace("b 2", "staged version"));
  r.git("add", "src/b.ts");
  r.write("src/b.ts", lines(4, "b").replace("b 2", "disk version"));
  const { snapshot } = resolveSnapshot({ cwd: r.dir, baseRef: first });
  assert.deepEqual(snapshot.warnings, [{ code: "index-differs-from-disk", path: "src/b.ts" }]);
  // The analysis input is the disk content, and the tracked diff reflects it.
  const d = diffAgainst(r.dir, snapshot.mergeBaseSha);
  assert.ok(d.some((x) => x.newPath === "src/b.ts"));
}));

test("untracked file counts; ignored untracked file does not", withRepo((r) => {
  const { first } = twoCommitRepo(r);
  r.write("src/c.ts", lines(2));
  r.write("ignored/x.ts", lines(2));
  const { snapshot, status } = resolveSnapshot({ cwd: r.dir, baseRef: first });
  assert.equal(snapshot.kind, "worktree-dirty");
  assert.equal(snapshot.dirtySummary?.untracked, 1);
  assert.deepEqual(status.map((e) => e.path), ["src/c.ts"]);
}));

test("deleted and renamed tracked files are counted", withRepo((r) => {
  const { first } = twoCommitRepo(r);
  r.remove("src/b.ts");
  r.git("mv", "src/a.ts", "src/z.ts");
  const { snapshot } = resolveSnapshot({ cwd: r.dir, baseRef: first });
  assert.equal(snapshot.dirtySummary?.deleted, 1);
  assert.equal(snapshot.dirtySummary?.renamed, 1);
}));

test("--head HEAD on a dirty tree fails with DIRTY_HEAD_COMMIT", withRepo((r) => {
  const { first, second } = twoCommitRepo(r);
  r.write("src/b.ts", "changed\n");
  for (const head of ["HEAD", second]) {
    assert.throws(() => resolveSnapshot({ cwd: r.dir, baseRef: first, head }),
      (e: unknown) => e instanceof AnalysisError && e.code === "DIRTY_HEAD_COMMIT" && e.exitCode === 3 && /uncommitted/.test(e.message));
  }
}));

test("--head naming another commit fails with HEAD_UNSUPPORTED", withRepo((r) => {
  const { first } = twoCommitRepo(r);
  assert.throws(() => resolveSnapshot({ cwd: r.dir, baseRef: first, head: first }),
    (e: unknown) => e instanceof AnalysisError && e.code === "HEAD_UNSUPPORTED" && /check out/.test(e.hint ?? ""));
}));

test("readStatus never reports ignored files and parses rename pairs", withRepo((r) => {
  twoCommitRepo(r);
  r.write("ignored/y.ts", "x\n");
  r.git("mv", "src/b.ts", "src/b2.ts");
  const entries: StatusEntry[] = readStatus(r.dir);
  assert.equal(entries.length, 1);
  assert.equal(entries[0]!.kind, "renamed");
  assert.equal(entries[0]!.origPath, "src/b.ts");
  assert.equal(entries[0]!.path, "src/b2.ts");
  assert.equal(summarize(entries).renamed, 1);
}));

// ---------------------------------------------------------------------------------------------
// Missing evidence and error paths (AC-13, git parts)
// ---------------------------------------------------------------------------------------------
test("invalid base ref: GIT_REF with exit code 3", withRepo((r) => {
  twoCommitRepo(r);
  assert.throws(() => resolveSnapshot({ cwd: r.dir, baseRef: "no-such-branch" }),
    (e: unknown) => e instanceof AnalysisError && e.code === "GIT_REF" && e.exitCode === 3);
}));

test("unrelated histories: GIT_NO_MERGE_BASE", withRepo((r) => {
  r.write("a.ts", "x\n");
  r.commitAll("main root");
  r.git("switch", "-q", "--orphan", "other");
  r.write("b.ts", "y\n");
  r.git("add", "-A");
  r.git("commit", "-q", "-m", "orphan root");
  assert.throws(() => resolveSnapshot({ cwd: r.dir, baseRef: "main" }),
    (e: unknown) => e instanceof AnalysisError && e.code === "GIT_NO_MERGE_BASE");
}));

test("shallow clone lacking the base: GIT_SHALLOW with a fetch hint", withRepo((r, t) => {
  r.write("a.ts", lines(3));
  r.commitAll("c1");
  r.write("a.ts", lines(4));
  r.commitAll("c2");
  r.git("switch", "-q", "-c", "feature", "HEAD~1");
  r.write("f.ts", "f\n");
  r.commitAll("feature commit");
  r.git("switch", "-q", "main");
  r.write("a.ts", lines(5));
  r.commitAll("c3 on main");
  r.git("switch", "-q", "feature");

  const parent = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-clone-")));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const clone = join(parent, "c");
  const run = spawnSync("git", ["clone", "-q", "--depth", "1", "--no-single-branch", pathToFileURL(r.dir).href, clone], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);

  // main exists as origin/main at depth 1, but its history down to the common ancestor is missing.
  assert.throws(() => resolveSnapshot({ cwd: clone, baseRef: "origin/main" }),
    (e: unknown) => e instanceof AnalysisError && e.code === "GIT_SHALLOW" && /fetch/.test(e.hint ?? ""));
  // A ref that was not fetched at all reports the shallow clone as the cause.
  assert.throws(() => resolveCommit(clone, "origin/never-fetched"),
    (e: unknown) => e instanceof AnalysisError && e.code === "GIT_SHALLOW");
  assert.ok(mergeBase !== undefined);
}));

test("not a git repository: NOT_A_REPO", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-norepo-")));
  try {
    assert.throws(() => resolveSnapshot({ cwd: dir, baseRef: "main" }),
      (e: unknown) => e instanceof AnalysisError && (e.code === "GIT_REF" || e.code === "NOT_A_REPO"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------------------------------------
// Unmapped changes (AC-21, git parts)
// ---------------------------------------------------------------------------------------------
test("classifyFile and unmappedChanges list every non-TypeScript change with a reason", () => {
  const cases: Record<string, string | null> = {
    "src/a.ts": null, "src/a.tsx": null, "src/a.mts": null,
    "src/types.d.ts": "declaration-file",
    "package.json": "build-config", "tsconfig.json": "build-config", "tsconfig.build.json": "build-config",
    "package-lock.json": "lockfile", "pnpm-lock.yaml": "lockfile", "yarn.lock": "lockfile",
    "src/legacy.js": "not-typescript-source",
    "db/schema.sql": "non-source-file", "config/app.json": "non-source-file", ".env": "non-source-file",
    ".impactgraph/journeys/checkout.yml": "impactgraph-input",
  };
  for (const [p, want] of Object.entries(cases)) assert.equal(classifyFile(p), want, p);

  const diffs: FileDiff[] = Object.keys(cases).map((p) => ({ status: "modified", newPath: p, oldPath: p, binary: false, hunks: [], origin: "tracked" as const }));
  const status: StatusEntry[] = [{ kind: "submodule", xy: ".M", path: "vendor/lib" }];
  const un = unmappedChanges(diffs, status);
  assert.ok(!un.some((u) => u.file === "src/a.ts"));
  assert.ok(un.some((u) => u.file === "vendor/lib" && u.reason === "submodule"));
  assert.ok(un.some((u) => u.file === "package.json" && u.reason === "build-config"));
  assert.equal(hasBuildConfigChange(un), true);
  assert.equal(hasBuildConfigChange(un.filter((u) => u.reason === "non-source-file")), false);
  assert.deepEqual(un.map((u) => u.file), [...un.map((u) => u.file)].sort());
});

// ---------------------------------------------------------------------------------------------
// Input digest
// ---------------------------------------------------------------------------------------------
test("computeInputDigest: CRLF and LF agree, content and path matter, order does not", () => {
  const lf = [{ path: "src/a.ts", content: "a\nb\n" }, { path: "src/b.ts", content: "x\n" }];
  const crlf = [{ path: "src/b.ts", content: "x\r\n" }, { path: "src/a.ts", content: "a\r\nb\r\n" }];
  assert.equal(computeInputDigest(lf), computeInputDigest(crlf));
  assert.match(computeInputDigest(lf), /^sha256:[0-9a-f]{64}$/);
  assert.notEqual(computeInputDigest(lf), computeInputDigest([{ path: "src/a.ts", content: "a\nB\n" }, lf[1]!]));
  assert.notEqual(computeInputDigest(lf), computeInputDigest([{ path: "src/a2.ts", content: "a\nb\n" }, lf[1]!]));
  assert.notEqual(computeInputDigest(lf), computeInputDigest([...lf, { path: "src/c.ts", content: "" }]));
  assert.equal(computeInputDigest([{ path: "x.ts", content: "﻿a\n" }]), computeInputDigest([{ path: "x.ts", content: "a\n" }]));
});
