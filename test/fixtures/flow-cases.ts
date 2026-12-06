import type { Level } from "../../src/index.js";

/**
 * Minimal projects, one per edge-type behavior (MVP_SPEC 3.2.3, AC-23, AC-28, AC-29). Each case names the changed
 * node(s), the symbol bound as the entrypoint of one journey step, and the expected result of the real extractor and
 * the real search. `expect: null` means the step must be `no-evidence`.
 */
export interface FlowCase {
  files: Record<string, string>;
  changed: string[];
  entry: string;
  expect: null | {
    level: Level;
    distance: number;
    /** `<edge type>:<direction>` per flow hop, entrypoint hop last. */
    hops: string[];
    weak?: string[];
    /** Hop reason expected on the first hop that has one of these (for example ambiguous-target). */
    reasons?: string[];
    /** Known implementations of the declared member crossed by an implements_member hop. */
    implementations?: number;
  };
  /** Which MVP_SPEC 3.2.3 fixture name this is, and whether it is positive or negative. */
  kind: "positive" | "negative";
}

const S = (file: string, name: string): string => `sym:src/${file}#${name}`;
const F = (file: string): string => `file:src/${file}`;
const END = "entrypoint:against";

const SVC = "export interface Svc {\n  run(): void;\n}\n";

export const CASES: Record<string, FlowCase> = {
  // ---- calls --------------------------------------------------------------------------------
  "calls-direct": {
    kind: "positive",
    files: {
      "src/a.ts": "export function leaf(): number {\n  return 1;\n}\n",
      "src/b.ts": 'import { leaf } from "./a.js";\nexport function entry(): number {\n  return leaf();\n}\n',
    },
    changed: [S("a.ts", "leaf")], entry: S("b.ts", "entry"),
    expect: { level: "confirmed", distance: 1, hops: ["calls:against", END] },
  },
  "calls-callee-not-caller": {
    kind: "negative",
    files: {
      "src/a.ts": "export function leaf(): number {\n  return 1;\n}\n",
      "src/b.ts": 'import { leaf } from "./a.js";\nexport function entry(): number {\n  return leaf();\n}\n',
      "src/c.ts": 'import { leaf } from "./a.js";\nexport function sibling(): number {\n  return leaf();\n}\n',
    },
    changed: [S("b.ts", "entry")], entry: S("c.ts", "sibling"),
    expect: null,
  },
  "calls-recursion": {
    kind: "positive",
    files: {
      "src/a.ts": "export function helper(): number {\n  return 1;\n}\nexport function rec(n: number): number {\n  return n <= 0 ? helper() : rec(n - 1);\n}\n",
    },
    changed: [S("a.ts", "helper")], entry: S("a.ts", "rec"),
    expect: { level: "confirmed", distance: 1, hops: ["calls:against", END] },
  },
  "calls-cycle": {
    kind: "positive",
    files: {
      "src/a.ts": [
        "export function leaf(): number {", "  return 1;", "}",
        "export function ping(n: number): number {", "  return n <= 0 ? 0 : pong(n - 1);", "}",
        "export function pong(n: number): number {", "  return n <= 0 ? leaf() : ping(n - 1);", "}", "",
      ].join("\n"),
    },
    changed: [S("a.ts", "leaf")], entry: S("a.ts", "ping"),
    expect: { level: "confirmed", distance: 2, hops: ["calls:against", "calls:against", END] },
  },
  // ---- references -----------------------------------------------------------------------------
  "references-callback": {
    kind: "positive",
    files: {
      "src/a.ts": "export function register(cb: () => void): void {\n  cb();\n}\nexport function handler(): void {}\n",
      "src/b.ts": 'import { register, handler } from "./a.js";\nexport function setup(): void {\n  register(handler);\n}\n',
    },
    changed: [S("a.ts", "handler")], entry: S("b.ts", "setup"),
    expect: { level: "strongly_supported", distance: 1, hops: ["references:against", END] },
  },
  "references-callback-invoker": {
    kind: "negative",
    files: {
      "src/a.ts": "export function register(cb: () => void): void {\n  cb();\n}\nexport function handler(): void {}\n",
      "src/b.ts": 'import { register, handler } from "./a.js";\nexport function setup(): void {\n  register(handler);\n}\n',
    },
    changed: [S("a.ts", "handler")], entry: S("a.ts", "register"),
    expect: null,
  },
  "references-import-specifier": {
    kind: "negative",
    files: {
      "src/a.ts": "export function handler(): void {}\n",
      "src/b.ts": 'import { handler } from "./a.js";\nexport function entry(): void {}\n',
    },
    changed: [S("a.ts", "handler")], entry: S("b.ts", "entry"),
    expect: null,
  },
  // ---- references_type --------------------------------------------------------------------------
  "types-signature": {
    kind: "positive",
    files: {
      "src/a.ts": "export interface Opts {\n  a: number;\n}\n",
      "src/b.ts": 'import type { Opts } from "./a.js";\nexport function entry(o: Opts): number {\n  return o.a;\n}\n',
    },
    changed: [S("a.ts", "Opts")], entry: S("b.ts", "entry"),
    expect: { level: "strongly_supported", distance: 1, hops: ["references_type:against", END] },
  },
  "types-implements-clause": {
    kind: "negative",
    files: {
      "src/a.ts": SVC,
      "src/b.ts": 'import type { Svc } from "./a.js";\nexport class Impl implements Svc {\n  run(): void {}\n}\n',
    },
    changed: [S("a.ts", "Svc"), S("a.ts", "Svc.run")], entry: S("b.ts", "Impl.run"),
    expect: null,
  },
  // ---- extends ------------------------------------------------------------------------------------
  "extends-base-change": {
    kind: "positive",
    files: {
      "src/a.ts": "export class Base {\n  m(): number {\n    return 1;\n  }\n}\n",
      "src/b.ts": 'import { Base } from "./a.js";\nexport class Derived extends Base {}\n',
    },
    changed: [S("a.ts", "Base")], entry: S("b.ts", "Derived"),
    expect: { level: "strongly_supported", distance: 1, hops: ["extends:against", END] },
  },
  "extends-derived-change": {
    kind: "negative",
    files: {
      "src/a.ts": "export class Base {\n  m(): number {\n    return 1;\n  }\n}\n",
      "src/b.ts": 'import { Base } from "./a.js";\nexport class Derived extends Base {}\n',
    },
    changed: [S("b.ts", "Derived")], entry: S("a.ts", "Base"),
    expect: null,
  },
  // ---- implements_member and dispatch -----------------------------------------------------------
  "dispatch-none": {
    kind: "positive",
    files: { "src/a.ts": SVC + "export function entry(s: Svc): void {\n  s.run();\n}\n" },
    changed: [S("a.ts", "Svc.run")], entry: S("a.ts", "entry"),
    expect: { level: "confirmed", distance: 1, hops: ["calls:against", END] },
  },
  "dispatch-single": {
    kind: "positive",
    files: { "src/a.ts": SVC + "export class Impl implements Svc {\n  run(): void {}\n}\nexport function entry(s: Svc): void {\n  s.run();\n}\n" },
    changed: [S("a.ts", "Impl.run")], entry: S("a.ts", "entry"),
    expect: { level: "unknown", distance: 2, hops: ["implements_member:along", "calls:against", END], implementations: 1 },
  },
  "dispatch-multiple": {
    kind: "positive",
    files: {
      "src/a.ts": SVC
        + "export class ImplA implements Svc {\n  run(): void {}\n}\nexport class ImplB implements Svc {\n  run(): void {}\n}\n"
        + "export function entry(s: Svc): void {\n  s.run();\n}\n",
    },
    changed: [S("a.ts", "ImplA.run")], entry: S("a.ts", "entry"),
    expect: { level: "unknown", distance: 2, hops: ["implements_member:along", "calls:against", END], implementations: 2 },
  },
  "dispatch-override": {
    kind: "positive",
    files: {
      "src/a.ts": "export class Base {\n  run(): void {}\n}\nexport class Child extends Base {\n  run(): void {}\n}\nexport function entry(b: Base): void {\n  b.run();\n}\n",
    },
    changed: [S("a.ts", "Child.run")], entry: S("a.ts", "entry"),
    expect: { level: "unknown", distance: 2, hops: ["implements_member:along", "calls:against", END], implementations: 1 },
  },
  "dispatch-sibling": {
    kind: "negative",
    files: {
      "src/a.ts": SVC
        + "export class ImplA implements Svc {\n  run(): void {}\n}\nexport class ImplB implements Svc {\n  run(): void {}\n}\n"
        + "export function entryB(): void {\n  new ImplB().run();\n}\n",
    },
    changed: [S("a.ts", "ImplA.run")], entry: S("a.ts", "entryB"),
    expect: null,
  },
  "dispatch-declared": {
    kind: "negative",
    files: { "src/a.ts": SVC + "export class Impl implements Svc {\n  run(): void {}\n}\n" },
    changed: [S("a.ts", "Svc.run"), S("a.ts", "Svc")], entry: S("a.ts", "Impl.run"),
    expect: null,
  },
  "ambiguous-union": {
    kind: "positive",
    files: {
      "src/a.ts": "export class A {\n  go(): void {}\n}\nexport class B {\n  go(): void {}\n}\nexport function entry(u: A | B): void {\n  u.go();\n}\n",
    },
    changed: [S("a.ts", "A.go")], entry: S("a.ts", "entry"),
    expect: { level: "unknown", distance: 1, hops: ["calls:against", END], reasons: ["ambiguous-target"] },
  },
  // ---- imports, declares, module-level changes (weak evidence, AC-28) ---------------------------
  "imports-module-change": {
    kind: "positive",
    files: {
      "src/a.ts": "export const x = 1;\n",
      "src/b.ts": 'import { x } from "./a.js";\nexport function entry(): number {\n  return x;\n}\n',
    },
    changed: [F("a.ts")], entry: S("b.ts", "entry"),
    // Two potential paths of equal length exist (module to its symbol `x`, then x to its user; or module to importer,
    // then importer to its symbol). The tie-break by flow-edge id picks the first, deterministically.
    expect: { level: "potential", distance: 2, hops: ["declares:along", "references:against", END], weak: ["module-level-change"] },
  },
  "imports-unused": {
    kind: "positive",
    files: {
      "src/a.ts": "export const x = 1;\n",
      "src/b.ts": 'import { x } from "./a.js";\nexport function entry(): number {\n  return 1;\n}\n',
    },
    changed: [F("a.ts")], entry: S("b.ts", "entry"),
    expect: { level: "potential", distance: 2, hops: ["imports:against", "declares:along", END], weak: ["module-level-change"] },
  },
  "imports-type-only": {
    kind: "negative",
    files: {
      "src/a.ts": "export type T = number;\n",
      "src/b.ts": 'import type { T } from "./a.js";\nexport function entry(): number {\n  return 1;\n}\n',
    },
    changed: [F("a.ts")], entry: S("b.ts", "entry"),
    expect: null,
  },
  "imports-barrel": {
    kind: "positive",
    files: {
      "src/a.ts": "export const a = 1;\n",
      "src/b.ts": "export const b = 2;\n",
      "src/index.ts": 'export * from "./a.js";\nexport * from "./b.js";\n',
      "src/use.ts": 'import { a } from "./index.js";\nexport function entry(): number {\n  return 1;\n}\n',
    },
    changed: [F("a.ts")], entry: S("use.ts", "entry"),
    expect: { level: "potential", distance: 3, hops: ["imports:against", "imports:against", "declares:along", END], weak: ["module-level-change"] },
  },
  "module-level-own-symbols": {
    kind: "positive",
    files: { "src/a.ts": "export function entry(): number {\n  return 1;\n}\n" },
    changed: [F("a.ts")], entry: S("a.ts", "entry"),
    expect: { level: "potential", distance: 1, hops: ["declares:along", END], weak: ["module-level-change"] },
  },
  "module-level-isolated": {
    kind: "negative",
    files: {
      "src/a.ts": "export const lonely = 1;\n",
      "src/b.ts": "export function entry(): number {\n  return 2;\n}\n",
    },
    changed: [F("a.ts")], entry: S("b.ts", "entry"),
    expect: null,
  },
  "top-level-call": {
    kind: "positive",
    files: {
      "src/a.ts": "export function f(): void {}\n",
      "src/b.ts": 'import { f } from "./a.js";\nf();\nexport function g(): void {}\n',
    },
    changed: [S("a.ts", "f")], entry: S("b.ts", "g"),
    expect: { level: "potential", distance: 2, hops: ["calls:against", "declares:along", END], weak: ["module-level-change"] },
  },
};
