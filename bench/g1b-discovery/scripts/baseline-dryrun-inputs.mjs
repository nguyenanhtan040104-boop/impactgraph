// Computes, writes (--write) or verifies (--verify) the hashed inputs of the dry run of PROTOCOL_baseline_copy_dry_run.md (addendum 1).
// One code path for both: write stores what collect() returns; verify recomputes it and compares every leaf. Reads files and runs `git` read-only on the clone; runs no test, no ImpactGraph code.
//   node baseline-dryrun-inputs.mjs --write  --inputs FILE.json --repo-root R --env-dir E --ai-dir A
//   node baseline-dryrun-inputs.mjs --verify --inputs FILE.json --expect-sha SHA256_OF_FILE --repo-root R --env-dir E --ai-dir A --out RESULT.json
// Verify exit codes: 0 all leaves equal and the file's own hash equals --expect-sha; 1 at least one differs. The result file is never overwritten (writeNew). NOT RUN when written.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { relative } from "node:path";
import { args, readJson, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["inputs", "repo-root", "env-dir", "ai-dir"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const R = String(a["repo-root"]).replace(/\\/g, "/"), E = String(a["env-dir"]).replace(/\\/g, "/"), A = String(a["ai-dir"]).replace(/\\/g, "/");
const B = `${R}/bench/g1b-discovery/`, HB = `${E}/hook-borrow-check/`, WS = `${E}/baseline-workspace/`, CL = `${E}/vendure`;
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const listing = (dir) => { const out = []; const walk = (d) => { for (const f of readdirSync(d).sort()) { const q = `${d}/${f}`; if (statSync(q).isDirectory()) walk(q); else out.push(`${relative(dir, q).replace(/\\/g, "/")} ${sha(q)}`); } }; walk(dir); return `${createHash("sha256").update(out.join("\n")).digest("hex")} (${out.length} files)`; };
const hashAll = (base, names) => Object.fromEntries(names.map((f) => [f, sha(base + f)]));
const REPO_FILES = ["PROTOCOL_baseline_copy_dry_run.md", "scripts/baseline-dryrun-run.sh", "scripts/baseline-dryrun-merge.mjs", "scripts/baseline-dryrun-analysis.mjs", "scripts/baseline-dryrun-inputs.mjs", "scripts/coverage-to-functions.mjs", "scripts/must-reach.mjs", "scripts/lib.mjs", "scripts/baseline-workspace-check.mjs", "env-record/check-c1.json", "G1B_SCOPE_LOCK_vendure.md", "baseline-copy-dryrun/RUN_INPUTS_dryrun.json"];
const WS_FILES = ["MANIFEST.json", "MANIFEST.sha256", "INSERT_RECORD.json", "packages/core/e2e/order-promotion.e2e-spec.ts", "packages/core/e2e/shop-auth.e2e-spec.ts", "packages/core/tsconfig.json", "tsconfig.json"];
const git = (...x) => execFileSync("git", ["-C", CL, ...x]).toString().trim();

function collect() {
  const req = createRequire(import.meta.url);
  return {
    repoFiles: hashAll(B, REPO_FILES),
    hook: hashAll(E + "/", ["records/coverage-hook.mjs"]),
    workspace: hashAll(WS, WS_FILES),
    baseConfig: hashAll(CL + "/", ["e2e-common/vitest.config.mts"]),
    proposals: hashAll(A + "/", ["p4-request/test-proposal.json", "baseline-request/baseline-proposal.json", "for-writer/step-map.json"]),
    stepmaps: Object.fromEntries(readdirSync(HB + "stepmaps").sort().map((f) => [f, sha(HB + "stepmaps/" + f)])),
    exploratoryComparisonData: { "hook-borrow-check/conv": listing(HB + "conv"), "hook-borrow-check/mr": listing(HB + "mr"), "hook-borrow-check/tables/tables.json": sha(HB + "tables/tables.json") },
    versions: { node: process.version, vitest: JSON.parse(readFileSync(CL + "/node_modules/vitest/package.json", "utf8")).version, typescript: req("typescript/package.json").version },
    vendureClone: { head: git("rev-parse", "HEAD"), trackedFilesModified: git("status", "--porcelain", "--untracked-files=no") === "" ? "none" : "SOME" },
  };
}
const flat = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (v !== null && typeof v === "object" ? flat(v, `${p}${k}/`) : [[`${p}${k}`, v]]));

if (a.write !== undefined) {
  const doc = {
    note: "Hashed inputs of the dry run, version 2 (addendum 1 of the protocol). Written before any run. `verify` recomputes every value below and stops on any difference. repoHead is informational (not compared): the repository gains commits after this file is written; the files that matter are hashed one by one.",
    repoHeadWhenWritten: execFileSync("git", ["-C", R, "rev-parse", "HEAD"]).toString().trim(),
    supersedes: { file: "bench/g1b-discovery/baseline-copy-dryrun/RUN_INPUTS_dryrun.json", commit: "e143277", note: "kept as history; its protocol and runner hashes no longer match after addendum 1" },
    ...collect(),
    commands: ["ATT=attempt1 INPUTS_SHA=<sha256 of this file, from DECISIONS row dl> bash bench/g1b-discovery/scripts/baseline-dryrun-run.sh run", "same, stage convert, started only after the run stage record shows exit code 0", "same, stage mustreach, started only after the convert stage record shows exit code 0", "same, stage analyze, started only after the mustreach stage record shows exit code 0"],
    voidLapsKeptAsHistory: ["workspace attempt 1 (incomplete file closure, row dd)", "workspace attempt 2 and its preflight C7 attempt 1 (row dg)", "commit e143277 version of this inputs file"],
  };
  writeNew(a.inputs, JSON.stringify(doc, null, 2) + "\n");
  console.log(JSON.stringify({ written: a.inputs, sha256: sha(a.inputs) }));
  process.exit(0);
}
if (a.verify === undefined) throw new Error("use --write or --verify");
if (a["expect-sha"] === undefined || a.out === undefined) throw new Error("--verify needs --expect-sha and --out");
const stored = readJson(a.inputs), now = collect();
const items = [{ name: "inputs file sha256", expected: String(a["expect-sha"]), actual: sha(a.inputs) }];
const mine = Object.fromEntries(flat(now)), theirs = Object.fromEntries(flat(Object.fromEntries(Object.keys(now).map((k) => [k, stored[k]]))));
for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) items.push({ name: k, expected: theirs[k] ?? null, actual: mine[k] ?? null });
for (const i of items) i.ok = i.expected === i.actual;
const res = { checkedAtUtc: new Date().toISOString(), inputsFile: a.inputs, itemCount: items.length, differing: items.filter((i) => !i.ok).length, allEqual: items.every((i) => i.ok), items };
writeNew(a.out, JSON.stringify(res, null, 2) + "\n");
console.log(JSON.stringify({ out: a.out, itemCount: res.itemCount, differing: res.differing, allEqual: res.allEqual }));
process.exit(res.allEqual ? 0 : 1);
