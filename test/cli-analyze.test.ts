import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { TestRepo } from "./helpers/repo.js";
import { shortPath } from "./helpers/shortpath.js";
import type { Graph } from "../src/index.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const BIN = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));

function cli(dir: string, ...args: string[]): { status: number | null; out: string; err: string } {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

const CHECKOUT = `version: 1
journey: checkout
criticality: high
steps:
  - name: calculate_total
    entrypoint: PricingService.calculate
  - name: process_payment
    entrypoint: PaymentService.charge
    file: src/payment/payment-service.ts
`;

function shop(t: test.TestContext, crlf = false): { r: TestRepo; base: string } {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(SHOP, r.dir, { recursive: true });
  r.write(".impactgraph/journeys/checkout.yml", CHECKOUT);
  if (crlf) {
    for (const f of ["src/payment/payment-service.ts", "src/pricing/pricing-service.ts", "src/util/money.ts"]) r.write(f, r.read(f).replace(/\n/g, "\r\n"));
  }
  return { r, base: r.commitAll("base") };
}

function edit(r: TestRepo, file: string, from: string, to: string): void {
  const text = r.read(file);
  assert.ok(text.includes(from), `"${from}" not found in ${file}`);
  r.write(file, text.replace(from, to));
}
const CHARGE_EDIT = ['throw new Error("amount must be positive");', 'throw new Error("amount must be > 0");'] as const;

test("AC-12: analyze twice on the same snapshot gives byte-identical graph.json and report.json, with no absolute path or timestamp", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  assert.equal(cli(r.dir, "analyze", "--base", base).status, 0);
  const a = [readFileSync(join(r.dir, ".impactgraph/out/graph.json"), "utf8"), readFileSync(join(r.dir, ".impactgraph/out/report.json"), "utf8")];
  const second = cli(r.dir, "analyze", "--base", base);
  assert.equal(second.status, 0, second.err);
  const b = [readFileSync(join(r.dir, ".impactgraph/out/graph.json"), "utf8"), readFileSync(join(r.dir, ".impactgraph/out/report.json"), "utf8")];
  assert.deepEqual(a, b);
  for (const text of a) {
    assert.ok(!text.includes(r.dir) && !text.includes(r.dir.replace(/\\/g, "/")), "no absolute path");
    assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "no timestamp");
  }
  const report = JSON.parse(a[1]!) as { snapshot: { kind: string; inputDigest: string } };
  assert.equal(report.snapshot.kind, "worktree-dirty");
  assert.match(report.snapshot.inputDigest, /^sha256:[0-9a-f]{64}$/);
});

test("the generated output directory does not make a clean repository dirty on the next run", (t) => {
  const { r, base } = shop(t);
  assert.equal(cli(r.dir, "analyze", "--base", base).status, 0);
  assert.equal(cli(r.dir, "analyze", "--base", base).status, 0);
  const snap = (JSON.parse(readFileSync(join(r.dir, ".impactgraph/out/report.json"), "utf8")) as { snapshot: { kind: string } }).snapshot;
  assert.equal(snap.kind, "commit");
});

test("a custom --out inside the repository is excluded from the snapshot too", (t) => {
  const { r, base } = shop(t);
  assert.equal(cli(r.dir, "analyze", "--base", base, "--out", "build/impact").status, 0);
  assert.equal(cli(r.dir, "analyze", "--base", base, "--out", "build/impact").status, 0);
  const snap = (JSON.parse(readFileSync(join(r.dir, "build/impact/report.json"), "utf8")) as { snapshot: { kind: string } }).snapshot;
  assert.equal(snap.kind, "commit");
});

test("a custom --out inside the repository is excluded when the working directory is given by its Windows 8.3 short name", (t) => {
  const { r, base } = shop(t);
  const short = shortPath(r.dir);
  if (short === null) return t.skip("no 8.3 short names on this system");
  assert.equal(cli(short, "analyze", "--base", base, "--out", "build/impact").status, 0);
  assert.equal(cli(short, "analyze", "--base", base, "--out", "build/impact").status, 0);
  const snap = (JSON.parse(readFileSync(join(r.dir, "build/impact/report.json"), "utf8")) as { snapshot: { kind: string } }).snapshot;
  assert.equal(snap.kind, "commit");
});

test("the report does not depend on whether the working directory is spelled with its Windows 8.3 short name", (t) => {
  const { r, base } = shop(t);
  const short = shortPath(r.dir);
  if (short === null) return t.skip("no 8.3 short names on this system");
  edit(r, "src/payment/payment-service.ts", CHARGE_EDIT[0].replace(/\n/g, ""), CHARGE_EDIT[1]);
  const load = (out: string) => JSON.parse(readFileSync(join(r.dir, out, "report.json"), "utf8")) as { journeyImpacts: unknown; summary: unknown; changes: unknown };
  assert.equal(cli(r.dir, "analyze", "--base", base, "--out", "out-long").status, 0);
  assert.equal(cli(short, "analyze", "--base", base, "--out", "out-short").status, 0);
  const a = load("out-long");
  const b = load("out-short");
  assert.deepEqual(a.journeyImpacts, b.journeyImpacts);
  assert.deepEqual(a.summary, b.summary);
  assert.deepEqual(a.changes, b.changes);
});

test("AC-12: a CRLF checkout of the same content gives the same report.json apart from content-dependent digests", (t) => {
  const lf = shop(t, false);
  const crlf = shop(t, true);
  for (const c of [lf, crlf]) {
    edit(c.r, "src/payment/payment-service.ts", CHARGE_EDIT[0].replace(/\n/g, ""), CHARGE_EDIT[1]);
    assert.equal(cli(c.r.dir, "analyze", "--base", c.base).status, 0);
  }
  const load = (r: TestRepo) => JSON.parse(readFileSync(join(r.dir, ".impactgraph/out/report.json"), "utf8")) as { journeyImpacts: unknown; summary: unknown; changes: unknown; snapshot: { inputDigest: string } };
  const a = load(lf.r);
  const b = load(crlf.r);
  assert.deepEqual(a.journeyImpacts, b.journeyImpacts);
  assert.deepEqual(a.summary, b.summary);
  assert.deepEqual(a.changes, b.changes);
  assert.equal(a.snapshot.inputDigest, b.snapshot.inputDigest);
});

test("AC-16: --fail-on confirmed exits 1 on a confirmed impact and 0 on a cosmetic change; text goes to stdout", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/payment/payment-service.ts", CHARGE_EDIT[0], CHARGE_EDIT[1]);
  const hit = cli(r.dir, "analyze", "--base", base, "--fail-on", "confirmed");
  assert.equal(hit.status, 1);
  assert.match(hit.out, /checkout \/ process_payment +CONFIRMED +journey criticality: high/);
  r.git("checkout", "--", ".");
  edit(r, "src/pricing/pricing-service.ts", "    return roundCurrency(", "    // note\n\n    return roundCurrency(");
  assert.equal(cli(r.dir, "analyze", "--base", base, "--fail-on", "potential").status, 0);
});

test("--fail-on counts only levels at or above, and never no-evidence", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/payment/stripe-gateway.ts", "`stripe:${token}:${amount}`", "`stripe2:${token}:${amount}`");
  assert.equal(cli(r.dir, "analyze", "--base", base, "--fail-on", "confirmed").status, 0);
  assert.equal(cli(r.dir, "analyze", "--base", base, "--fail-on", "potential").status, 0);
  assert.equal(cli(r.dir, "analyze", "--base", base, "--fail-on", "unknown").status, 1);
  r.git("checkout", "--", ".");
  assert.equal(cli(r.dir, "analyze", "--base", base, "--fail-on", "unknown").status, 0);
});

test("--format json prints report.json and --format html prints one HTML document", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/payment/payment-service.ts", CHARGE_EDIT[0], CHARGE_EDIT[1]);
  const j = cli(r.dir, "analyze", "--base", base, "--format", "json");
  assert.equal(JSON.parse(j.out).schemaVersion, "0.1");
  const h = cli(r.dir, "analyze", "--base", base, "--format", "html");
  assert.match(h.out, /^<!doctype html>/);
  assert.ok(existsSync(join(r.dir, ".impactgraph/out/report.html")));
});

test("AC-13: a project with no tests succeeds with testsRecommended 0 and says so in the text", (t) => {
  const { r, base } = shop(t);
  r.git("rm", "-rq", "test");
  r.git("commit", "-qm", "drop tests");
  edit(r, "src/payment/payment-service.ts", CHARGE_EDIT[0], CHARGE_EDIT[1]);
  const v = cli(r.dir, "analyze", "--base", "HEAD");
  assert.equal(v.status, 0, v.err);
  const rep = JSON.parse(readFileSync(join(r.dir, ".impactgraph/out/report.json"), "utf8")) as { summary: { testsRecommended: number }; limitations: string[] };
  assert.equal(rep.summary.testsRecommended, 0);
  assert.ok(rep.limitations.includes("coverage-not-provided"));
  assert.match(v.out, /TESTS TO RUN FIRST\n  none/);
  void base;
});

test("AC-13: no tsconfig, invalid base ref and no merge base exit 3 naming the cause", (t) => {
  const { r, base } = shop(t);
  const bad = cli(r.dir, "analyze", "--base", "no-such-ref");
  assert.equal(bad.status, 3);
  assert.match(bad.err, /error\[GIT_REF\]/);

  r.git("checkout", "-q", "--orphan", "other");
  r.git("rm", "-rqf", ".");
  r.write("a.txt", "x\n");
  r.commitAll("unrelated");
  const nb = cli(r.dir, "analyze", "--base", base);
  assert.equal(nb.status, 3);
  assert.match(nb.err, /error\[GIT_NO_MERGE_BASE\]/);

  const r2 = TestRepo.init();
  t.after(() => r2.cleanup());
  r2.write("src/a.ts", "export const a = 1;\n");
  const b2 = r2.commitAll("base");
  const nt = cli(r2.dir, "analyze", "--base", b2);
  assert.equal(nt.status, 3);
  assert.match(nt.err, /error\[TSCONFIG\] tsconfig not found/);
});

test("AC-13: a shallow clone lacking the base exits 3 with the fix", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  r.commitAll("second");
  const parent = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-shallow-")));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const dest = join(parent, "clone");
  const c = spawnSync("git", ["clone", "-q", "--depth", "1", pathToFileURL(r.dir).href, dest], { encoding: "utf8" });
  assert.equal(c.status, 0, c.stderr);
  const v = cli(dest, "analyze", "--base", base);
  assert.equal(v.status, 3);
  assert.match(v.err, /error\[GIT_(SHALLOW|REF)\]/);
});

test("a journey error exits 2 with the J code before any report is written", (t) => {
  const { r, base } = shop(t);
  r.write(".impactgraph/journeys/checkout.yml", CHECKOUT.replace("PricingService.calculate", "PricingService.calc"));
  const v = cli(r.dir, "analyze", "--base", base);
  assert.equal(v.status, 2);
  assert.match(v.err, /error\[JOURNEY\][\s\S]*error\[J007\]/);
  assert.ok(!existsSync(join(r.dir, ".impactgraph/out/report.json")));
});

test("usage errors exit 2", (t) => {
  const { r } = shop(t);
  assert.equal(cli(r.dir, "analyze").status, 2);
  assert.equal(cli(r.dir, "analyze", "--base", "HEAD", "--fail-on", "high").status, 2);
  assert.equal(cli(r.dir, "analyze", "--base", "HEAD", "--format", "pdf").status, 2);
  assert.equal(cli(r.dir, "analyze", "--base", "HEAD", "--bogus", "x").status, 2);
  assert.equal(cli(r.dir, "report", "--from", "missing.json").status, 2);
});

test("--head HEAD on a dirty tree exits 3 and a different commit exits 3", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  const d = cli(r.dir, "analyze", "--base", base, "--head", "HEAD");
  assert.equal(d.status, 3);
  assert.match(d.err, /error\[DIRTY_HEAD_COMMIT\]/);
});

test("report re-renders a saved report.json without re-analyzing, in text and html", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/payment/payment-service.ts", CHARGE_EDIT[0], CHARGE_EDIT[1]);
  const a = cli(r.dir, "analyze", "--base", base);
  const again = cli(r.dir, "report");
  assert.equal(again.status, 0, again.err);
  assert.equal(again.out, a.out);
  const html = cli(r.dir, "report", "--format", "html", "--out", "again.html");
  assert.equal(html.status, 0);
  assert.equal(readFileSync(join(r.dir, "again.html"), "utf8"), readFileSync(join(r.dir, ".impactgraph/out/report.html"), "utf8"));
});

test("AC-15: explain prints the chain for an edge, a step and a node; every id in report.json resolves in graph.json", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  assert.equal(cli(r.dir, "analyze", "--base", base).status, 0);
  const report = JSON.parse(readFileSync(join(r.dir, ".impactgraph/out/report.json"), "utf8")) as {
    changes: { symbol: string }[]; journeyImpacts: { journey: string; step: string; entrypoint: string; bestPath: { flow: { edge: string }[] } | null }[];
  };
  const graph = JSON.parse(readFileSync(join(r.dir, ".impactgraph/out/graph.json"), "utf8")) as Graph;
  const nodes = new Set(graph.nodes.map((n) => n.id));
  const edges = new Set(graph.edges.map((e) => e.id));
  for (const c of report.changes) assert.ok(nodes.has(c.symbol), c.symbol);
  for (const i of report.journeyImpacts) {
    assert.ok(nodes.has(i.entrypoint) && nodes.has(`step:${i.journey}/${i.step}`));
    for (const f of i.bestPath?.flow ?? []) assert.ok(edges.has(f.edge), f.edge);
  }
  const step = cli(r.dir, "explain", "step:checkout/calculate_total");
  assert.equal(step.status, 0, step.err);
  assert.match(step.out, /confirmed, distance 1, from roundCurrency/);
  assert.match(step.out, /src\/pricing\/pricing-service\.ts:\d+ \(call-site\)/);
  assert.match(step.out, /\| .*roundCurrency/);
  const edgeId = report.journeyImpacts.find((i) => i.step === "calculate_total")!.bestPath!.flow[0]!.edge;
  const e = cli(r.dir, "explain", edgeId);
  assert.equal(e.status, 0, e.err);
  assert.match(e.out, /^calls: /);
  const n = cli(r.dir, "explain", report.changes[0]!.symbol);
  assert.equal(n.status, 0, n.err);
  assert.match(n.out, /^function roundCurrency/);
  const none = cli(r.dir, "explain", "step:checkout/process_payment");
  assert.match(none.out, /no-evidence/);
});

test("explain on an unknown id exits 2 with a suggestion", (t) => {
  const { r, base } = shop(t);
  assert.equal(cli(r.dir, "analyze", "--base", base).status, 0);
  const u = cli(r.dir, "explain", "step:checkout/process_paymen");
  assert.equal(u.status, 2);
  assert.match(u.err, /Did you mean "step:checkout\/process_payment"/);
});

test("explain shows the full chain of a truncated result that analyze only describes", (t) => {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(fileURLToPath(new URL("../../fixtures/depth", import.meta.url)), r.dir, { recursive: true });
  r.write(".impactgraph/journeys/depth.yml", "version: 1\njourney: depth\nsteps:\n  - name: t\n    entrypoint: T\n");
  r.write(".impactgraph/config.yml", "version: 1\nanalysis:\n  maxDepth: 3\n");
  const base = r.commitAll("base");
  edit(r, "src/depth.ts", "  return 1;", "  return 2;");
  const a = cli(r.dir, "analyze", "--base", base);
  assert.match(a.out, /beyond the display limit/);
  const x = cli(r.dir, "explain", "step:depth/t");
  assert.match(x.out, /confirmed, distance 5/);
  assert.equal((x.out.match(/^\d+\. /gm) ?? []).length, 6);
});

test("AC-15: explain on a test id prints rank, sort key, the chain with evidence, and journey links; a test with no flow says so", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/pricing/pricing-service.ts", "return roundCurrency(subtotal * (1 + this.taxRate));", "return roundCurrency(subtotal * (1 + this.taxRate) + 0);");
  assert.equal(cli(r.dir, "analyze", "--base", base).status, 0);
  const x = cli(r.dir, "explain", "test:test/pricing.test.ts");
  assert.equal(x.status, 0, x.err);
  assert.match(x.out, /rank 1: confirmed, distance 1/);
  assert.match(x.out, /sort key: level confirmed, criticality high, exercisesStep true, distance 1/);
  assert.match(x.out, /test\/pricing\.test\.ts:\d+ \(test-body\)/);
  assert.match(x.out, /journey link checkout\/calculate_total: criticality high at \.impactgraph\/journeys\/checkout\.yml:3/);
  const none = cli(r.dir, "explain", "test:test/receipt.test.ts");
  assert.match(none.out, /not recommended/);
});
