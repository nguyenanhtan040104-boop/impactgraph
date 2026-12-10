#!/usr/bin/env node
// One-command demo: copies examples/shop into a temporary git repository, changes one helper on a branch and runs
// `impactgraph analyze` on it. Needs a build first (`npm run build`). Nothing in this repository is modified.
//
//   npm run demo            prints the report and the location of the HTML report
//   npm run demo -- --keep  same, and keeps the temporary directory so you can open report.html

import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = join(root, "dist", "src", "cli", "main.js");
const keep = process.argv.includes("--keep");

if (!existsSync(cli)) {
  console.error("The tool is not built yet. Run `npm ci && npm run build` first, then `npm run demo`.");
  process.exit(2);
}

const dir = mkdtempSync(join(tmpdir(), "impactgraph-demo-"));
const git = (...args) => {
  const r = spawnSync(
    "git",
    ["-c", "user.name=demo", "-c", "user.email=demo@example.invalid", "-c", "core.autocrlf=false", ...args],
    { cwd: dir, encoding: "utf8" },
  );
  if (r.status !== 0) {
    console.error(`git ${args.join(" ")} failed:\n${r.stderr}`);
    process.exit(3);
  }
};

cpSync(join(root, "examples", "shop"), dir, {
  recursive: true,
  filter: (src) => !/[\\/]node_modules([\\/]|$)/.test(src),
});
git("init", "-q", "-b", "main");
git("add", "-A");
git("commit", "-q", "-m", "base");
git("checkout", "-q", "-b", "precision");

const file = join(dir, "src", "util", "money.ts");
const before = readFileSync(file, "utf8");
const after = before.replace("value * 100) / 100", "value * 1000) / 1000");
if (after === before) {
  console.error("The example changed and the demo edit no longer applies (src/util/money.ts).");
  process.exit(3);
}
writeFileSync(file, after);
git("commit", "-q", "-am", "raise precision");

console.log("Demo: examples/shop, branch `precision` changes the rounding helper in src/util/money.ts.\n");
const run = spawnSync(process.execPath, [cli, "analyze", "--base", "main"], { cwd: dir, stdio: "inherit" });

if (keep) {
  console.log(`\nHTML report kept at: ${join(dir, ".impactgraph", "out", "report.html")}`);
} else {
  console.log("\nThe temporary copy was removed. Run `npm run demo -- --keep` to keep report.html and open it.");
  rmSync(dir, { recursive: true, force: true });
}
process.exit(run.status ?? 0);
