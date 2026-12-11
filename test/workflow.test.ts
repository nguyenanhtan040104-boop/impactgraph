import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { TestRepo } from "./helpers/repo.js";

const EXAMPLE = fileURLToPath(new URL("../../examples/shop", import.meta.url));
const BIN = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));

function cli(dir: string, ...args: string[]): { status: number | null; out: string; err: string } {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

function exampleRepo(t: test.TestContext): TestRepo {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(EXAMPLE, r.dir, { recursive: true });
  r.commitAll("main: shop example");
  return r;
}

function edit(r: TestRepo, file: string, from: string, to: string): void {
  const text = r.read(file);
  assert.ok(text.includes(from), `"${from}" not found in ${file}`);
  r.write(file, text.replace(from, to));
}

/**
 * The CLI workflow from setup to a failing check, run on examples/shop in a temporary git repository. These steps are
 * the ones the CLI offers; the "nine steps of the original brief" (MVP_SPEC, definition of done) are not recorded in
 * the repository, so this test does not claim to be that list.
 */
test("pull-request scenario: validate, analyze a PR branch, fail the check, re-render, explain; a comment-only PR passes", (t) => {
  const r = exampleRepo(t);

  // 1. init in a project that already has its configuration creates nothing and says what it skipped.
  const init = cli(r.dir, "init");
  assert.equal(init.status, 0);
  assert.match(init.out, /skipped \.impactgraph\/config\.yml/);
  assert.match(init.out, /created \.impactgraph\/journeys\/example\.yml/);
  r.remove(".impactgraph/journeys/example.yml");

  // 2. the declared journeys validate.
  const v = cli(r.dir, "journey", "validate");
  assert.equal(v.status, 0, v.err);
  assert.match(v.out, /2 journey files valid/);

  // 3. a pull request branch changes roundCurrency.
  r.git("checkout", "-q", "-b", "feature/precision");
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  r.commitAll("raise precision");

  // 4. the check the sample workflow runs fails with exit 1, and says why.
  const hit = cli(r.dir, "analyze", "--base", "main", "--head", "HEAD", "--fail-on", "confirmed");
  assert.equal(hit.status, 1, hit.err);
  assert.match(hit.out, /head [0-9a-f]{7} \(commit\)/);
  assert.match(hit.out, /checkout \/ calculate_total {3}CONFIRMED {3}journey criticality: high/);
  assert.match(hit.out, /roundCurrency <- PricingService\.calculate {3}call at src\/pricing\/pricing-service\.ts:\d+/);
  assert.match(hit.out, /TESTS TO RUN FIRST\n {2}1 {2}test\/pricing\.test\.ts/);
  assert.doesNotMatch(hit.out, /Analyzed uncommitted changes/);
  assert.match(hit.err, /journey impacts? at or above confirmed/);

  // 5. the three outputs exist and the rendering of the saved report is identical.
  for (const f of ["graph.json", "report.json", "report.html"]) assert.ok(existsSync(join(r.dir, ".impactgraph/out", f)), f);
  assert.equal(cli(r.dir, "report").out, hit.out);

  // 6. a reviewer asks why: explain gives the chain with file and line.
  const why = cli(r.dir, "explain", "step:checkout/calculate_total");
  assert.equal(why.status, 0, why.err);
  assert.match(why.out, /confirmed, distance 1, from roundCurrency/);
  assert.match(why.out, /src\/pricing\/pricing-service\.ts:\d+ \(call-site\)/);

  // 7. the same run, without --fail-on, passes; the lower journey is untouched.
  const soft = cli(r.dir, "analyze", "--base", "main", "--head", "HEAD");
  assert.equal(soft.status, 0);
  assert.match(soft.out, /reports \/ render_receipt {3}NO EVIDENCE/);

  // 8. a pull request that only edits comments passes the same check.
  r.git("checkout", "-q", "main");
  r.git("checkout", "-q", "-b", "feature/comment");
  edit(r, "src/pricing/pricing-service.ts", "    return roundCurrency(", "    // rounds to cents\n\n    return roundCurrency(");
  r.commitAll("comment");
  const quiet = cli(r.dir, "analyze", "--base", "main", "--head", "HEAD", "--fail-on", "potential");
  assert.equal(quiet.status, 0, quiet.err);
  assert.match(quiet.out, /Cosmetic only/);

  // 9. the generated output directory is not part of the next snapshot: a clean branch stays a commit.
  const again = JSON.parse(readFileSync(join(r.dir, ".impactgraph/out/report.json"), "utf8")) as { snapshot: { kind: string } };
  assert.equal(again.snapshot.kind, "commit");
});

test("the sample workflow runs the same command as the test and fails on confirmed", () => {
  const wf = readFileSync(join(EXAMPLE, ".github/workflows/impactgraph.yml"), "utf8");
  assert.match(wf, /on: pull_request/);
  assert.match(wf, /fetch-depth: 0/);
  // It installs the published package at a pinned version, with no placeholder left to fill in.
  assert.match(wf, /npm ci/);
  assert.match(wf, /npm install --no-save impactgraph@\d+\.\d+\.\d+\n/);
  assert.doesNotMatch(wf, /IMPACTGRAPH_SOURCE/);
  assert.match(wf, /npx impactgraph journey validate/);
  assert.match(wf, /npx impactgraph analyze --base origin\/\$\{\{ github\.base_ref \}\} --head HEAD --fail-on confirmed/);
});

test("examples/shop declares exactly the journeys of the specification: checkout (high, four steps) and reports (low, one step)", (t) => {
  const r = exampleRepo(t);
  const j = cli(r.dir, "journey", "validate");
  assert.equal(j.status, 0, j.err);
  const checkout = r.read(".impactgraph/journeys/checkout.yml");
  assert.match(checkout, /criticality: high/);
  assert.equal((checkout.match(/- name:/g) ?? []).length, 4);
  const reports = r.read(".impactgraph/journeys/reports.yml");
  assert.match(reports, /criticality: low/);
  assert.equal((reports.match(/- name:/g) ?? []).length, 1);
});
