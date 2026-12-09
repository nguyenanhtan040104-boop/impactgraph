import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { TestRepo } from "./helpers/repo.js";
import { validate, type Schema } from "./helpers/jsonschema.js";
import { runAnalyze } from "../src/index.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const DEPTH = fileURLToPath(new URL("../../fixtures/depth", import.meta.url));
const SCHEMA = JSON.parse(readFileSync(fileURLToPath(new URL("../../schemas/graph.schema.json", import.meta.url)), "utf8")) as Schema;

const check = (g: unknown): string[] => validate(SCHEMA, g, "$", SCHEMA);

const CHECKOUT = "version: 1\njourney: checkout\ncriticality: high\nsteps:\n  - name: calculate_total\n    entrypoint: PricingService.calculate\n  - name: process_payment\n    entrypoint: PaymentService.charge\n    file: src/payment/payment-service.ts\n";

/** The graph.json file `analyze` writes, parsed from disk. */
function analyzed(t: test.TestContext, project: string, files: Record<string, string> = {}): { json: unknown; text: string } {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(project, r.dir, { recursive: true });
  for (const [p, c] of Object.entries(files)) r.write(p, c);
  const base = r.commitAll("base");
  r.write("src/touch.ts", "export const touched = 1;\n");
  runAnalyze(r.dir, { cwd: r.dir, baseRef: base });
  const text = readFileSync(join(r.dir, ".impactgraph/out/graph.json"), "utf8");
  return { json: JSON.parse(text) as unknown, text };
}

test("graph.json of fixtures/shop with journeys, tests, mocks and unresolved sites validates", (t) => {
  const { json } = analyzed(t, SHOP, { ".impactgraph/journeys/checkout.yml": CHECKOUT });
  const g = json as { nodes: { kind: string; mocks?: string[] }[]; edges: { type: string }[]; unresolved: { reason: string }[]; snapshot: unknown };
  for (const k of ["function", "method", "class", "interface", "module", "step", "journey", "test"]) assert.ok(g.nodes.some((n) => n.kind === k), `fixture should cover node kind ${k}`);
  for (const k of ["declares", "calls", "references", "references_type", "implements_member", "imports", "tests", "entrypoint", "step_of"]) assert.ok(g.edges.some((e) => e.type === k), `fixture should cover edge type ${k}`);
  assert.ok(g.nodes.some((n) => n.mocks && n.mocks.length > 0));
  assert.ok(g.unresolved.length > 0);
  assert.ok(g.snapshot !== null && g.snapshot !== undefined);
  assert.deepEqual(check(json), []);
});

test("graph.json of fixtures/depth validates, and a project with no journeys has no step or journey nodes", (t) => {
  const { json } = analyzed(t, DEPTH);
  const g = json as { nodes: { kind: string }[] };
  assert.ok(!g.nodes.some((n) => n.kind === "step" || n.kind === "journey"));
  assert.deepEqual(check(json), []);
});

test("every unresolved reason and a journey criticality validate", (t) => {
  const src = [
    "export function dyn(name: string, o: any, h: Record<string, () => void>): void {",
    "  o.call();", "  h[name]();", "  eval(name);", "  void import(name);", "}", "",
  ].join("\n");
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  r.write("tsconfig.json", JSON.stringify({ compilerOptions: { target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", strict: true, noEmit: true, types: [], lib: ["ES2022"] }, include: ["src/**/*.ts"] }));
  r.write("src/a.ts", src);
  r.write(".impactgraph/journeys/j.yml", "version: 1\njourney: j\ncriticality: medium\nsteps:\n  - name: s\n    entrypoint: dyn\n");
  const base = r.commitAll("base");
  r.write("src/b.ts", "export const b = 1;\n");
  runAnalyze(r.dir, { cwd: r.dir, baseRef: base });
  const g = JSON.parse(readFileSync(join(r.dir, ".impactgraph/out/graph.json"), "utf8")) as { unresolved: { reason: string }[]; nodes: { kind: string; criticality?: string }[] };
  const reasons = new Set(g.unresolved.map((u) => u.reason));
  for (const k of ["any-typed-call", "computed-member-call", "eval-like", "dynamic-import"]) assert.ok(reasons.has(k), `missing reason ${k}: ${[...reasons].join(",")}`);
  assert.equal(g.nodes.find((n) => n.kind === "journey")!.criticality, "medium");
  assert.deepEqual(check(g), []);
});

test("sorted arrays and stable ids: nodes, edges and unresolved are in id order (MVP_SPEC 3.6)", (t) => {
  const { json } = analyzed(t, SHOP, { ".impactgraph/journeys/checkout.yml": CHECKOUT });
  const g = json as { nodes: { id: string }[]; edges: { id: string }[]; unresolved: { id: string }[] };
  for (const list of [g.nodes, g.edges, g.unresolved]) {
    const ids = list.map((x) => x.id);
    assert.deepEqual(ids, [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  }
});

test("drift is caught: extra key, bad edge type, empty evidence, bad hash, unknown reason, step id on a module, missing counter", (t) => {
  const { json } = analyzed(t, SHOP, { ".impactgraph/journeys/checkout.yml": CHECKOUT });
  type G = { nodes: Record<string, unknown>[]; edges: { evidence: unknown[]; [k: string]: unknown }[]; unresolved: Record<string, unknown>[]; stats: { callSites: Record<string, unknown> }; [k: string]: unknown };
  const clone = (): G => JSON.parse(JSON.stringify(json)) as G;
  const bad: [string, (g: G) => void][] = [
    ["extra top-level key", (g) => { g["extra"] = 1; }],
    ["bad edge type", (g) => { g.edges[0]!["type"] = "depends"; }],
    ["edge without evidence", (g) => { g.edges[0]!.evidence = []; }],
    ["bad evidence hash", (g) => { (g.edges[0]!.evidence[0] as Record<string, unknown>)["excerptSha256"] = "abc"; }],
    ["bad confidence", (g) => { g.edges[0]!["confidence"] = "certain"; }],
    ["unknown unresolved reason", (g) => { g.unresolved[0]!["reason"] = "magic"; }],
    ["module with a step id", (g) => { g.nodes.find((n) => n["kind"] === "module")!["id"] = "step:x/y"; }],
    ["test node with role source", (g) => { g.nodes.find((n) => n["kind"] === "test")!["role"] = "source"; }],
    ["missing call-site counter", (g) => { delete g.stats.callSites["resolved"]; }],
    ["bad criticality", (g) => { g.nodes.find((n) => n["kind"] === "journey")!["criticality"] = "urgent"; }],
  ];
  assert.deepEqual(check(clone()), []);
  for (const [name, mutate] of bad) {
    const g = clone();
    mutate(g);
    assert.ok(check(g).length > 0, `schema accepted: ${name}`);
  }
});
