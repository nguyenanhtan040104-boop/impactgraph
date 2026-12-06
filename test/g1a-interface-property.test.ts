import test from "node:test";
import assert from "node:assert/strict";
import { bindJourneys, buildFlow, stepImpacts } from "../src/index.js";
import { analyze, journey, materialize } from "./helpers/analyze.js";

// G1a revision r2 (owner-approved P-A, DECISIONS item s): a call to a function-valued property declared directly in an
// interface, with exactly one declaration and a callable type, is class H like an interface method signature.

const S = (file: string, name: string): string => `sym:src/${file}#${name}`;
const unresolved = (g: { unresolved: { reason: string; enclosing: string }[] }): [string, string][] =>
  g.unresolved.map((u) => [u.reason, u.enclosing.split("#")[1]!]);

const IFACE = [
  "export interface Algebra {",
  "  method(a: number): number;",
  "  readonly ro: (a: number) => number;",
  "  mutable: (a: number) => number;",
  "}",
  "export function useMethod(F: Algebra): number { return F.method(1); }",
  "export function useReadonly(F: Algebra): number { return F.ro(1); }",
  "export function useMutable(F: Algebra): number { return F.mutable(1); }", "",
].join("\n");

test("method signature, readonly property and mutable property of an interface are all class H with the same edge shape", (t) => {
  const { graph } = analyze(materialize(t, { "src/a.ts": IFACE }));
  const calls = graph.edges.filter((e) => e.type === "calls");
  assert.deepEqual(calls.map((e) => [e.from.split("#")[1], e.to.split("#")[1], e.confidence, e.reason]).sort(), [
    ["useMethod", "Algebra.method", "confirmed", "resolved-single-declaration"],
    ["useMutable", "Algebra.mutable", "confirmed", "resolved-single-declaration"],
    ["useReadonly", "Algebra.ro", "confirmed", "resolved-single-declaration"],
  ]);
  for (const e of calls) assert.match(e.evidence[0]!.note ?? "", /declared member of an interface or abstract class/, "no claim about the implementation");
  assert.deepEqual(graph.unresolved, []);
  assert.equal(graph.stats.callSites.declaredMember, 3);
  assert.equal(graph.stats.callSites.resolved, 0);
});

test("a property typed by a type alias of a function is callable, so it is H", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": "type Fn = (a: number) => number;\nexport interface I { f: Fn }\nexport function use(i: I): number { return i.f(1); }\n",
  }));
  assert.equal(graph.stats.callSites.declaredMember, 1);
  assert.deepEqual(graph.unresolved, []);
});

test("multiple candidate declarations stay dynamic-callee: merged interface, union receiver", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export interface M { f: (a: number) => number }",
      "export interface M { f: (a: number) => number }",
      "export function viaMerged(m: M): number { return m.f(1); }",
      "interface A { g: (a: number) => number }",
      "interface B { g: (a: number) => number }",
      "export function viaUnion(x: A | B): number { return x.g(1); }", "",
    ].join("\n"),
  }));
  assert.deepEqual(unresolved(graph).sort(), [["dynamic-callee", "viaMerged"], ["dynamic-callee", "viaUnion"]]);
  assert.equal(graph.stats.callSites.declaredMember, 0);
});

test("the rule is not generalized: object literal, type literal, class property, abstract property and optional property stay dynamic-callee", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export function objectLiteral(): number { const o = { f: (a: number): number => a }; return o.f(1); }",
      "export function typeLiteral(o: { f: (a: number) => number }): number { return o.f(1); }",
      "export class C { f = (a: number): number => a; run(): number { return this.f(1); } }",
      "export abstract class Ab { abstract f: (a: number) => number; run(): number { return this.f(1); } }",
      "export interface Opt { f?: (a: number) => number }",
      "export function optional(o: Opt): number | undefined { return o.f?.(1); }", "",
    ].join("\n"),
  }));
  assert.deepEqual(unresolved(graph).sort(), [
    ["dynamic-callee", "Ab.run"], ["dynamic-callee", "C.run"], ["dynamic-callee", "objectLiteral"],
    ["dynamic-callee", "optional"], ["dynamic-callee", "typeLiteral"],
  ]);
  assert.equal(graph.stats.callSites.declaredMember, 0);
  assert.deepEqual(graph.edges.filter((e) => e.type === "calls"), []);
});

test("unresolved and any-typed receivers are never H", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      'import { Missing } from "./missing.js";',
      "declare const anyVal: any;",
      "export function viaAny(): void { anyVal.f(1); }",
      "export function viaBroken(m: Missing): void { m.f(1); }", "",
    ].join("\n"),
  }), { allowErrors: true });
  assert.deepEqual(unresolved(graph).sort(), [["any-typed-call", "viaAny"], ["any-typed-call", "viaBroken"]]);
  assert.equal(graph.stats.callSites.declaredMember, 0);
  assert.deepEqual(graph.edges.filter((e) => e.type === "calls"), []);
});

test("an interface property of a generic instantiation resolves to the one declaration", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": "export interface Alt<F> { readonly alt: (a: F) => F }\nexport function use<F>(x: Alt<F>, v: F): F { return x.alt(v); }\n",
  }));
  assert.deepEqual(graph.edges.filter((e) => e.type === "calls").map((e) => e.to), [S("a.ts", "Alt.alt")]);
  assert.equal(graph.stats.callSites.declaredMember, 1);
});

test("H is a declared member, not an implementation: a change to the property reaches the caller, a change to an object-literal implementer does not", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export interface Svc { readonly run: (a: number) => number }",
      "export function entry(s: Svc): number { return s.run(1); }",
      "export const impl: Svc = { run: (a: number): number => a + 1 };", "",
    ].join("\n"),
  }));
  const b = bindJourneys(graph, [journey("j", { s: S("a.ts", "entry") })]);
  const flow = buildFlow(b);
  const viaProperty = stepImpacts(b, flow, [S("a.ts", "Svc.run")], 12);
  assert.deepEqual(viaProperty.map((i) => i.level), ["confirmed"]);
  const viaImpl = stepImpacts(b, flow, [S("a.ts", "impl")], 12);
  assert.ok(viaImpl.every((i) => i.level !== "confirmed"), "no claim that the implementer is linked to the caller (documented limitation)");
});
