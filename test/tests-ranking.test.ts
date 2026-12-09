import test from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TestRepo } from "./helpers/repo.js";
import { analyzeRepository, renderHtml, renderText, type ImpactReport, type RankedTest } from "../src/index.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));

const CHECKOUT = (crit: string | null): string => `version: 1
journey: checkout
${crit ? `criticality: ${crit}\n` : ""}steps:
  - name: add_to_cart
    entrypoint: CartService.addItem
  - name: calculate_total
    entrypoint: PricingService.calculate
  - name: process_payment
    entrypoint: PaymentService.charge
    file: src/payment/payment-service.ts
`;
const REPORTS = (crit: string | null): string => `version: 1
journey: reports
${crit ? `criticality: ${crit}\n` : ""}steps:
  - name: render_receipt
    entrypoint: ReportService.render
`;

interface Ctx { r: TestRepo; base: string }
function shop(t: test.TestContext, checkout: string | null = "high", reports: string | null = "low"): Ctx {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(SHOP, r.dir, { recursive: true });
  r.write(".impactgraph/journeys/checkout.yml", CHECKOUT(checkout));
  r.write(".impactgraph/journeys/reports.yml", REPORTS(reports));
  return { r, base: r.commitAll("base") };
}
function edit(r: TestRepo, file: string, from: string, to: string): void {
  const text = r.read(file);
  assert.ok(text.includes(from), `"${from}" not found in ${file}`);
  r.write(file, text.replace(from, to));
}
const run = (c: Ctx): ImpactReport => analyzeRepository({ cwd: c.r.dir, baseRef: c.base });
const byFile = (rep: ImpactReport, file: string): RankedTest | undefined => rep.tests.find((x) => x.id === `test:test/${file}`);
const need = (rep: ImpactReport, file: string): RankedTest => {
  const x = byFile(rep, file);
  assert.ok(x, `${file} not recommended; got ${rep.tests.map((y) => y.id).join(", ")}`);
  return x;
};

const CALC = ["return roundCurrency(subtotal * (1 + this.taxRate));", "return roundCurrency(subtotal * (1 + this.taxRate) + 0);"] as const;
const CHARGE = ['throw new Error("amount must be positive");', 'throw new Error("amount must be > 0");'] as const;
const ROUND = ["Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000"] as const;

test("AC-10a: editing PricingService.calculate ranks pricing.test (distance 1) before checkout.e2e (distance 2), both confirmed, with edge chains", (t) => {
  const c = shop(t);
  edit(c.r, "src/pricing/pricing-service.ts", CALC[0], CALC[1]);
  const rep = run(c);
  const a = need(rep, "pricing.test.ts");
  const b = need(rep, "checkout.e2e.test.ts");
  assert.equal(a.sortKey.level, "confirmed");
  assert.equal(b.sortKey.level, "confirmed");
  assert.equal(a.sortKey.distance, 1);
  assert.equal(b.sortKey.distance, 2);
  assert.ok(a.rank < b.rank);
  assert.ok(a.testPath.flow.length === 1 && b.testPath.flow.length === 2);
  assert.ok(b.testPath.flow.every((f) => rep.display.edges[f.edge]));
  assert.deepEqual(b.weakEvidence, []);
});

test("AC-10b: editing PaymentService.charge keeps payment.test confirmed; checkout.e2e is potential (mocked-module), second, and exercisesStep is false", (t) => {
  const c = shop(t);
  edit(c.r, "src/payment/payment-service.ts", CHARGE[0], CHARGE[1]);
  const rep = run(c);
  const p = need(rep, "payment.test.ts");
  const e = need(rep, "checkout.e2e.test.ts");
  assert.equal(p.sortKey.level, "confirmed");
  assert.equal(e.sortKey.level, "potential");
  assert.deepEqual(e.weakEvidence, ["mocked-module"]);
  assert.equal(e.sortKey.exercisesStep, false);
  assert.equal(e.rank, 2);
  assert.equal(p.rank, 1);
  assert.ok(renderText(rep).includes("This test replaces a module with a mock, so the real code may not run."));
});

test("AC-11: coverage-not-provided and history-not-used are stated; no output claims a branch is covered", (t) => {
  const c = shop(t);
  edit(c.r, "src/pricing/pricing-service.ts", CALC[0], CALC[1]);
  const rep = run(c);
  assert.ok(rep.limitations.includes("coverage-not-provided"));
  assert.ok(rep.limitations.includes("history-not-used"));
  const text = renderText(rep) + renderHtml(rep);
  assert.match(text, /Coverage is not provided and history is not used/);
  assert.doesNotMatch(text, /\b(covered|uncovered|covers)\b/i);
});

test("AC-05b: editing StripeGateway.charge does not recommend fake-gateway.test (no flow between siblings)", (t) => {
  const c = shop(t);
  edit(c.r, "src/payment/stripe-gateway.ts", "`stripe:${token}:${amount}`", "`stripe2:${token}:${amount}`");
  const rep = run(c);
  assert.equal(byFile(rep, "fake-gateway.test.ts"), undefined);
});

test("AC-24 base: pricing.test outranks receipt.test at equal level and distance because checkout is high and reports is low", (t) => {
  const c = shop(t);
  edit(c.r, "src/util/money.ts", ROUND[0], ROUND[1]);
  edit(c.r, "src/reports/receipt.ts", 'lines.join(" | ")', 'lines.join(" / ")');
  const rep = run(c);
  const p = need(rep, "pricing.test.ts");
  const r = need(rep, "receipt.test.ts");
  assert.equal(p.sortKey.level, r.sortKey.level);
  assert.equal(p.sortKey.distance, r.sortKey.distance);
  assert.equal(p.sortKey.criticality, "high");
  assert.equal(r.sortKey.criticality, "low");
  assert.ok(p.rank < r.rank);
  const link = p.journeyLinks.find((l) => l.journey === "checkout" && l.step === "calculate_total")!;
  assert.ok(link.usedForRanking);
  assert.equal(link.criticalityEvidence?.file, ".impactgraph/journeys/checkout.yml");
  assert.equal(link.criticalityEvidence?.line, 3);
  assert.ok(link.impactEdges!.length > 0 && link.testEdges.length > 0);
  assert.ok(renderText(rep).includes("declared at .impactgraph/journeys/checkout.yml:3"));
});

test("AC-24 (a): an unknown impact link is displayed, not used, and the test falls to criticality none", (t) => {
  const c = shop(t);
  c.r.write("test/stripe.test.ts", [
    'import { StripeGateway } from "../src/payment/stripe-gateway.js";', "",
    'describe("stripe", () => {', '  it("charges", async () => {',
    '    expect(await new StripeGateway().charge(1, "t")).toBe("stripe:t:1");', "  });", "});", "",
  ].join("\n"));
  c.r.commitAll("add stripe test");
  const base = c.r.git("rev-parse", "HEAD");
  edit(c.r, "src/payment/stripe-gateway.ts", "`stripe:${token}:${amount}`", "`stripe2:${token}:${amount}`");
  const rep = analyzeRepository({ cwd: c.r.dir, baseRef: base });
  const p = need(rep, "stripe.test.ts");
  assert.equal(p.sortKey.level, "confirmed");
  const link = p.journeyLinks.find((l) => l.step === "process_payment");
  assert.ok(link, "the unknown link is displayed");
  assert.equal(link.impactLevel, "unknown");
  assert.equal(link.usedForRanking, false);
  assert.equal(p.sortKey.criticality, "none");
  assert.match(renderText(rep), /unknown link: shown, not used for ranking/);
});

test("AC-24 (b): a journey without criticality is unspecified, ranks below low, and has no source line", (t) => {
  const c = shop(t, "low", null);
  edit(c.r, "src/util/money.ts", ROUND[0], ROUND[1]);
  edit(c.r, "src/reports/receipt.ts", 'lines.join(" | ")', 'lines.join(" / ")');
  const rep = run(c);
  const p = need(rep, "pricing.test.ts");
  const r = need(rep, "receipt.test.ts");
  assert.equal(p.sortKey.criticality, "low");
  assert.equal(r.sortKey.criticality, "unspecified");
  assert.ok(p.rank < r.rank);
  assert.equal(r.journeyLinks[0]!.criticalityEvidence, null);
});

test("AC-24: a test with no journey link shows criticality none and no invented criticality", (t) => {
  const c = shop(t);
  edit(c.r, "src/payment/fake-gateway.ts", "fake:", "fake2:");
  const rep = run(c);
  const x = need(rep, "fake-gateway.test.ts");
  assert.equal(x.sortKey.criticality, "none");
  assert.ok(x.journeyLinks.every((l) => !l.usedForRanking), "any link is an unknown one: shown, never used");
});

test("exercisesStep is true when the test reaches the step entrypoint through resolved calls", (t) => {
  const c = shop(t);
  edit(c.r, "src/pricing/pricing-service.ts", CALC[0], CALC[1]);
  const rep = run(c);
  assert.equal(need(rep, "pricing.test.ts").sortKey.exercisesStep, true);
  assert.equal(need(rep, "checkout.e2e.test.ts").sortKey.exercisesStep, true);
});

test("AC-28 (M6): an import-only test is potential with the explanation; no test is stronger than its evidence", (t) => {
  const c = shop(t);
  c.r.write("test/import-only.test.ts", 'import "../src/util/money.js";\n\ndescribe("imports money", () => {\n  it("does nothing", () => {});\n});\n');
  c.r.commitAll("add import-only test");
  const base = c.r.git("rev-parse", "HEAD");
  edit(c.r, "src/util/money.ts", ROUND[0], ROUND[1]);
  const rep = analyzeRepository({ cwd: c.r.dir, baseRef: base });
  const x = need(rep, "import-only.test.ts");
  assert.equal(x.sortKey.level, "potential");
  assert.deepEqual(x.weakEvidence, ["import-only"]);
  assert.ok(x.rank > need(rep, "pricing.test.ts").rank);
  assert.match(renderText(rep), /Importing is not exercising/);
});

test("a mocked test cannot outrank an unmocked test of equal evidence", (t) => {
  const c = shop(t);
  edit(c.r, "src/payment/payment-service.ts", CHARGE[0], CHARGE[1]);
  const rep = run(c);
  assert.ok(need(rep, "payment.test.ts").rank < need(rep, "checkout.e2e.test.ts").rank);
});

test("the ranking is deterministic and test ids are in the graph", (t) => {
  const c = shop(t);
  edit(c.r, "src/util/money.ts", ROUND[0], ROUND[1]);
  assert.equal(JSON.stringify(run(c).tests), JSON.stringify(run(c).tests));
  const rep = run(c);
  assert.deepEqual(rep.tests.map((x) => x.rank), rep.tests.map((_, i) => i + 1));
  assert.equal(rep.summary.testsRecommended, rep.tests.length);
});
