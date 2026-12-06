import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { AnalysisError, buildIndex, codeLines, globToRegExp, loadProject, matchesAny } from "../src/index.js";

const FIXTURE = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));

const TSCONFIG = JSON.stringify({
  compilerOptions: { target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", lib: ["ES2022"], types: [], strict: true, noEmit: true },
  include: ["src/**/*.ts", "src/**/*.tsx", "test/**/*.ts"],
}, null, 2);

function tempProject(t: test.TestContext, files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-proj-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "tsconfig.json"), TSCONFIG);
  for (const [p, c] of Object.entries(files)) {
    const full = join(dir, p);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, c);
  }
  return dir;
}

function idsOf(root: string, file: string): string[] {
  const idx = buildIndex(loadProject({ root }));
  const fi = idx.byFile.get(file);
  assert.ok(fi, `file ${file} not indexed`);
  return fi.symbols.map((s) => s.id);
}

test("fixtures/shop: exact symbol ids for representative files", () => {
  const idx = buildIndex(loadProject({ root: FIXTURE }));
  const ids = (f: string) => idx.byFile.get(f)!.symbols.map((s) => s.id);
  assert.deepEqual(ids("src/util/money.ts"), ["sym:src/util/money.ts#roundCurrency"]);
  assert.deepEqual(ids("src/pricing/pricing-service.ts"), [
    "sym:src/pricing/pricing-service.ts#PricingService",
    "sym:src/pricing/pricing-service.ts#PricingService.calculate",
    "sym:src/pricing/pricing-service.ts#PricingService.constructor",
    "sym:src/pricing/pricing-service.ts#PricingService.taxRate",
  ]);
  assert.deepEqual(ids("src/payment/payment-gateway.ts"), [
    "sym:src/payment/payment-gateway.ts#PaymentGateway",
    "sym:src/payment/payment-gateway.ts#PaymentGateway.charge",
  ]);
  assert.deepEqual(ids("src/events.ts"), [
    "sym:src/events.ts#emitConfirm", "sym:src/events.ts#listeners", "sym:src/events.ts#onConfirm",
  ]);
  assert.deepEqual(ids("src/registry.ts"), ["sym:src/registry.ts#registry", "sym:src/registry.ts#services"]);
  assert.deepEqual(ids("src/order/order-service.ts"), [
    "sym:src/order/order-service.ts#OrderService",
    "sym:src/order/order-service.ts#OrderService.confirm",
    "sym:src/order/order-service.ts#handlers",
  ]);
  const kind = (id: string) => idx.byId.get(id)!.kind;
  assert.equal(kind("sym:src/util/money.ts#roundCurrency"), "function");
  assert.equal(kind("sym:src/pricing/pricing-service.ts#PricingService"), "class");
  assert.equal(kind("sym:src/pricing/pricing-service.ts#PricingService.calculate"), "method");
  assert.equal(kind("sym:src/pricing/pricing-service.ts#PricingService.taxRate"), "variable");
  assert.equal(kind("sym:src/payment/payment-gateway.ts#PaymentGateway"), "interface");
  assert.equal(kind("sym:src/cart/cart-item.ts#CartItem.sku"), "variable");
});

test("fixtures/shop: a symbol range matches the declaration exactly", () => {
  const idx = buildIndex(loadProject({ root: FIXTURE }));
  const sym = idx.byId.get("sym:src/pricing/pricing-service.ts#PricingService.calculate")!;
  const lines = readFileSync(join(FIXTURE, "src/pricing/pricing-service.ts"), "utf8").split("\n");
  const startLine = lines.findIndex((l) => l.startsWith("  calculate(")) + 1;
  const endLine = lines.findIndex((l, i) => i >= startLine && l === "  }") + 1;
  assert.deepEqual(sym.range, { start: { line: startLine, col: 3 }, end: { line: endLine, col: 4 } });
});

test("fixtures/shop: invariants (unique sorted ids, POSIX relative paths, roles, no externals)", () => {
  const project = loadProject({ root: FIXTURE });
  const idx = buildIndex(project);
  const all = [...idx.byId.keys()];
  assert.equal(new Set(all).size, all.length);
  for (const f of idx.files) {
    assert.ok(!f.path.includes("\\") && !f.path.startsWith("/") && !f.path.includes("node_modules"), f.path);
    const ids = f.symbols.map((s) => s.id);
    assert.deepEqual(ids, [...ids].sort());
    assert.equal(f.role, f.path.startsWith("test/") ? "test" : "source", f.path);
    for (const s of f.symbols) {
      const { start, end } = s.range;
      assert.ok(start.line < end.line || (start.line === end.line && start.col < end.col), s.id);
      assert.equal(s.role, f.role);
    }
  }
  assert.ok(!idx.byFile.has("test/globals.d.ts"), "declaration files are not analyzed");
  assert.ok(idx.byFile.has("test/checkout.e2e.test.ts"));
  assert.equal(project.typescriptVersion.split(".")[0], "6");
});

test("edge cases: overloads collapse, merged interfaces get ~2, static and instance names, accessors, namespaces, destructuring", (t) => {
  const root = tempProject(t, {
    "src/edge.ts": [
      "export function over(a: string): string;",
      "export function over(a: number): number;",
      "export function over(a: unknown): unknown {",
      "  return a;",
      "}",
      "",
      "export interface Merge {",
      "  a: string;",
      "}",
      "export interface Merge {",
      "  b: number;",
      "}",
      "",
      "export const arrow = (x: number): number => x + 1;",
      "export const plain = 5;",
      "export const one = 1, two = 2;",
      "export const { d1, d2 } = { d1: 1, d2: 2 };",
      "",
      "export enum Color {",
      "  Red,",
      "  Green = 2,",
      "}",
      "",
      "export class K {",
      "  static make(): K { return new K(); }",
      "  make(): number { return 1; }",
      "  get v(): number { return 1; }",
      "  set v(x: number) {}",
      "  [Symbol.iterator]() {}",
      "  #secret = 1;",
      "}",
      "",
      "namespace NS {",
      "  export function inner(): void {}",
      "}",
      "",
    ].join("\n"),
  });
  const want = [
    "Color", "Color.Green", "Color.Red",
    "K", "K.#secret", "K.[Symbol.iterator]", "K.make", "K.make~2", "K.v",
    "Merge", "Merge.a", "Merge.b", "Merge~2",
    "arrow", "one", "over", "plain", "two",
  ].map((n) => `sym:src/edge.ts#${n}`).sort();
  assert.deepEqual(idsOf(root, "src/edge.ts"), want);

  const idx = buildIndex(loadProject({ root }));
  const over = idx.byId.get("sym:src/edge.ts#over")!;
  assert.equal(over.range.start.line, 1, "overload signatures are part of the one symbol");
  assert.equal(over.range.end.line, 5);
  assert.equal(idx.byId.get("sym:src/edge.ts#arrow")!.kind, "function");
  assert.equal(idx.byId.get("sym:src/edge.ts#plain")!.kind, "variable");
  assert.equal(idx.byId.get("sym:src/edge.ts#Merge.b")!.parent, "sym:src/edge.ts#Merge~2", "member attaches to its own declaration");
  assert.equal(idx.byId.get("sym:src/edge.ts#Merge.a")!.shapeMember, true);
  assert.equal(idx.byId.get("sym:src/edge.ts#K.make")!.range.start.line, 25);
});

test("default exports are named `default`", (t) => {
  const root = tempProject(t, {
    "src/f.ts": "export default function () {}\n",
    "src/c.ts": "export default class {\n  run() {}\n}\n",
    "src/v.ts": "export default 5;\n",
  });
  assert.deepEqual(idsOf(root, "src/f.ts"), ["sym:src/f.ts#default"]);
  assert.deepEqual(idsOf(root, "src/c.ts"), ["sym:src/c.ts#default", "sym:src/c.ts#default.run"]);
  assert.deepEqual(idsOf(root, "src/v.ts"), ["sym:src/v.ts#default"]);
});

test("loadProject reports tsconfig problems as TSCONFIG errors", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-bad-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  assert.throws(() => loadProject({ root: dir }), (e: unknown) => e instanceof AnalysisError && e.code === "TSCONFIG" && e.exitCode === 3 && /not found/.test(e.message));
  writeFileSync(join(dir, "tsconfig.json"), "{ not json");
  assert.throws(() => loadProject({ root: dir }), (e: unknown) => e instanceof AnalysisError && e.code === "TSCONFIG");
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ compilerOptions: { target: "NOT_A_TARGET" } }));
  assert.throws(() => loadProject({ root: dir }), (e: unknown) => e instanceof AnalysisError && e.code === "TSCONFIG");
});

test("test file roles follow configurable patterns", (t) => {
  const root = tempProject(t, { "src/a.ts": "export const a = 1;\n", "src/a.check.ts": "export const b = 1;\n" });
  const def = loadProject({ root });
  assert.deepEqual(def.files.map((f) => [f.path, f.role]), [["src/a.check.ts", "source"], ["src/a.ts", "source"]]);
  const custom = loadProject({ root, testPatterns: ["**/*.check.ts"] });
  assert.deepEqual(custom.files.map((f) => [f.path, f.role]), [["src/a.check.ts", "test"], ["src/a.ts", "source"]]);
  const re = globToRegExp("**/*.test.ts");
  assert.ok(matchesAny("a.test.ts", [re]) && matchesAny("x/y/a.test.ts", [re]) && !matchesAny("a.test.tsx", [re]));
});

test("codeLines: comments and blanks are trivia, strings and templates are code", () => {
  const text = [
    "// comment",
    "/* block",
    "   continues */",
    "",
    "const a = 1; // trailing",
    'const s = "// not a comment";',
    "const t = `multi",
    "line`;",
  ].join("\n");
  assert.deepEqual([...codeLines(text, "a.ts")].sort((x, y) => x - y), [5, 6, 7, 8]);
});

test("codeLines treats JSDoc blocks as comments", () => {
  const text = ["/**", " * Docs for f.", " * @param a first", " */", "export function f(a: number) {}", ""].join("\n");
  assert.deepEqual([...codeLines(text, "a.ts")], [5]);
});

test("codeLines handles JSX text containing an apostrophe", () => {
  const text = ["const x = (", "  <div>", "    it's text", "  </div>", ");", "// done"].join("\n");
  const lines = codeLines(text, "a.tsx");
  for (const l of [1, 2, 3, 4, 5]) assert.ok(lines.has(l), `line ${l}`);
  assert.ok(!lines.has(6));
});

test("cpSync of the fixture keeps it loadable from a copy (location independent)", (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-copy-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(FIXTURE, dir, { recursive: true });
  const a = buildIndex(loadProject({ root: FIXTURE })).files.map((f) => f.path);
  const b = buildIndex(loadProject({ root: dir })).files.map((f) => f.path);
  assert.deepEqual(a, b);
});
