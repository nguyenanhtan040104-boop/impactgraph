import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TestRepo } from "./helpers/repo.js";
import { analyzeRepository, canonicalJson, type ImpactReport } from "../src/index.js";
import { validate, type Schema } from "./helpers/jsonschema.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const DEPTH = fileURLToPath(new URL("../../fixtures/depth", import.meta.url));
const SCHEMA = JSON.parse(readFileSync(fileURLToPath(new URL("../../schemas/report.schema.json", import.meta.url)), "utf8")) as Schema;

const check = (report: unknown): string[] => validate(SCHEMA, JSON.parse(JSON.stringify(report)) as unknown, "$", SCHEMA);

// ---------------------------------------------------------------------------------------------------------
// Real reports
// ---------------------------------------------------------------------------------------------------------
const CHECKOUT = `version: 1
journey: checkout
criticality: high
steps:
  - name: add_to_cart
    entrypoint: CartService.addItem
  - name: calculate_total
    entrypoint: PricingService.calculate
  - name: process_payment
    entrypoint: PaymentService.charge
    file: src/payment/payment-service.ts
`;
const REPORTS = "version: 1\njourney: reports\nsteps:\n  - name: render_receipt\n    entrypoint: ReportService.render\n";

function shop(t: test.TestContext): { r: TestRepo; base: string } {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(SHOP, r.dir, { recursive: true });
  r.write(".impactgraph/journeys/checkout.yml", CHECKOUT);
  r.write(".impactgraph/journeys/reports.yml", REPORTS);
  return { r, base: r.commitAll("base") };
}
function edit(r: TestRepo, file: string, from: string, to: string): void {
  const text = r.read(file);
  assert.ok(text.includes(from), `"${from}" not found in ${file}`);
  r.write(file, text.replace(from, to));
}

test("the validator is not vacuous: it rejects an extra key, a wrong enum, a missing key and a wrong type", () => {
  assert.throws(() => validate({ pattern2: 1 }, 1, "$", {}), /does not support keyword/);
  assert.ok(validate({ type: "object", additionalProperties: false, properties: {} }, { a: 1 }, "$", {}).length > 0);
  assert.ok(validate({ enum: ["a"] }, "b", "$", {}).length > 0);
  assert.ok(validate({ type: "object", required: ["a"] }, {}, "$", {}).length > 0);
  assert.ok(validate({ type: "integer" }, "1", "$", {}).length > 0);
});

test("a confirmed change, with tests, validates", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  const rep = analyzeRepository({ cwd: r.dir, baseRef: base });
  assert.ok(rep.tests.length > 0 && rep.journeyImpacts.some((i) => i.level === "confirmed"));
  assert.deepEqual(check(rep), []);
});

test("a committed (clean) snapshot with every level mix, a mocked test and unknown links validates", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/payment/payment-service.ts", 'throw new Error("amount must be positive");', 'throw new Error("amount must be > 0");');
  edit(r, "src/payment/stripe-gateway.ts", "`stripe:${token}:${amount}`", "`stripe2:${token}:${amount}`");
  edit(r, "src/payment/payment-service.ts", "export class PaymentService", "export const V = 1;\n\nexport class PaymentService");
  r.commitAll("edit");
  const rep = analyzeRepository({ cwd: r.dir, baseRef: base });
  assert.equal(rep.snapshot?.kind, "commit");
  assert.ok(rep.tests.some((x) => x.weakEvidence.includes("mocked-module")));
  assert.deepEqual(check(rep), []);
});

test("a dirty snapshot with unmapped files, a cosmetic change and a build-config limitation validates", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/pricing/pricing-service.ts", "    return roundCurrency(", "    // note\n\n    return roundCurrency(");
  r.write("package.json", "{}\n");
  r.write("notes.sql", "select 1;\n");
  const rep = analyzeRepository({ cwd: r.dir, baseRef: base });
  assert.equal(rep.snapshot?.kind, "worktree-dirty");
  assert.ok(rep.unmappedChanges.length >= 2 && rep.summary.cosmeticChanges === 1);
  assert.deepEqual(check(rep), []);
});

test("a truncated result and a project without tests validate", (t) => {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(DEPTH, r.dir, { recursive: true });
  r.write(".impactgraph/journeys/depth.yml", "version: 1\njourney: depth\nsteps:\n  - name: s\n    entrypoint: S\n  - name: t\n    entrypoint: T\n");
  r.write(".impactgraph/config.yml", "version: 1\nanalysis:\n  maxDepth: 3\n");
  const base = r.commitAll("base");
  edit(r, "src/depth.ts", "  return 1;", "  return 2;");
  const rep = analyzeRepository({ cwd: r.dir, baseRef: base });
  assert.ok(rep.journeyImpacts.some((i) => i.truncated && i.bestWithinLimit !== null));
  assert.equal(rep.tests.length, 0);
  assert.deepEqual(check(rep), []);
});

test("the report written by canonicalJson (what analyze writes) validates after a round trip", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/cart/cart-service.ts", "this.items.push(item);", "this.items.unshift(item);");
  const rep = analyzeRepository({ cwd: r.dir, baseRef: base });
  assert.deepEqual(validate(SCHEMA, JSON.parse(canonicalJson(rep)) as unknown, "$", SCHEMA), []);
});

test("drift is caught: extra property, bad level, no-evidence with a distance, truncated with a path, short digest", (t) => {
  const { r, base } = shop(t);
  edit(r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  const good = analyzeRepository({ cwd: r.dir, baseRef: base });
  const clone = (): ImpactReport => JSON.parse(JSON.stringify(good)) as ImpactReport;
  const bad: [string, (x: ImpactReport) => void][] = [
    ["extra top-level key", (x) => { (x as unknown as Record<string, unknown>)["extra"] = 1; }],
    ["bad level", (x) => { (x.journeyImpacts[0] as unknown as Record<string, unknown>)["level"] = "certain"; }],
    ["no-evidence with a distance", (x) => { const i = x.journeyImpacts.find((j) => j.level === "no-evidence")!; i.distance = 3; }],
    ["truncated with a path", (x) => { const i = x.journeyImpacts.find((j) => j.level === "confirmed")!; i.truncated = true; }],
    ["short digest", (x) => { x.snapshot!.inputDigest = "sha256:abc"; }],
    ["limitations empty", (x) => { x.limitations = []; }],
    ["test rank zero", (x) => { x.tests[0]!.rank = 0; }],
  ];
  assert.deepEqual(check(good), []);
  for (const [name, mutate] of bad) {
    const x = clone();
    mutate(x);
    assert.ok(check(x).length > 0, `schema accepted: ${name}`);
  }
});
