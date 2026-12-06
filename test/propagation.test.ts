import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  bindJourneys, buildFlow, completenessOf, COMPLETENESS_NOTE, knownImplementations, stepImpacts, unionCompleteness,
  type Graph,
} from "../src/index.js";
import { analyze, hopsOf, impacts, journey, materialize } from "./helpers/analyze.js";
import { CASES } from "./fixtures/flow-cases.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const S = (file: string, name: string): string => `sym:src/${file}#${name}`;

// ------------------------------------------------------------------------------------------------
// AC-23, AC-28 (M3 part), AC-29: every edge type, positive and negative, through extractor, flow and step
// ------------------------------------------------------------------------------------------------
for (const [name, c] of Object.entries(CASES)) {
  test(`propagation to a journey step: ${name} (${c.kind})`, (t) => {
    const { graph } = analyze(materialize(t, c.files));
    const bound = bindJourneys(graph, [journey("j", { s: c.entry })]);
    const got = stepImpacts(bound, buildFlow(bound), c.changed, 12);
    if (c.expect === null) {
      assert.deepEqual(got.map((i) => [i.changed, i.level]), [], "no-evidence: no path to the step");
      return;
    }
    assert.ok(got.length >= 1, "a path must reach the step");
    // The strongest result over all changed nodes is the one the case describes.
    const best = got.reduce((a, b) => (a.level === b.level ? (a.distance <= b.distance ? a : b) : (["confirmed", "strongly_supported", "potential", "unknown"].indexOf(a.level) < ["confirmed", "strongly_supported", "potential", "unknown"].indexOf(b.level) ? a : b)));
    assert.equal(best.level, c.expect.level, "level");
    assert.equal(best.distance, c.expect.distance, "distance");
    assert.equal(best.truncated, false);
    assert.deepEqual(hopsOf(best), c.expect.hops, "hops (type:direction)");
    assert.deepEqual(best.weakEvidence, c.expect.weak ?? [], "weak evidence reasons");
    for (const r of c.expect.reasons ?? []) assert.ok(best.flow!.some((f) => f.reason === r), `a hop with reason ${r}`);
    if (c.expect.implementations !== undefined) {
      const d = best.flow!.find((f) => f.dispatch)?.dispatch;
      assert.ok(d, "the implements_member hop carries the dispatch annotation");
      assert.equal(d.implementations, c.expect.implementations);
      assert.equal(best.level, "unknown", "never stronger than unknown, whatever the implementation count");
    }
    // Weak and dynamic evidence is never reported stronger than its weakest hop.
    if (c.expect.weak) assert.ok(best.level === "potential" || best.level === "unknown");
    // Every flow hop resolves to a stored edge with evidence.
    for (const f of best.flow!) {
      const e = bound.edges.find((x) => x.id === f.edge);
      assert.ok(e && e.evidence.length >= 1, `edge ${f.edge} has evidence`);
    }
  });
}

test("dispatch policy: known implementations are 0, 1 and 2 and the hop is unknown in every case", (t) => {
  const counts = ["dispatch-none", "dispatch-single", "dispatch-multiple"].map((n) => {
    const { graph } = analyze(materialize(t, CASES[n]!.files));
    return knownImplementations(graph, S("a.ts", "Svc.run")).length;
  });
  assert.deepEqual(counts, [0, 1, 2]);
  const { graph } = analyze(materialize(t, CASES["dispatch-multiple"]!.files));
  assert.deepEqual(knownImplementations(graph, S("a.ts", "Svc")), [S("a.ts", "ImplA.run"), S("a.ts", "ImplB.run")]);
  for (const e of graph.edges.filter((x) => x.type === "implements_member")) {
    assert.equal(e.confidence, "unknown");
    assert.equal(e.reason, "dynamic-dispatch");
  }
});

test("ambiguous union receiver: one unknown edge per candidate", (t) => {
  const { graph } = analyze(materialize(t, CASES["ambiguous-union"]!.files));
  const calls = graph.edges.filter((e) => e.type === "calls");
  assert.deepEqual(calls.map((e) => [e.to, e.confidence, e.reason]), [
    [S("a.ts", "A.go"), "unknown", "ambiguous-target"],
    [S("a.ts", "B.go"), "unknown", "ambiguous-target"],
  ]);
  assert.equal(graph.stats.callSites.ambiguous, 1);
});

test("type-only imports and imports of non-project modules create no imports edge", (t) => {
  const typeOnly = analyze(materialize(t, CASES["imports-type-only"]!.files)).graph;
  assert.deepEqual(typeOnly.edges.filter((e) => e.type === "imports"), []);
  const external = analyze(materialize(t, {
    "src/ext.d.ts": "export declare function ext(): void;\n",
    "src/b.ts": 'import { ext } from "./ext.js";\nexport function entry(): void {\n  ext();\n}\n',
  })).graph;
  assert.deepEqual(external.edges.filter((e) => e.type === "imports"), []);
  assert.equal(external.stats.callSites.external, 1);
  const value = analyze(materialize(t, CASES["imports-module-change"]!.files)).graph;
  assert.deepEqual(value.edges.filter((e) => e.type === "imports").map((e) => [e.from, e.to, e.confidence]),
    [["file:src/b.ts", "file:src/a.ts", "potential"]]);
});

test("a module-level change in a barrel reaches importers only at potential, never stronger (AC-28)", (t) => {
  const { graph } = analyze(materialize(t, CASES["imports-barrel"]!.files));
  const got = impacts(graph, [journey("j", { s: S("use.ts", "entry") })], [F("a.ts"), F("b.ts"), F("index.ts")]);
  assert.ok(got.length > 0);
  for (const i of got) {
    assert.equal(i.level, "potential", `${i.changed} must stay potential`);
    assert.deepEqual(i.weakEvidence, ["module-level-change"]);
  }
});
const F = (f: string): string => `file:src/${f}`;

// ------------------------------------------------------------------------------------------------
// Ordinary-code behavior on fixtures/shop through the real engine (engine part of AC-03..AC-08)
// ------------------------------------------------------------------------------------------------
const SHOP_JOURNEYS = [
  journey("checkout", {
    add_to_cart: "sym:src/cart/cart-service.ts#CartService.addItem",
    calculate_total: "sym:src/pricing/pricing-service.ts#PricingService.calculate",
    process_payment: "sym:src/payment/payment-service.ts#PaymentService.charge",
    confirm_order: "sym:src/order/order-service.ts#OrderService.confirm",
  }, "high"),
  journey("reports", { render_receipt: "sym:src/reports/report-service.ts#ReportService.render" }, "low"),
];
const shop = (): Graph => analyze(SHOP).graph;
const levels = (graph: Graph, changed: string[]): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const i of impacts(graph, SHOP_JOURNEYS, changed)) out[i.step.replace("step:", "")] = `${i.level}/${i.distance}`;
  return out;
};

test("AC-03 engine: PaymentService.charge changes reach process_payment at distance 0 and nothing else", () => {
  assert.deepEqual(levels(shop(), ["sym:src/payment/payment-service.ts#PaymentService.charge"]), { "checkout/process_payment": "confirmed/0" });
});

test("AC-04 engine: roundCurrency reaches calculate_total, confirmed at distance 1, evidence at the call site", () => {
  const g = shop();
  assert.deepEqual(levels(g, ["sym:src/util/money.ts#roundCurrency"]), { "checkout/calculate_total": "confirmed/1" });
  const call = g.edges.find((e) => e.type === "calls" && e.to === "sym:src/util/money.ts#roundCurrency")!;
  assert.match(call.evidence[0]!.excerpt, /^roundCurrency\(/);
});

test("AC-05 engine: StripeGateway.charge reaches process_payment only as unknown through dynamic dispatch", () => {
  const g = shop();
  const [i] = impacts(g, SHOP_JOURNEYS, ["sym:src/payment/stripe-gateway.ts#StripeGateway.charge"]);
  assert.ok(i);
  assert.equal(i.level, "unknown");
  assert.equal(i.distance, 2);
  assert.deepEqual(hopsOf(i), ["implements_member:along", "calls:against", "entrypoint:against"]);
  assert.equal(i.flow![0]!.reason, "dynamic-dispatch");
  assert.equal(i.flow![0]!.dispatch!.implementations, 2);
  assert.equal(impacts(g, SHOP_JOURNEYS, ["sym:src/payment/stripe-gateway.ts#StripeGateway.charge"]).length, 1);
});

test("AC-05b engine: a changed declaration reaches its callers, never its implementations or siblings", () => {
  const g = shop();
  const gw = ["sym:src/payment/payment-gateway.ts#PaymentGateway.charge", "sym:src/payment/payment-gateway.ts#PaymentGateway"];
  assert.deepEqual(levels(g, gw), { "checkout/process_payment": "confirmed/1" });
  const impls = bindJourneys(g, [journey("x", { stripe: "sym:src/payment/stripe-gateway.ts#StripeGateway.charge", fake: "sym:src/payment/fake-gateway.ts#FakeGateway.charge" })]);
  assert.deepEqual(stepImpacts(impls, buildFlow(impls), gw, 12), [], "a changed declaration does not reach implementations");
  const fakeOnly = bindJourneys(g, [journey("y", { fake: "sym:src/payment/fake-gateway.ts#FakeGateway.charge" })]);
  const sib = stepImpacts(fakeOnly, buildFlow(fakeOnly), ["sym:src/payment/stripe-gateway.ts#StripeGateway.charge"], 12);
  assert.deepEqual(sib, [], "no flow between sibling implementations");
  assert.deepEqual(knownImplementations(g, "sym:src/payment/payment-gateway.ts#PaymentGateway"),
    ["sym:src/payment/fake-gateway.ts#FakeGateway.charge", "sym:src/payment/stripe-gateway.ts#StripeGateway.charge"]);
});

test("AC-06 engine: editing the function registered through registry.set gives no path to confirm_order, with its sites listed", () => {
  const g = shop();
  assert.deepEqual(levels(g, ["sym:src/order/mailer.ts#sendMail"]), {});
  const bound = bindJourneys(g, SHOP_JOURNEYS);
  const c = completenessOf(bound, "sym:src/order/order-service.ts#OrderService.confirm");
  assert.deepEqual(c.byReason, { "any-typed-call": 1, "computed-member-call": 1, "dynamic-callee": 1 });
  assert.equal(c.truncated, false);
  // sendMail is referenced by registerHandlers only, which no step reaches.
  const refs = g.edges.filter((e) => e.type === "references" && e.to === "sym:src/order/mailer.ts#sendMail");
  assert.deepEqual(refs.map((e) => e.from), ["sym:src/order/register.ts#registerHandlers"]);
});

test("AC-07 engine: a function passed to onConfirm reaches the registering symbol as strongly_supported value-reference", () => {
  const g = shop();
  const b = bindJourneys(g, [journey("x", { register: "sym:src/order/register.ts#registerHandlers" })]);
  const [i] = stepImpacts(b, buildFlow(b), ["sym:src/order/notify.ts#notifyShipping"], 12);
  assert.ok(i);
  assert.equal(i.level, "strongly_supported");
  assert.equal(i.flow![0]!.reason, "value-reference");
});

test("AC-08 engine: CartItem change reaches signatures that name it as strongly_supported type-reference", () => {
  const got = levels(shop(), ["sym:src/cart/cart-item.ts#CartItem", "sym:src/cart/cart-item.ts#CartItem.quantity"]);
  assert.equal(got["checkout/add_to_cart"], "strongly_supported/1");
  assert.equal(got["checkout/calculate_total"], "strongly_supported/1");
});

// ------------------------------------------------------------------------------------------------
// AC-30: completeness
// ------------------------------------------------------------------------------------------------
const SITE_FILES = {
  "src/a.ts": [
    "export function risky(x: any): void {", "  x.go();", "}",
    "export function p1(x: any): void {", "  risky(x);", "}",
    "export function p2(x: any): void {", "  risky(x);", "}",
    "export function p3(x: any): void {", "  risky(x);", "}",
    "export function entry(x: any): void {", "  p1(x);", "  p2(x);", "  p3(x);", "}",
    "export function other(x: any): void {", "  risky(x);", "}",
    "export function quiet(): number {", "  return 1;", "}", "",
  ].join("\n"),
};

test("AC-30: a site reached by three paths counts once; shared sites are a union, not a sum", (t) => {
  const { graph } = analyze(materialize(t, SITE_FILES));
  const a = completenessOf(graph, S("a.ts", "entry"));
  const b = completenessOf(graph, S("a.ts", "other"));
  assert.equal(graph.unresolved.length, 1);
  assert.equal(a.unresolvedSites, 1, "three paths, one site");
  assert.deepEqual(a.byReason, { "any-typed-call": 1 });
  assert.equal(b.unresolvedSites, 1);
  const u = unionCompleteness(graph, [a, b]);
  assert.equal(u.unresolvedSites, 1, "union, never 1 + 1");
  assert.equal(u.reachableSymbols, new Set([...a.symbolIds, ...b.symbolIds]).size);
});

test("AC-30: zero sites is reported as zero with the reachable count, and the not-full-analysis note exists", (t) => {
  const { graph } = analyze(materialize(t, SITE_FILES));
  const q = completenessOf(graph, S("a.ts", "quiet"));
  assert.equal(q.unresolvedSites, 0);
  assert.equal(q.reachableSymbols, 1);
  assert.match(COMPLETENESS_NOTE, /does not mean fully analyzed/);
});

test("AC-30: the symbol limit sets truncated and the count becomes a lower bound; depth never limits it", (t) => {
  const lines: string[] = ["export function leaf(x: any): void {", "  x.go();", "}"];
  for (let i = 1; i <= 30; i++) lines.push(`export function f${i}(x: any): void {`, `  ${i === 1 ? "leaf" : `f${i - 1}`}(x);`, "}");
  const { graph } = analyze(materialize(t, { "src/a.ts": lines.join("\n") + "\n" }));
  const full = completenessOf(graph, S("a.ts", "f30"));
  assert.equal(full.reachableSymbols, 31);
  assert.equal(full.unresolvedSites, 1, "30 hops deep is still found: completeness has no depth bound");
  assert.equal(full.truncated, false);
  const cut = completenessOf(graph, S("a.ts", "f30"), 5);
  assert.equal(cut.truncated, true);
  assert.equal(cut.reachableSymbols, 5);
  assert.equal(cut.unresolvedSites, 0, "a lower bound, flagged truncated");
  assert.equal(cut.limit, 5);
  assert.ok(!JSON.stringify(cut).includes("%"));
});
