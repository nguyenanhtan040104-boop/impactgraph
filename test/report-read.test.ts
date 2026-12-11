import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TestRepo } from "./helpers/repo.js";
import { AnalysisError, readGraphBeside, readReport, runAnalyze } from "../src/index.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const bin = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));
const CHECKOUT = "version: 1\njourney: checkout\ncriticality: high\nsteps:\n  - name: calculate_total\n    entrypoint: PricingService.calculate\n";

/** A real report.json and graph.json written by `analyze`, plus a folder for edited copies. */
function written(t: test.TestContext): { dir: string; report: string; graph: string; copies: string } {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(SHOP, r.dir, { recursive: true });
  r.write(".impactgraph/journeys/checkout.yml", CHECKOUT);
  const base = r.commitAll("base");
  r.write("src/util/money.ts", r.read("src/util/money.ts").replace("Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000"));
  runAnalyze(r.dir, { cwd: r.dir, baseRef: base });
  const out = join(r.dir, ".impactgraph/out");
  const copies = join(r.dir, "copies");
  mkdirSync(copies);
  return { dir: r.dir, report: join(out, "report.json"), graph: join(out, "graph.json"), copies };
}

const json = (p: string): Record<string, unknown> => JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>;

/** Write an edited report (and the graph beside it) into the copies folder; returns the report path. */
function copy(w: ReturnType<typeof written>, name: string, edit: (r: Record<string, unknown>) => void, graph?: (g: Record<string, unknown>) => void): string {
  const sub = join(w.copies, name);
  mkdirSync(sub);
  const r = json(w.report);
  edit(r);
  writeFileSync(join(sub, "report.json"), JSON.stringify(r));
  const g = json(w.graph);
  graph?.(g);
  writeFileSync(join(sub, "graph.json"), JSON.stringify(g));
  return join(sub, "report.json");
}

function usageError(fn: () => unknown, match: RegExp): void {
  assert.throws(fn, (e: unknown) => e instanceof AnalysisError && e.code === "USAGE" && match.test(e.message), `expected a USAGE error matching ${match}`);
}

test("readReport and readGraphBeside accept what analyze wrote", (t) => {
  const w = written(t);
  const report = readReport(w.report);
  assert.ok(report.journeyImpacts.length > 0);
  assert.ok(readGraphBeside(w.report, report).nodes.length > 0);
});

test("readReport rejects JSON that is not an object, a wrong schema version and a report with missing or wrong parts", (t) => {
  const w = written(t);
  for (const [name, text] of [["null", "null"], ["array", "[]"], ["string", "\"x\""], ["empty", "{}"]] as const) {
    const p = join(w.copies, `${name}.json`);
    writeFileSync(p, text);
    usageError(() => readReport(p), /not an ImpactGraph report of schema 0.1/);
  }
  usageError(() => readReport(copy(w, "missing", (r) => { delete r["changes"]; })), /does not match the report schema/);
  usageError(() => readReport(copy(w, "level", (r) => { (r["journeyImpacts"] as Array<Record<string, unknown>>)[0]!["level"] = "bogus"; })), /does not match the report schema/);
  usageError(() => readReport(copy(w, "type", (r) => { r["summary"] = "none"; })), /does not match the report schema/);
  usageError(() => readReport(copy(w, "extra", (r) => { r["surprise"] = 1; })), /does not match the report schema/);
});

test("readGraphBeside accepts only a plain file name for the graph", (t) => {
  const w = written(t);
  const names = ["../graph.json", "..\\graph.json", "sub/graph.json", "sub\\graph.json", "/etc/passwd", "C:\\x\\graph.json", "C:graph.json", "", ".", "..", "graph\u0000.json"];
  for (const name of names) {
    const p = copy(w, `n${names.indexOf(name)}`, (r) => { r["graph"] = name; });
    const report = json(p) as unknown as Parameters<typeof readGraphBeside>[1];
    usageError(() => readGraphBeside(p, report), /not a plain file name/);
  }
  const p = copy(w, "number", (r) => { r["graph"] = 7; });
  usageError(() => readGraphBeside(p, json(p) as unknown as Parameters<typeof readGraphBeside>[1]), /not a plain file name/);
});

test("readGraphBeside rejects a graph with missing or wrong parts, and a missing graph file", (t) => {
  const w = written(t);
  const bad: Array<[string, (g: Record<string, unknown>) => void]> = [
    ["no-nodes", (g) => { delete g["nodes"]; }],
    ["nodes-not-array", (g) => { g["nodes"] = {}; }],
    ["node-without-id", (g) => { (g["nodes"] as unknown[])[0] = { kind: "function" }; }],
    ["edge-without-from", (g) => { const e = g["edges"] as Array<Record<string, unknown>>; delete e[0]!["from"]; }],
    ["wrong-version", (g) => { g["schemaVersion"] = "9"; }],
  ];
  for (const [name, edit] of bad) {
    const p = copy(w, name, () => undefined, edit);
    usageError(() => readGraphBeside(p, readReport(p)), /does not match the graph schema/);
  }
  const lonely = copy(w, "lonely", () => undefined);
  writeFileSync(join(lonely, "..", "graph.json"), "not json");
  usageError(() => readGraphBeside(lonely, readReport(lonely)), /cannot read/);
});

test("explain on an edited report exits 2 with a one-line error and no stack trace", (t) => {
  const w = written(t);
  const escaping = copy(w, "escape", (r) => { r["graph"] = "../graph.json"; });
  const a = spawnSync(process.execPath, [bin, "explain", "x", "--from", escaping], { encoding: "utf8" });
  assert.equal(a.status, 2);
  assert.match(a.stderr, /error\[USAGE\] .*not a plain file name/);
  assert.doesNotMatch(a.stderr, /\n\s+at /);
  const broken = copy(w, "broken", (r) => { delete r["tests"]; });
  const b = spawnSync(process.execPath, [bin, "report", "--from", broken], { encoding: "utf8" });
  assert.equal(b.status, 2);
  assert.match(b.stderr, /error\[USAGE\] .*does not match the report schema/);
});

test("an unexpected error exits 4 with one line; --debug adds the stack trace", (t) => {
  const w = written(t);
  // Writing the output to a path that is a directory fails with a Node error that ImpactGraph does not anticipate.
  const plain = spawnSync(process.execPath, [bin, "report", "--from", w.report, "--out", w.copies], { encoding: "utf8" });
  assert.equal(plain.status, 4);
  assert.match(plain.stderr, /error\[INTERNAL\] unexpected error: /);
  assert.match(plain.stderr, /--debug/);
  assert.doesNotMatch(plain.stderr, /\n\s+at /);
  const debug = spawnSync(process.execPath, [bin, "report", "--from", w.report, "--out", w.copies, "--debug"], { encoding: "utf8" });
  assert.equal(debug.status, 4);
  assert.match(debug.stderr, /\n\s+at /);
});

test("--debug is accepted with commands that succeed and does not change their output", () => {
  const a = spawnSync(process.execPath, [bin, "--version"], { encoding: "utf8" });
  const b = spawnSync(process.execPath, [bin, "--version", "--debug"], { encoding: "utf8" });
  assert.equal(b.status, 0);
  assert.equal(b.stdout, a.stdout);
});
