import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  bestPerStep, bindJourneys, buildFlow, flowOf, impactOn, LEVELS_STRONGEST_FIRST, pathAt, search, stepImpacts,
  type EdgeType, type Graph, type GraphEdge, type Level,
} from "../src/index.js";
import { analyze, hopsOf, impacts, journey, materialize } from "./helpers/analyze.js";
import { bruteForce } from "./helpers/oracle.js";

const DEPTH = fileURLToPath(new URL("../../fixtures/depth", import.meta.url));
const S = (file: string, name: string): string => `sym:src/${file}#${name}`;

// ------------------------------------------------------------------------------------------------
// AC-23: the flow direction of every edge type (table 3.2.1), asserted on stored edges
// ------------------------------------------------------------------------------------------------
const stored = (type: EdgeType, confidence: Level): GraphEdge => ({
  id: `e:${type}:X>Y@f:1:1`, type, from: "X", to: "Y", confidence, reason: "r", evidence: [],
  provenance: { provider: "t", providerVersion: "0", method: "m" },
});

test("AC-23: flow direction and hop level per edge type", () => {
  const table: [EdgeType, Level, "against" | "along" | null, Level | null][] = [
    ["calls", "confirmed", "against", "confirmed"],
    ["calls", "unknown", "against", "unknown"],
    ["references", "strongly_supported", "against", "strongly_supported"],
    ["references_type", "strongly_supported", "against", "strongly_supported"],
    ["extends", "strongly_supported", "against", "strongly_supported"],
    ["implements_member", "unknown", "along", "unknown"],
    ["imports", "potential", "against", "potential"],
    ["declares", "confirmed", "along", "potential"],
    ["entrypoint", "confirmed", "against", "confirmed"],
    ["tests", "confirmed", "against", "confirmed"],
    ["tests", "potential", "against", "potential"],
    ["step_of", "confirmed", null, null],
  ];
  for (const [type, conf, dir, hop] of table) {
    const f = flowOf(stored(type, conf), () => 0);
    if (dir === null) { assert.equal(f, null, type); continue; }
    assert.ok(f, type);
    assert.equal(f.direction, dir, `${type} direction`);
    assert.equal(f.hop, hop, `${type} hop`);
    // against: flows from the stored `to` to the stored `from`; along: from `from` to `to`.
    assert.deepEqual([f.from, f.to], dir === "against" ? ["Y", "X"] : ["X", "Y"], `${type} endpoints`);
    assert.equal(f.id, `${stored(type, conf).id}#${dir}`);
  }
  // `implements_member` is never traversed against: nothing flows from the declared member to its implementations.
  const fl = flowOf(stored("implements_member", "unknown"), () => 3)!;
  assert.deepEqual([fl.from, fl.to, fl.dispatch], ["X", "Y", { declared: "Y", implementations: 3 }]);
});

test("AC-23: imports flow only from a module node, so a symbol change cannot cross an import", (t) => {
  const files = { "src/a.ts": "export function f(): number {\n  return 1;\n}\n", "src/b.ts": 'import { f } from "./a.js";\nexport function entry(): number {\n  return 1;\n}\n' };
  const { graph } = analyze(materialize(t, files));
  assert.equal(impacts(graph, [journey("j", { s: S("b.ts", "entry") })], [S("a.ts", "f")]).length, 0);
  assert.equal(impacts(graph, [journey("j", { s: S("b.ts", "entry") })], ["file:src/a.ts"]).length, 1);
});

// ------------------------------------------------------------------------------------------------
// AC-25 on the real engine
// ------------------------------------------------------------------------------------------------
test("AC-25(a) diamond: a confirmed path and an unknown path reach the same step; the step is confirmed", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export function leaf(): number {", "  return 1;", "}",
      "export interface Svc {", "  m(): number;", "}",
      "export class Impl implements Svc {", "  m(): number {", "    return leaf();", "  }", "}",
      "export function viaA(): number {", "  return leaf();", "}",
      "export function viaB(s: Svc): number {", "  return s.m();", "}",
      "export function entry(s: Svc): number {", "  return viaA() + viaB(s);", "}", "",
    ].join("\n"),
  }));
  const bound = bindJourneys(graph, [journey("j", { s: S("a.ts", "entry") })]);
  const flow = buildFlow(bound);
  const [i] = stepImpacts(bound, flow, [S("a.ts", "leaf")], 12);
  assert.ok(i);
  assert.equal(i.level, "confirmed");
  assert.equal(i.distance, 2);
  assert.ok(i.flow!.every((f) => f.hop === "confirmed"), "the unknown path is not reported");
  const res = search(flow, S("a.ts", "leaf"));
  assert.equal(res.level.get(S("a.ts", "viaB")), "unknown", "the node only reachable through dispatch stays unknown");
  assert.equal(res.level.get(S("a.ts", "viaA")), "confirmed");
});

test("AC-25(b) bottleneck distance: X is strongly_supported at distance 2, not 4", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export function c(): number {", "  return 1;", "}",
      "export function m1(): number {", "  return c();", "}",
      "export function m2(): number {", "  return m1();", "}",
      "export function P(): number {", "  const keep = c;", "  void keep;", "  return m2();", "}",
      "export function X(): () => number {", "  return P;", "}", "",
    ].join("\n"),
  }));
  const bound = bindJourneys(graph, [journey("j", { p: S("a.ts", "P"), x: S("a.ts", "X") })]);
  const got = stepImpacts(bound, buildFlow(bound), [S("a.ts", "c")], 12);
  const byStep = Object.fromEntries(got.map((g) => [g.step, `${g.level}/${g.distance}`]));
  assert.deepEqual(byStep, { "step:j/p": "confirmed/3", "step:j/x": "strongly_supported/2" });
  const x = got.find((g) => g.step === "step:j/x")!;
  assert.deepEqual(hopsOf(x), ["references:against", "references:against", "entrypoint:against"]);
});

test("AC-25(c) cycles terminate and the result does not depend on edge order", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export function leaf(): number {", "  return 1;", "}",
      "export function ping(n: number): number {", "  return n <= 0 ? 0 : pong(n - 1);", "}",
      "export function pong(n: number): number {", "  return n <= 0 ? leaf() : ping(n - 1);", "}", "",
    ].join("\n"),
  }));
  const bound = bindJourneys(graph, [journey("j", { s: S("a.ts", "ping"), t: S("a.ts", "pong") })]);
  const base = JSON.stringify(stepImpacts(bound, buildFlow(bound), [S("a.ts", "leaf")], 12));
  for (let seed = 1; seed <= 20; seed++) {
    assert.equal(JSON.stringify(stepImpacts(bound, buildFlow(bound, { shuffleSeed: seed }), [S("a.ts", "leaf")], 12)), base, `seed ${seed}`);
  }
  assert.match(base, /"distance":2/);
});

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

test("AC-25(d) brute force: 6000 random graphs, engine equals exhaustive simple-path enumeration", () => {
  const types: [EdgeType, Level][] = [
    ["calls", "confirmed"], ["calls", "unknown"], ["references", "strongly_supported"], ["references", "unknown"],
    ["references_type", "strongly_supported"], ["extends", "strongly_supported"], ["implements_member", "unknown"],
    ["imports", "potential"], ["declares", "confirmed"], ["entrypoint", "confirmed"], ["tests", "confirmed"], ["tests", "potential"],
  ];
  const rnd = lcg(20240607);
  let checked = 0;
  for (let g = 0; g < 6000; g++) {
    const n = 2 + Math.floor(rnd() * 7);
    const m = Math.floor(rnd() * 17);
    const edges: GraphEdge[] = [];
    for (let k = 0; k < m; k++) {
      const [type, conf] = types[Math.floor(rnd() * types.length)]!;
      const from = `n${Math.floor(rnd() * n)}`, to = `n${Math.floor(rnd() * n)}`;
      edges.push({ ...stored(type, conf), id: `e:${type}:${from}>${to}@f:${k}:1`, from, to });
    }
    const graph = { schemaVersion: "0.1", meta: { tool: "impactgraph", toolVersion: "0", typescriptVersion: "0" }, nodes: [], edges, unresolved: [], stats: { callSites: { resolved: 0, declaredMember: 0, ambiguous: 0, external: 0, internal: 0, unresolved: {} } } } as Graph;
    const flow = buildFlow(graph);
    const res = search(flow, "n0");
    const want = bruteForce(flow, "n0");
    assert.deepEqual([...res.level.keys()].sort(), [...want.keys()].sort(), `graph ${g}: reachable set`);
    for (const [node, w] of want) {
      const li = LEVELS_STRONGEST_FIRST.indexOf(res.level.get(node)!);
      assert.equal(res.level.get(node), w.level, `graph ${g} node ${node} level`);
      assert.equal(res.dist[li]!.get(node), w.distance, `graph ${g} node ${node} distance`);
      // A path that crosses implements_member is never reported stronger than unknown.
      if (node !== "n0" && pathAt(res, node, li).some((f) => f.edge.startsWith("e:implements_member:"))) {
        assert.equal(res.level.get(node), "unknown", `graph ${g} node ${node}`);
      }
      checked++;
    }
  }
  assert.ok(checked > 10000);
});

// ------------------------------------------------------------------------------------------------
// AC-26: maxDepth is a reporting limit
// ------------------------------------------------------------------------------------------------
test("AC-26 fixtures/depth: truncation keeps the global level and distance, never no-evidence", () => {
  const { graph } = analyze(DEPTH);
  const bound = bindJourneys(graph, [journey("d", { S: S("depth.ts", "S"), T: S("depth.ts", "T") }, "high")]);
  const flow = buildFlow(bound);
  const changed = [S("depth.ts", "c")];
  const at3 = Object.fromEntries(stepImpacts(bound, flow, changed, 3).map((i) => [i.step, i]));
  const s = at3["step:d/S"]!;
  assert.deepEqual([s.level, s.distance, s.truncated, s.flow, s.flowOmittedReason], ["confirmed", 5, true, null, "distance-exceeds-maxDepth"]);
  assert.ok(s.bestWithinLimit);
  assert.deepEqual([s.bestWithinLimit.level, s.bestWithinLimit.distance], ["strongly_supported", 2]);
  assert.deepEqual(s.bestWithinLimit.flow.map((f) => `${f.edge.split(":")[1]}:${f.direction}`), ["references:against", "references:against", "entrypoint:against"]);
  const t = at3["step:d/T"]!;
  assert.ok(t, "a step beyond the limit is never reported as no-evidence");
  assert.deepEqual([t.level, t.distance, t.truncated, t.flow, t.bestWithinLimit], ["confirmed", 5, true, null, null]);
  // Counting uses the global level.
  assert.equal(bestPerStep(stepImpacts(bound, flow, changed, 3)).get("step:d/S")!.level, "confirmed");
  // maxDepth 12: the full path is shown.
  const at12 = Object.fromEntries(stepImpacts(bound, flow, changed, 12).map((i) => [i.step, i]));
  assert.equal(at12["step:d/S"]!.truncated, false);
  assert.equal(at12["step:d/S"]!.flow!.length, 6);
  assert.equal(at12["step:d/S"]!.bestWithinLimit, null);
  // The global level and distance do not depend on maxDepth at all.
  for (const d of [0, 1, 2, 3, 4, 5, 6, 12, 100]) {
    const r = stepImpacts(bound, flow, changed, d);
    assert.deepEqual(r.map((i) => [i.step, i.level, i.distance]), [["step:d/S", "confirmed", 5], ["step:d/T", "confirmed", 5]], `maxDepth ${d}`);
  }
  // explain ignores maxDepth: the whole path is always derivable.
  const full = impactOn(search(flow, changed[0]!), "step:d/S", Number.POSITIVE_INFINITY, 1)!;
  assert.equal(full.flow!.length, 6);
});
