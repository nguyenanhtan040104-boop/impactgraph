import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildFlow, canonicalJson, edgeId, extractGraph, GraphBuilder, normalizeText, search, sha256Hex,
  type Graph, type GraphEdge,
} from "../src/index.js";
import { analyze, materialize, type Analyzed } from "./helpers/analyze.js";
import { CASES } from "./fixtures/flow-cases.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const LEVELS = ["confirmed", "strongly_supported", "potential", "unknown"];

function textAt(root: string, file: string, r: GraphEdge["evidence"][number]["range"]): string {
  const lines = normalizeText(readFileSync(join(root, file), "utf8")).split("\n");
  const offset = (p: { line: number; col: number }): number => {
    let o = 0;
    for (let i = 0; i < p.line - 1; i++) o += lines[i]!.length + 1;
    return o + p.col - 1;
  };
  return normalizeText(readFileSync(join(root, file), "utf8")).slice(offset(r.start), offset(r.end));
}

function allProjects(t: test.TestContext): Analyzed[] {
  return [analyze(SHOP), ...Object.values(CASES).map((c) => analyze(materialize(t, c.files)))];
}

// ------------------------------------------------------------------------------------------------
// AC-14: evidence and provenance on every edge
// ------------------------------------------------------------------------------------------------
test("AC-14: every edge, site and node has evidence or provenance, and each excerpt equals the source at its range", (t) => {
  let edges = 0;
  for (const a of allProjects(t)) {
    for (const e of a.graph.edges) {
      edges++;
      assert.ok(e.evidence.length >= 1, e.id);
      assert.ok(LEVELS.includes(e.confidence), e.id);
      assert.ok(e.provenance.provider && e.provenance.providerVersion && e.provenance.method, e.id);
      for (const ev of e.evidence) {
        assert.ok(ev.file && ev.range.start.line >= 1 && ev.range.start.col >= 1, e.id);
        const src = textAt(a.root, ev.file, ev.range);
        assert.equal(ev.excerpt, src.length > 200 ? src.slice(0, 200) : src, `${e.id} excerpt`);
        assert.equal(ev.excerptSha256, sha256Hex(src), `${e.id} hash`);
      }
    }
    for (const u of a.graph.unresolved) {
      assert.ok(u.evidence.length >= 1 && u.provenance.provider, u.id);
      for (const ev of u.evidence) assert.equal(ev.excerpt, textAt(a.root, ev.file, ev.range).slice(0, 200), u.id);
    }
    for (const n of a.graph.nodes) assert.ok(n.provenance.provider, n.id);
    const ids = a.graph.edges.map((e) => e.id);
    assert.deepEqual(ids, [...ids].sort(), "edges sorted by id");
    assert.equal(new Set(ids).size, ids.length);
  }
  assert.ok(edges > 200, `checked ${edges} edges`);
});

test("AC-27: an edge id equals the id recomputed from its type, endpoints and primary location, and the location is the right token", (t) => {
  for (const a of allProjects(t)) {
    for (const e of a.graph.edges) {
      const prefix = `e:${e.type}:${e.from}>${e.to}@`;
      assert.ok(e.id.startsWith(prefix), e.id);
      const m = /^(.*):(\d+):(\d+)$/.exec(e.id.slice(prefix.length));
      assert.ok(m, e.id);
      const [, file, line, col] = m;
      assert.equal(e.id, edgeId(e.type, e.from, e.to, file!, Number(line), Number(col)));
      // The primary location lies inside one of the edge's own evidence ranges.
      const inside = e.evidence.some((ev) => ev.file === file
        && (ev.range.start.line < Number(line) || (ev.range.start.line === Number(line) && ev.range.start.col <= Number(col)))
        && (ev.range.end.line > Number(line) || (ev.range.end.line === Number(line) && ev.range.end.col >= Number(col))));
      assert.ok(inside, `${e.id}: location inside evidence`);
      if (e.type === "calls" || e.type === "references" || e.type === "references_type" || e.type === "extends") {
        const word = /^[A-Za-z_$][\w$]*/.exec(textAt(a.root, file!, { start: { line: Number(line), col: Number(col) }, end: { line: Number(line), col: Number(col) + 64 } }))?.[0];
        const simple = e.to.slice(e.to.indexOf("#") + 1).replace(/~\d+$/, "").split(".").pop()!;
        if (simple !== "constructor" && !e.to.startsWith("file:")) {
          const container = e.evidence[0]!.note?.includes("attributed");
          if (!container) assert.equal(word, simple, `${e.id}: the primary location is the callee or referenced name`);
        }
      }
    }
  }
});

// ------------------------------------------------------------------------------------------------
// AC-27: shuffled extraction
// ------------------------------------------------------------------------------------------------
test("AC-27: 25 shuffle seeds give byte-identical graphs on fixtures/shop and every flow fixture", (t) => {
  for (const a of allProjects(t)) {
    const base = canonicalJson(a.graph);
    for (let seed = 1; seed <= 25; seed++) {
      assert.equal(canonicalJson(extractGraph(a.project, a.index, { testShuffleSeed: seed })), base, `seed ${seed}`);
    }
    const start = a.graph.nodes.find((n) => n.kind !== "module")?.id ?? a.graph.nodes[0]!.id;
    const r0 = search(buildFlow(a.graph), start);
    for (let seed = 1; seed <= 25; seed++) {
      const r = search(buildFlow(a.graph, { shuffleSeed: seed }), start);
      assert.deepEqual([...r.level], [...r0.level]);
      assert.deepEqual(r.dist.map((d) => [...d]), r0.dist.map((d) => [...d]));
      assert.deepEqual(r.pred.map((d) => [...d].map(([k, v]) => [k, v.id])), r0.pred.map((d) => [...d].map(([k, v]) => [k, v.id])));
    }
  }
});

test("AC-27: two extractions of one relationship are one edge with merged evidence; conflicting levels are rejected", () => {
  const b = new GraphBuilder();
  const ev = (line: number) => ({ kind: "call-site" as const, file: "a.ts", range: { start: { line, col: 1 }, end: { line, col: 2 } }, excerpt: "x", excerptSha256: sha256Hex("x") });
  const id = edgeId("calls", "sym:a#f", "sym:a#g", "a.ts", 3, 1);
  const base = { id, type: "calls" as const, from: "sym:a#f", to: "sym:a#g", confidence: "confirmed" as const, reason: "resolved-single-declaration", method: "m" };
  b.addEdge({ ...base, evidence: ev(9) });
  b.addEdge({ ...base, evidence: ev(3) });
  const g = b.finish("0");
  assert.equal(g.edges.length, 1);
  assert.deepEqual(g.edges[0]!.evidence.map((e) => e.range.start.line), [3, 9], "merged and sorted");
  assert.throws(() => b.addEdge({ ...base, confidence: "unknown", evidence: ev(3) }), /different level or reason/);
});

test("AC-12 (graph part): a CRLF checkout of the same tree gives a byte-identical graph", (t) => {
  const lf = materialize(t, {});
  cpSync(SHOP, lf, { recursive: true });
  const crlf = materialize(t, {});
  cpSync(SHOP, crlf, { recursive: true });
  const walk = (d: string): void => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".ts")) writeFileSync(p, readFileSync(p, "utf8").replace(/\r?\n/g, "\r\n"));
    }
  };
  walk(crlf);
  const a = canonicalJson(analyze(lf).graph);
  const b = canonicalJson(analyze(crlf).graph);
  assert.equal(a, b);
  assert.ok(!a.includes("\r"), "no carriage return reaches the output");
  assert.ok(!/[A-Za-z]:\\|\/Users\/|\/tmp\//.test(a), "no absolute path in the output");
});

// ------------------------------------------------------------------------------------------------
// AC-20: unresolved sites, no edge, no exception
// ------------------------------------------------------------------------------------------------
test("AC-20: any-typed, eval, new Function, computed, dynamic callee, dynamic import and unresolved symbol are sites, not edges", (t) => {
  const root = materialize(t, {
    "src/a.ts": [
      "declare const anyThing: any;",
      "export function a(): void {", "  anyThing.go();", "}",
      "export function b(code: string): void {", "  eval(code);", "}",
      "export function c(o: Record<string, () => void>, k: string): void {", "  o[k]();", "}",
      "export function d(cb: () => void): void {", "  cb();", "}",
      "export async function e(p: string): Promise<unknown> {", "  return import(p);", "}",
      "export function f(): unknown {", '  return new Function("return 1");', "}",
      'import { nope } from "./missing.js";',
      "export function g(): void {", "  nope();", "}", "",
    ].join("\n"),
  });
  const { graph } = analyze(root, { allowErrors: true });
  const bySite = Object.fromEntries(graph.unresolved.map((u) => [u.enclosing.split("#")[1], u.reason]));
  assert.deepEqual(bySite, {
    a: "any-typed-call", b: "eval-like", c: "computed-member-call", d: "dynamic-callee", e: "dynamic-import", f: "eval-like", g: "unresolved-symbol",
  });
  assert.deepEqual(graph.edges.filter((e) => e.type === "calls"), [], "an unresolved site never becomes an edge");
  assert.deepEqual(graph.stats.callSites.unresolved, {
    "any-typed-call": 1, "computed-member-call": 1, "dynamic-callee": 1, "dynamic-import": 1, "eval-like": 2, "unresolved-symbol": 1,
  });
  for (const u of graph.unresolved) assert.match(u.id, /^u:[a-z-]+:src\/a\.ts@\d+:\d+$/);
});

test("call-site statistics classify every call exactly once", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export interface Svc {", "  run(): void;", "}",
      "export function one(): void {}",
      "export function nested(): void {", "  function inner(): void {}", "  inner();", "}",
      "export function caller(s: Svc): void {", "  one();", "  s.run();", "  [1].push(2);", "}", "",
    ].join("\n"),
  }));
  assert.deepEqual(graph.stats.callSites, { resolved: 1, declaredMember: 1, ambiguous: 0, external: 1, internal: 1, unresolved: {} });
});

test("graph.json shape: sorted nodes, a module node per file, declares edges, sorted keys, LF only", (t) => {
  const a = analyze(materialize(t, CASES["calls-direct"]!.files));
  const g: Graph = a.graph;
  assert.deepEqual(g.nodes.map((n) => n.id), [
    "file:src/a.ts", "file:src/b.ts", "sym:src/a.ts#leaf", "sym:src/b.ts#entry",
  ]);
  assert.deepEqual(g.edges.filter((e) => e.type === "declares").map((e) => [e.from, e.to]), [
    ["file:src/a.ts", "sym:src/a.ts#leaf"], ["file:src/b.ts", "sym:src/b.ts#entry"],
  ]);
  const json = canonicalJson(g);
  assert.ok(json.endsWith("}\n") && !json.includes("\r"));
  assert.equal(canonicalJson(JSON.parse(json)), json, "canonical form is stable under a round trip");
});
