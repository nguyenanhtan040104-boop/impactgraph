import test from "node:test";
import assert from "node:assert/strict";
import { AnalysisError, bindJourneys, buildFlow, completenessOf, stepImpacts } from "../src/index.js";
import { analyze, journey, materialize } from "./helpers/analyze.js";

const S = (file: string, name: string): string => `sym:src/${file}#${name}`;

// ---- P0: require() -------------------------------------------------------------------------------
const REQ = "declare function require(id: string): any;\n";

test("require('./x') with a literal project path creates an imports edge, like a static import", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/mailer.ts": "export function send(): void {}\n",
    "src/a.ts": REQ + 'const m = require("./mailer.js");\nexport function entry(): void {\n  m.send();\n}\n',
  }));
  const imp = graph.edges.filter((e) => e.type === "imports");
  assert.deepEqual(imp.map((e) => [e.from, e.to, e.confidence, e.reason]), [["file:src/a.ts", "file:src/mailer.ts", "potential", "module-level-change"]]);
  assert.equal(imp[0]!.evidence[0]!.excerpt, '"./mailer.js"');
  // A module-level change in the required file reaches the requirer, weakly.
  const b = bindJourneys(graph, [journey("j", { s: S("a.ts", "entry") })]);
  const got = stepImpacts(b, buildFlow(b), ["file:src/mailer.ts"], 12);
  assert.deepEqual(got.map((i) => [i.level, i.weakEvidence]), [["potential", ["module-level-change"]]]);
});

test("require() that cannot be resolved is an explicit unresolved site, counted in completeness; a dynamic argument is dynamic-import", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": REQ + 'export function entry(name: string): void {\n  require("./missing.js");\n  require(name);\n}\n',
  }));
  assert.deepEqual(graph.unresolved.map((u) => u.reason).sort(), ["dynamic-import", "unresolved-symbol"]);
  assert.deepEqual(graph.edges.filter((e) => e.type === "imports"), []);
  const c = completenessOf(graph, S("a.ts", "entry"));
  assert.deepEqual(c.byReason, { "dynamic-import": 1, "unresolved-symbol": 1 });
});

test("require of a module outside the project makes neither an edge nor a site", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/ext.d.ts": "export declare const x: number;\n",
    "src/a.ts": REQ + 'export function entry(): void {\n  require("./ext.js");\n}\n',
  }));
  assert.deepEqual(graph.edges.filter((e) => e.type === "imports"), []);
  assert.deepEqual(graph.unresolved, []);
});

// ---- P1: function-valued properties ------------------------------------------------------------------
const PROP = [
  "export class Svc {",
  "  handler = (): number => 1;",
  "  readonly fixed = (): number => 2;",
  "  swap(): void {",
  "    this.handler = (): number => 3;",
  "  }",
  "  run(): number {",
  "    return this.handler() + this.fixed();",
  "  }",
  "}", "",
].join("\n");

test("a mutable function-valued property is a dynamic-callee site; a readonly one is an ordinary call", (t) => {
  const { graph } = analyze(materialize(t, { "src/a.ts": PROP }));
  const calls = graph.edges.filter((e) => e.type === "calls");
  assert.deepEqual(calls.map((e) => [e.to, e.confidence]), [[S("a.ts", "Svc.fixed"), "confirmed"]], "only the readonly property is a call target");
  assert.deepEqual(graph.unresolved.map((u) => [u.reason, u.enclosing]), [["dynamic-callee", S("a.ts", "Svc.run")]]);
  assert.equal(graph.stats.callSites.unresolved["dynamic-callee"], 1);
});

test("negative: changing the initial value of a reassigned property gives no confirmed path to its caller", (t) => {
  const { graph } = analyze(materialize(t, { "src/a.ts": PROP }));
  const b = bindJourneys(graph, [journey("j", { s: S("a.ts", "Svc.run") })]);
  const got = stepImpacts(b, buildFlow(b), [S("a.ts", "Svc.handler")], 12);
  assert.ok(got.every((i) => i.level !== "confirmed"), "never confirmed through a mutable property");
});

// ---- P1: owner-symbol attribution --------------------------------------------------------------------
test("a call to an object-literal method is an owner-symbol attribution, labelled as such in reason and evidence", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export const registry = {", "  get(): string {", '    return "v";', "  },", "  put(): void {},", "};",
      "export function entry(): string {", "  registry.put();", "  return registry.get();", "}", "",
    ].join("\n"),
  }));
  const calls = graph.edges.filter((e) => e.type === "calls");
  assert.equal(calls.length, 2, "one edge per call site");
  for (const e of calls) {
    assert.equal(e.to, S("a.ts", "registry"), "both methods map to the owner, not to a method symbol");
    assert.equal(e.reason, "owner-symbol-attribution");
    assert.match(e.evidence[0]!.note!, /owner-symbol attribution.*not to the exact method/);
  }
  const refs = graph.edges.filter((e) => e.type === "references" && e.to === S("a.ts", "registry"));
  assert.ok(refs.length >= 1);
});

// ---- round 2: shadowed require, readonly reassignment, limit validation --------------------------------
test("require: only the global or ambient loader is a module loader; shadowing declarations are ordinary calls", (t) => {
  const shadow = analyze(materialize(t, {
    "src/m.ts": "export function f(): void {}\n",
    "src/fn.ts": 'import { f } from "./m.js";\nfunction require(v: string): string {\n  return v;\n}\nexport function entry(): string {\n  f();\n  return require("./m.js");\n}\n',
    "src/param.ts": 'export function entry(require: (v: string) => string): string {\n  return require("./m.js");\n}\n',
    "src/local.ts": 'export function entry(): string {\n  const require = (v: string): string => v;\n  return require("./m.js");\n}\n',
  })).graph;
  assert.deepEqual(shadow.edges.filter((e) => e.type === "imports").map((e) => e.from), ["file:src/fn.ts"], "only the static import in fn.ts; no edge from the shadowed require calls");
  const calls = shadow.edges.filter((e) => e.type === "calls" && e.from === S("fn.ts", "entry")).map((e) => e.to);
  assert.deepEqual(calls.sort(), [S("fn.ts", "require"), S("m.ts", "f")], "a local function named require is an ordinary call");
  assert.deepEqual(shadow.unresolved.map((u) => [u.enclosing, u.reason]), [[S("param.ts", "entry"), "dynamic-callee"]],
    "a parameter named require is a dynamic callee; a const arrow named require is a local call");
  const real = analyze(materialize(t, {
    "src/m.ts": "export function f(): void {}\n",
    "src/a.ts": REQ + 'export function entry(): void {\n  require("./m.js");\n}\n',
  })).graph;
  assert.deepEqual(real.edges.filter((e) => e.type === "imports").map((e) => [e.from, e.to]), [["file:src/a.ts", "file:src/m.ts"]]);
  const undeclared = analyze(materialize(t, {
    "src/m.ts": "export function f(): void {}\n",
    "src/a.ts": 'export function entry(): void {\n  require("./m.js");\n}\n',
  }), { allowErrors: true }).graph;
  assert.deepEqual(undeclared.edges.filter((e) => e.type === "imports").map((e) => e.to), ["file:src/m.ts"], "global require without a declaration still counts");
});

test("a readonly function property that its own class assigns in the constructor is not a call target", (t) => {
  const { graph } = analyze(materialize(t, {
    "src/a.ts": [
      "export class Svc {", "  readonly fixed = (): number => 1;", "  readonly swapped = (): number => 2;",
      "  constructor() {", "    this.swapped = (): number => 3;", "  }",
      "  run(): number {", "    return this.fixed() + this.swapped();", "  }", "}", "",
    ].join("\n"),
  }));
  assert.deepEqual(graph.edges.filter((e) => e.type === "calls").map((e) => e.to), [S("a.ts", "Svc.fixed")]);
  assert.deepEqual(graph.unresolved.map((u) => u.reason), ["dynamic-callee"]);
});

test("completenessOf rejects a limit that is not a positive safe integer", (t) => {
  const { graph } = analyze(materialize(t, { "src/a.ts": "export function f(): void {}\n" }));
  for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => completenessOf(graph, S("a.ts", "f"), bad), (e: unknown) => e instanceof AnalysisError && e.code === "USAGE", String(bad));
  }
  assert.equal(completenessOf(graph, S("a.ts", "f"), 1).reachableSymbols, 1);
  assert.equal(completenessOf(graph, S("a.ts", "f"), Number.MAX_SAFE_INTEGER).truncated, false);
});
