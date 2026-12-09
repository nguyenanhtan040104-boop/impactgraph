import test from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TestRepo } from "./helpers/repo.js";
import {
  AnalysisError, analyzeRepository, completenessSentence, escapeHtml, renderHtml, renderText,
  type ImpactReport, type JourneyImpact,
} from "../src/index.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const DEPTH = fileURLToPath(new URL("../../fixtures/depth", import.meta.url));

const CHECKOUT = `version: 1
journey: checkout
description: Customer pays for the items in the cart.
criticality: high
steps:
  - name: add_to_cart
    entrypoint: CartService.addItem
  - name: calculate_total
    entrypoint: PricingService.calculate
  - name: process_payment
    entrypoint: PaymentService.charge
    file: src/payment/payment-service.ts
  - name: confirm_order
    entrypoint: OrderService.confirm
`;
const REPORTS = `version: 1
journey: reports
criticality: low
steps:
  - name: render_receipt
    entrypoint: ReportService.render
`;

interface Ctx { r: TestRepo; base: string }

function shopRepo(t: test.TestContext): Ctx {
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

const run = (c: Ctx): ImpactReport => analyzeRepository({ cwd: c.r.dir, baseRef: c.base });
const row = (rep: ImpactReport, journey: string, step: string): JourneyImpact => {
  const x = rep.journeyImpacts.find((i) => i.journey === journey && i.step === step);
  assert.ok(x, `${journey}/${step} missing from the report`);
  return x;
};
const levels = (rep: ImpactReport): Record<string, string> =>
  Object.fromEntries(rep.journeyImpacts.map((i) => [`${i.journey}/${i.step}`, i.level]));

const PAY = "src/payment/payment-service.ts";

// ---------------------------------------------------------------------------------------------------------
// AC-03 .. AC-09 through the YAML journeys
// ---------------------------------------------------------------------------------------------------------

test("AC-03: editing the body of PaymentService.charge is confirmed at distance 0; other steps have no evidence", (t) => {
  const c = shopRepo(t);
  edit(c.r, PAY, 'throw new Error("amount must be positive");', 'throw new Error("amount must be > 0");');
  const rep = run(c);
  assert.deepEqual(levels(rep), {
    "checkout/add_to_cart": "no-evidence", "checkout/calculate_total": "no-evidence", "checkout/process_payment": "confirmed",
    "checkout/confirm_order": "no-evidence", "reports/render_receipt": "no-evidence",
  });
  const p = row(rep, "checkout", "process_payment");
  assert.equal(p.distance, 0);
  assert.equal(p.criticality, "high");
  assert.deepEqual(rep.summary.stepSummary, { confirmed: 1, strongly_supported: 0, potential: 0, unknown: 0, "no-evidence": 4 });
});

test("AC-04: editing roundCurrency is confirmed at distance 1 and the edge evidence is the call-site line", (t) => {
  const c = shopRepo(t);
  edit(c.r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  const rep = run(c);
  const p = row(rep, "checkout", "calculate_total");
  assert.equal(p.level, "confirmed");
  assert.equal(p.distance, 1);
  const callLine = c.r.read("src/pricing/pricing-service.ts").split("\n").findIndex((l) => l.includes("return roundCurrency(")) + 1;
  const hop = p.bestPath!.flow.find((f) => rep.display.edges[f.edge]!.type === "calls")!;
  assert.equal(rep.display.edges[hop.edge]!.at, `src/pricing/pricing-service.ts:${callLine}`);
});

test("AC-05: editing StripeGateway.charge is unknown at distance 2, through implements_member then calls; never confirmed", (t) => {
  const c = shopRepo(t);
  edit(c.r, "src/payment/stripe-gateway.ts", "`stripe:${token}:${amount}`", "`stripe2:${token}:${amount}`");
  const rep = run(c);
  const p = row(rep, "checkout", "process_payment");
  assert.equal(p.level, "unknown");
  assert.equal(p.distance, 2);
  assert.deepEqual(p.bestPath!.flow.map((f) => `${rep.display.edges[f.edge]?.type ?? f.edge}:${f.direction}:${f.hop}`).slice(0, 2),
    ["implements_member:along:unknown", "calls:against:confirmed"]);
  assert.ok(p.bestPath!.flow.some((f) => f.reason === "dynamic-dispatch"));
  assert.equal(rep.summary.stepSummary.confirmed, 0);
});

test("AC-06: the function registered through registry.get is not claimed; confirm_order shows its unresolved sites", (t) => {
  const c = shopRepo(t);
  edit(c.r, "src/order/mailer.ts", "`mail:${orderId}`", "`mail2:${orderId}`");
  const rep = run(c);
  const p = row(rep, "checkout", "confirm_order");
  assert.equal(p.level, "no-evidence");
  assert.ok((p.completeness.byReason["any-typed-call"] ?? 0) >= 1, JSON.stringify(p.completeness.byReason));
  assert.ok((p.completeness.byReason["computed-member-call"] ?? 0) >= 1, JSON.stringify(p.completeness.byReason));
  assert.ok(completenessSentence(p.completeness).includes("does not mean fully analyzed"));
});

test("AC-08: adding a required field to CartItem reaches the step whose signature uses it as strongly_supported", (t) => {
  const c = shopRepo(t);
  const item = c.r.read("src/cart/cart-item.ts");
  c.r.write("src/cart/cart-item.ts", item.replace(/\}\s*$/, "  sku: string;\n}\n"));
  const rep = run(c);
  const p = row(rep, "checkout", "add_to_cart");
  assert.equal(p.level, "strongly_supported");
  assert.ok(p.bestPath!.flow.some((f) => f.reason === "type-reference"));
});

test("AC-09: comment and blank-line edits are listed as cosmetic and give zero impacts", (t) => {
  const c = shopRepo(t);
  edit(c.r, "src/pricing/pricing-service.ts", "    return roundCurrency(", "    // explain\n\n    return roundCurrency(");
  const rep = run(c);
  assert.equal(rep.summary.cosmeticChanges, 1);
  assert.equal(rep.summary.changedSymbols, 0);
  assert.ok(rep.journeyImpacts.every((i) => i.level === "no-evidence"));
  assert.ok(rep.changes.every((x) => x.cosmetic));
});

test("reformatting code tokens is not cosmetic and is reported", (t) => {
  const c = shopRepo(t);
  edit(c.r, "src/pricing/pricing-service.ts", "return roundCurrency(subtotal * (1 + this.taxRate));", "return roundCurrency(subtotal*(1+this.taxRate));");
  const rep = run(c);
  assert.equal(row(rep, "checkout", "calculate_total").level, "confirmed");
});

// ---------------------------------------------------------------------------------------------------------
// AC-28 report wording: weak evidence
// ---------------------------------------------------------------------------------------------------------

test("AC-28: a module-level edit is potential, carries the explanation sentence, and the text avoids confirmed-sounding words", (t) => {
  const c = shopRepo(t);
  edit(c.r, PAY, "export class PaymentService", "export const PAYMENT_VERSION = 2;\n\nexport class PaymentService");
  const rep = run(c);
  const p = row(rep, "checkout", "process_payment");
  assert.equal(p.level, "potential");
  assert.deepEqual(p.weakEvidence, ["module-level-change"]);
  for (const r of rep.journeyImpacts) assert.notEqual(r.level, "confirmed");
  const text = renderText(rep);
  assert.ok(text.includes(`A top-level statement or import in ${PAY} changed. Anything that imports or lives in that module may be related; no specific behavior is identified.`));
  assert.ok(text.includes("not evidence of a changed user-visible behavior"));
  const potentialBlock = text.split("\n").filter((l) => /POTENTIAL|Weak evidence|Possibly related/.test(l) || l.startsWith("    A weaker")).join("\n");
  assert.doesNotMatch(potentialBlock, /\b(affected|impacted|breaks|will change)\b/i);
});

// ---------------------------------------------------------------------------------------------------------
// AC-26: maxDepth is a reporting limit; truncated results are never shown as no-evidence
// ---------------------------------------------------------------------------------------------------------

function depthRepo(t: test.TestContext, maxDepth: number | null): Ctx {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(DEPTH, r.dir, { recursive: true });
  r.write(".impactgraph/journeys/depth.yml", "version: 1\njourney: depth\nsteps:\n  - name: s\n    entrypoint: S\n  - name: t\n    entrypoint: T\n");
  if (maxDepth !== null) r.write(".impactgraph/config.yml", `version: 1\ntsconfig: tsconfig.json\nanalysis:\n  maxDepth: ${maxDepth}\n`);
  const base = r.commitAll("base");
  edit(r, "src/depth.ts", "  return 1;", "  return 2;");
  return { r, base };
}

test("AC-26: with maxDepth 3 a 5-chain confirmed impact is truncated, counted as confirmed, and stated in words", (t) => {
  const c = depthRepo(t, 3);
  const rep = run(c);
  const s = row(rep, "depth", "s");
  assert.equal(s.level, "confirmed");
  assert.equal(s.distance, 5);
  assert.equal(s.truncated, true);
  assert.equal(s.bestPath, null);
  assert.equal(s.flowOmittedReason, "distance-exceeds-maxDepth");
  assert.equal(s.bestWithinLimit?.level, "strongly_supported");
  assert.equal(s.bestWithinLimit?.distance, 2);
  assert.ok(s.bestWithinLimit!.flow.length > 0);
  const tt = row(rep, "depth", "t");
  assert.equal(tt.level, "confirmed");
  assert.equal(tt.truncated, true);
  assert.equal(tt.bestWithinLimit, null);
  assert.equal(rep.summary.stepSummary.confirmed, 2);
  assert.equal(rep.summary.stepSummary["no-evidence"], 0);
  const text = renderText(rep);
  assert.match(text, /impact path of 5 steps exists beyond the display limit \(maxDepth 3\)/);
  assert.match(text, /still counts as confirmed/);
  assert.match(renderHtml(rep), /impact path of 5 steps exists beyond the display limit/);
});

test("AC-26: with the default limit the same result is not truncated and has a full flow; level and distance do not depend on maxDepth", (t) => {
  const small = run(depthRepo(t, 3));
  const big = run(depthRepo(t, 12));
  const s = row(big, "depth", "s");
  assert.equal(s.truncated, false);
  assert.equal(s.bestPath?.distance, 5);
  assert.ok(s.bestPath!.flow.length > 0);
  for (const step of ["s", "t"]) {
    assert.equal(row(small, "depth", step).level, row(big, "depth", step).level);
    assert.equal(row(small, "depth", step).distance, row(big, "depth", step).distance);
  }
});

// ---------------------------------------------------------------------------------------------------------
// Completeness wording, escaping, errors
// ---------------------------------------------------------------------------------------------------------

test("AC-30 wording: zero sites still prints the sentence, truncation prints 'at least', and no percentage or 'complete' label appears", (t) => {
  const c = shopRepo(t);
  edit(c.r, PAY, 'throw new Error("amount must be positive");', 'throw new Error("amount must be > 0");');
  const rep = run(c);
  const text = renderText(rep);
  assert.match(text, /0 unresolved sites in \d+ reachable symbols?\. Zero unresolved sites does not mean fully analyzed/);
  assert.doesNotMatch(text, /%|\bcomplete\b|\bcoverage score\b/i);
  const lowerBound = completenessSentence({ unresolvedSites: 2, byReason: {}, reachableSymbols: 3, truncated: true, limit: 3, notCounted: [] });
  assert.match(lowerBound, /^at least 2 unresolved sites in at least 3 reachable symbols/);
});

test("HTML is one file with no scripts or external URLs, rows expand with <details>, and repository strings are escaped", (t) => {
  const c = shopRepo(t);
  edit(c.r, PAY, 'throw new Error("amount must be positive");', 'throw new Error("amount must be > 0");');
  const rep = run(c);
  rep.display.nodes[row(rep, "checkout", "process_payment").changedSymbol!] = "<script>alert(1)</script>";
  const html = renderHtml(rep);
  assert.ok(!html.includes("<script>"), "script text must be escaped");
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.doesNotMatch(html, /https?:\/\//);
  assert.match(html, /<details>/);
  assert.match(html, /<main>/);
  assert.equal(escapeHtml("<a href=\"x\">&'"), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
  assert.match(html, /CONFIRMED/);
});

test("a journey error stops the analysis with the JOURNEY error (exit 2), never a partial report", (t) => {
  const c = shopRepo(t);
  c.r.write(".impactgraph/journeys/reports.yml", REPORTS.replace("ReportService.render", "ReportService.rendr"));
  assert.throws(() => run(c), (e: unknown) => e instanceof AnalysisError && e.code === "JOURNEY" && e.exitCode === 2 && /J007/.test(e.message));
});

test("the report is deterministic: two runs on the same snapshot give identical JSON", (t) => {
  const c = shopRepo(t);
  edit(c.r, "src/util/money.ts", "Math.round(value * 100) / 100", "Math.round(value * 1000) / 1000");
  assert.equal(JSON.stringify(run(c)), JSON.stringify(run(c)));
});
