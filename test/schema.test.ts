import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TestRepo } from "./helpers/repo.js";
import { analyzeRepository, canonicalJson, type ImpactReport } from "../src/index.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const DEPTH = fileURLToPath(new URL("../../fixtures/depth", import.meta.url));
const SCHEMA = JSON.parse(readFileSync(fileURLToPath(new URL("../../schemas/report.schema.json", import.meta.url)), "utf8")) as Schema;

// ---------------------------------------------------------------------------------------------------------
// A small validator for exactly the keywords report.schema.json uses. It exists so the schema is tested without a
// new dependency; it is not a general JSON Schema implementation and refuses keywords it does not know.
// ---------------------------------------------------------------------------------------------------------
type Schema = { [k: string]: unknown };
const KNOWN = new Set(["$schema", "title", "description", "type", "const", "enum", "required", "properties", "additionalProperties", "items",
  "minItems", "maxItems", "minimum", "pattern", "oneOf", "allOf", "if", "then", "else", "$ref", "$defs"]);

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function validate(schema: Schema, value: unknown, path: string, root: Schema): string[] {
  for (const k of Object.keys(schema)) if (!KNOWN.has(k)) throw new Error(`validator does not support keyword ${k}`);
  if (typeof schema["$ref"] === "string") {
    const ref = schema["$ref"].replace(/^#\//, "").split("/");
    let target: unknown = root;
    for (const p of ref) target = (target as Schema)[p];
    return validate(target as Schema, value, path, root);
  }
  const errs: string[] = [];
  const t = typeOf(value);
  if (schema["type"] !== undefined) {
    const allowed = (Array.isArray(schema["type"]) ? schema["type"] : [schema["type"]]) as string[];
    const ok = allowed.some((a) => a === t || (a === "number" && t === "integer"));
    if (!ok) return [`${path}: expected ${allowed.join("|")}, got ${t}`];
  }
  if ("const" in schema && JSON.stringify(schema["const"]) !== JSON.stringify(value)) errs.push(`${path}: expected const ${JSON.stringify(schema["const"])}`);
  if (schema["enum"] && !(schema["enum"] as unknown[]).some((x) => JSON.stringify(x) === JSON.stringify(value))) errs.push(`${path}: ${JSON.stringify(value)} not in enum`);
  if (typeof schema["minimum"] === "number" && typeof value === "number" && value < schema["minimum"]) errs.push(`${path}: below minimum`);
  if (typeof schema["pattern"] === "string" && typeof value === "string" && !new RegExp(schema["pattern"]).test(value)) errs.push(`${path}: does not match ${schema["pattern"]}`);
  if (Array.isArray(value)) {
    if (typeof schema["minItems"] === "number" && value.length < schema["minItems"]) errs.push(`${path}: too few items`);
    if (typeof schema["maxItems"] === "number" && value.length > schema["maxItems"]) errs.push(`${path}: too many items`);
    if (schema["items"]) value.forEach((v, i) => errs.push(...validate(schema["items"] as Schema, v, `${path}[${i}]`, root)));
  }
  if (t === "object") {
    const o = value as Record<string, unknown>;
    const props = (schema["properties"] ?? {}) as Record<string, Schema>;
    for (const r of (schema["required"] ?? []) as string[]) if (!(r in o)) errs.push(`${path}: missing ${r}`);
    for (const [k, v] of Object.entries(o)) {
      if (props[k]) errs.push(...validate(props[k]!, v, `${path}.${k}`, root));
      else if (schema["additionalProperties"] === false) errs.push(`${path}: unexpected property ${k}`);
      else if (typeof schema["additionalProperties"] === "object") errs.push(...validate(schema["additionalProperties"] as Schema, v, `${path}.${k}`, root));
    }
  }
  if (schema["oneOf"]) {
    const n = (schema["oneOf"] as Schema[]).filter((s) => validate(s, value, path, root).length === 0).length;
    if (n !== 1) errs.push(`${path}: matches ${n} of oneOf, expected 1`);
  }
  for (const s of (schema["allOf"] ?? []) as Schema[]) errs.push(...validate(s, value, path, root));
  if (schema["if"]) {
    const cond = validate(schema["if"] as Schema, value, path, root).length === 0;
    if (cond && schema["then"]) errs.push(...validate(schema["then"] as Schema, value, path, root));
    if (!cond && schema["else"]) errs.push(...validate(schema["else"] as Schema, value, path, root));
  }
  return errs;
}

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
