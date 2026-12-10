import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalPath, relativeToRoot } from "../src/util/paths.js";
import { shortPath } from "./helpers/shortpath.js";

function scratch(t: test.TestContext): string {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "impactgraph-paths-long-name-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("relativeToRoot: a path inside the root, existing or not, is POSIX and relative", (t) => {
  const root = scratch(t);
  mkdirSync(join(root, "a"));
  assert.equal(relativeToRoot(root, join(root, "a")), "a");
  assert.equal(relativeToRoot(root, join(root, "build", "impact")), "build/impact");
  assert.equal(relativeToRoot(root, root), "");
});

test("relativeToRoot: a path outside the root starts with .. (or is absolute across drives)", (t) => {
  const root = scratch(t);
  const rel = relativeToRoot(join(root, "inner"), root);
  assert.ok(rel.startsWith("..") || rel.startsWith("/") || /^[A-Za-z]:/.test(rel), rel);
});

test("relativeToRoot: a Windows 8.3 short spelling of the root and the long spelling are the same place", (t) => {
  const root = scratch(t);
  const short = shortPath(root);
  if (short === null) return t.skip("no 8.3 short names on this system");
  assert.notEqual(short.toLowerCase(), root.toLowerCase());
  assert.equal(relativeToRoot(root, join(short, "build", "impact")), "build/impact");
  assert.equal(relativeToRoot(short, join(root, "build", "impact")), "build/impact");
  assert.equal(canonicalPath(join(short, "not", "there")).toLowerCase(), join(root, "not", "there").toLowerCase());
});
