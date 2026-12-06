import test from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TestRepo } from "./helpers/repo.js";
import {
  buildIndex, diffAgainst, loadProject, mapChanges, resolveSnapshot, showFile, untrackedDiffs,
  type ChangeSet,
} from "../src/index.js";

const FIXTURE = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));

const S = (file: string, name: string): string => `sym:${file}#${name}`;
const CART = "src/cart/cart-service.ts";
const PRICING = "src/pricing/pricing-service.ts";

/** A real git repository holding a copy of fixtures/shop, committed as the base. */
function shopRepo(t: test.TestContext, prep?: (r: TestRepo) => void): { r: TestRepo; base: string } {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(FIXTURE, r.dir, { recursive: true });
  prep?.(r);
  const base = r.commitAll("base");
  return { r, base };
}

function edit(r: TestRepo, file: string, from: string, to: string): void {
  const text = r.read(file);
  assert.ok(text.includes(from), `"${from}" not found in ${file}`);
  r.write(file, text.replace(from, to));
}

function changes(r: TestRepo, base: string): ChangeSet {
  const project = loadProject({ root: r.dir });
  const index = buildIndex(project);
  const { snapshot } = resolveSnapshot({ cwd: r.dir, baseRef: base });
  const diffs = [...diffAgainst(r.dir, snapshot.mergeBaseSha), ...untrackedDiffs(r.dir)];
  return mapChanges(index, project, diffs, (p) => showFile(r.dir, snapshot.mergeBaseSha, p));
}

const summary = (cs: ChangeSet): [string, boolean][] => cs.symbols.map((s) => [s.id, s.cosmetic]);

// ------------------------------------------------------------------------------------------------
// Behavior changes (AC-03, AC-04 changed-symbol parts)
// ------------------------------------------------------------------------------------------------
test("body edit of PaymentService.charge changes exactly that symbol", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, "src/payment/payment-service.ts", 'throw new Error("amount must be positive");', 'throw new Error("amount must be > 0");');
  const cs = changes(r, base);
  assert.deepEqual(summary(cs), [[S("src/payment/payment-service.ts", "PaymentService.charge"), false]]);
  assert.deepEqual(cs.modules, []);
});

test("body edit of roundCurrency changes exactly that function", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  assert.deepEqual(summary(changes(r, base)), [[S("src/util/money.ts", "roundCurrency"), false]]);
});

test("edits in two members of one file give two symbols", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, CART, "this.items.push(item);", "this.items.unshift(item);");
  edit(r, CART, "return [...this.items];", "return this.items.slice();");
  assert.deepEqual(summary(changes(r, base)), [
    [S(CART, "CartService.addItem"), false], [S(CART, "CartService.list"), false],
  ]);
});

test("the result is the same when the edit is committed, staged or unstaged", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  const unstaged = summary(changes(r, base));
  r.git("add", "-A");
  const staged = summary(changes(r, base));
  r.git("commit", "-q", "-m", "edit");
  const committed = summary(changes(r, base));
  assert.deepEqual(unstaged, staged);
  assert.deepEqual(unstaged, committed);
  assert.equal(unstaged.length, 1);
});

test("CRLF files map to the same symbols", (t) => {
  const { r, base } = shopRepo(t, (repo) => {
    repo.write("src/util/money.ts", repo.read("src/util/money.ts").replace(/\n/g, "\r\n"));
  });
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  assert.deepEqual(summary(changes(r, base)), [[S("src/util/money.ts", "roundCurrency"), false]]);
});

// ------------------------------------------------------------------------------------------------
// Cosmetic detection (AC-09 changed-symbol parts)
// ------------------------------------------------------------------------------------------------
const PUSH = "    this.items.push(item);\n";
const calcId = S(CART, "CartService.addItem");

test("cosmetic: comment, blank line and block comment added inside a method", (t) => {
  for (const insert of ["    // remember to validate\n", "\n", "    /*\n     * explain\n     */\n"]) {
    const { r, base } = shopRepo(t);
    edit(r, CART, PUSH, insert + PUSH);
    assert.deepEqual(summary(changes(r, base)), [[calcId, true]], JSON.stringify(insert));
  }
});

test("cosmetic: changing or removing an existing comment", (t) => {
  const prep = (repo: TestRepo): void => edit(repo, CART, PUSH, "    // note\n" + PUSH);
  {
    const { r, base } = shopRepo(t, prep);
    edit(r, CART, "// note", "// updated note");
    assert.deepEqual(summary(changes(r, base)), [[calcId, true]]);
  }
  {
    const { r, base } = shopRepo(t, prep);
    edit(r, CART, "    // note\n", "");
    assert.deepEqual(summary(changes(r, base)), [[calcId, true]], "pure deletion of a comment line");
  }
});

test("cosmetic: a JSDoc comment above a member belongs to the class, not the member", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, PRICING, "  calculate(", "  /** Total with tax. */\n  calculate(");
  assert.deepEqual(summary(changes(r, base)), [[S(PRICING, "PricingService"), true]]);
});

test("not cosmetic: removing a code line, reindenting, trailing comment, comment plus code", (t) => {
  const cases: [string, string][] = [
    [PUSH, ""],
    [PUSH, "  " + PUSH],
    [PUSH, "    this.items.push(item); // add\n"],
    [PUSH, "    // adjusted\n    const extra = 0;\n" + PUSH],
  ];
  for (const [from, to] of cases) {
    const { r, base } = shopRepo(t);
    edit(r, CART, from, to);
    assert.deepEqual(summary(changes(r, base)), [[calcId, false]], JSON.stringify(to));
  }
});

// ------------------------------------------------------------------------------------------------
// Pure deletions, shape members, module-level changes
// ------------------------------------------------------------------------------------------------
test("deleting a whole member marks the class, not a neighbour", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, CART, "\n  list(): CartItem[] {\n    return [...this.items];\n  }\n", "");
  assert.deepEqual(summary(changes(r, base)), [[S(CART, "CartService"), false]]);
});

test("interface member changes mark the member and the parent (AC-08 changed-symbol part)", (t) => {
  {
    const { r, base } = shopRepo(t);
    edit(r, "src/cart/cart-item.ts", "quantity: number;", "quantity: string;");
    assert.deepEqual(summary(changes(r, base)), [
      [S("src/cart/cart-item.ts", "CartItem"), false], [S("src/cart/cart-item.ts", "CartItem.quantity"), false],
    ]);
  }
  {
    const { r, base } = shopRepo(t);
    edit(r, "src/cart/cart-item.ts", "  quantity: number;\n", "  quantity: number;\n  discount: number;\n");
    assert.deepEqual(summary(changes(r, base)), [
      [S("src/cart/cart-item.ts", "CartItem"), false], [S("src/cart/cart-item.ts", "CartItem.discount"), false],
    ]);
  }
  {
    const { r, base } = shopRepo(t);
    edit(r, "src/payment/payment-gateway.ts", "charge(amount: number, token: string)", "charge(amount: number, token: string, retries: number)");
    assert.deepEqual(summary(changes(r, base)), [
      [S("src/payment/payment-gateway.ts", "PaymentGateway"), false], [S("src/payment/payment-gateway.ts", "PaymentGateway.charge"), false],
    ]);
  }
});

test("a comment between interface members is cosmetic and marks only the interface", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, "src/cart/cart-item.ts", "  unitPrice: number;\n", "  // price in cents\n  unitPrice: number;\n");
  assert.deepEqual(summary(changes(r, base)), [[S("src/cart/cart-item.ts", "CartItem"), true]]);
});

test("changes outside any symbol are module changes", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, "src/checkout.ts", 'import { CartService }', 'import { roundCurrency } from "./util/money.js";\nimport { CartService }');
  const cs = changes(r, base);
  assert.deepEqual(cs.symbols, []);
  assert.deepEqual(cs.modules, [{ file: "src/checkout.ts", cosmetic: false }]);
});

test("test files: a change to top-level test code is a module change", (t) => {
  const { r, base } = shopRepo(t);
  edit(r, "test/pricing.test.ts", "toBe(22)", "toBe(23)");
  const cs = changes(r, base);
  assert.deepEqual(cs.symbols, []);
  assert.deepEqual(cs.modules, [{ file: "test/pricing.test.ts", cosmetic: false }]);
});

// ------------------------------------------------------------------------------------------------
// Added, renamed, deleted and unloaded files
// ------------------------------------------------------------------------------------------------
test("an untracked new file changes all of its symbols and its module", (t) => {
  const { r, base } = shopRepo(t);
  r.write("src/extra.ts", [
    'import { roundCurrency } from "./util/money.js";', "",
    "export function extra(): number {", "  return roundCurrency(1);", "}", "",
    "export class Extra {", "  run(): void {}", "}", "",
  ].join("\n"));
  const cs = changes(r, base);
  assert.deepEqual(summary(cs), [
    [S("src/extra.ts", "Extra"), false], [S("src/extra.ts", "Extra.run"), false], [S("src/extra.ts", "extra"), false],
  ]);
  assert.deepEqual(cs.modules, [{ file: "src/extra.ts", cosmetic: false }]);
});

test("pure rename: no symbol changes, rename recorded", (t) => {
  const { r, base } = shopRepo(t);
  r.git("mv", "src/util/money.ts", "src/util/currency.ts");
  const cs = changes(r, base);
  assert.deepEqual(cs.symbols, []);
  assert.deepEqual(cs.renamedFiles, [{ from: "src/util/money.ts", to: "src/util/currency.ts", changed: false }]);
});

test("deleted TypeScript files are listed, not silently dropped", (t) => {
  const { r, base } = shopRepo(t);
  r.remove("src/reports/receipt.ts");
  const cs = changes(r, base);
  assert.deepEqual(cs.deletedFiles, ["src/reports/receipt.ts"]);
  assert.deepEqual(cs.symbols, []);
});

test("a changed TypeScript file that the tsconfig does not load is reported as notInProgram", (t) => {
  const { r, base } = shopRepo(t);
  r.write("scripts/tool.ts", "export const x = 1;\n");
  const cs = changes(r, base);
  assert.deepEqual(cs.notInProgram, ["scripts/tool.ts"]);
  assert.deepEqual(cs.symbols, []);
});

test("no changes: empty change set", (t) => {
  const { r, base } = shopRepo(t);
  const cs = changes(r, base);
  assert.deepEqual(cs, { symbols: [], modules: [], renamedFiles: [], deletedFiles: [], notInProgram: [] });
});
