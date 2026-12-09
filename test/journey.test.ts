import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { TestRepo } from "./helpers/repo.js";
import { closestMatches, parseJourneyFile } from "../src/index.js";

const SHOP = fileURLToPath(new URL("../../fixtures/shop", import.meta.url));
const BIN = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));

function cli(dir: string, ...args: string[]): { status: number | null; out: string; err: string } {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd: dir, encoding: "utf8" });
  return { status: r.status, out: r.stdout, err: r.stderr };
}

function shop(t: test.TestContext): TestRepo {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cpSync(SHOP, r.dir, { recursive: true });
  // Two modules declaring the same top-level name, for J008.
  r.write("src/dup/a.ts", "export function dupe(): number {\n  return 1;\n}\n");
  r.write("src/dup/b.ts", "export function dupe(): number {\n  return 2;\n}\n");
  r.commitAll("base");
  return r;
}

const VALID = `version: 1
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

// ---------------------------------------------------------------------------------------------------------
// AC-01
// ---------------------------------------------------------------------------------------------------------

test("AC-01: init twice in an empty git repo creates once, then skips and names what it skipped", (t) => {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  const first = cli(r.dir, "init");
  assert.equal(first.status, 0);
  assert.match(first.out, /created \.impactgraph\/config\.yml/);
  assert.match(first.out, /created \.impactgraph\/journeys\/example\.yml/);
  const config = r.read(".impactgraph/config.yml");
  const example = r.read(".impactgraph/journeys/example.yml");
  const second = cli(r.dir, "init");
  assert.equal(second.status, 0);
  assert.doesNotMatch(second.out, /created/);
  assert.match(second.out, /skipped \.impactgraph\/config\.yml/);
  assert.match(second.out, /skipped \.impactgraph\/journeys\/example\.yml/);
  assert.equal(r.read(".impactgraph/config.yml"), config);
  assert.equal(r.read(".impactgraph/journeys/example.yml"), example);
});

test("init never overwrites an edited file, and --dir targets another directory", (t) => {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  r.write(".impactgraph/config.yml", "version: 1\ntsconfig: custom.json\n");
  const res = cli(process.cwd(), "init", "--dir", r.dir);
  assert.equal(res.status, 0);
  assert.equal(r.read(".impactgraph/config.yml"), "version: 1\ntsconfig: custom.json\n");
  assert.ok(existsSync(join(r.dir, ".impactgraph/journeys/example.yml")));
});

test("a freshly initialized project validates: the example declares nothing and is reported as a note", (t) => {
  const r = shop(t);
  assert.equal(cli(r.dir, "init").status, 0);
  const v = cli(r.dir, "journey", "validate");
  assert.equal(v.status, 0, v.err);
  assert.match(v.out, /contains only comments/);
});

// ---------------------------------------------------------------------------------------------------------
// AC-02: one valid file and nine invalid files, one per code, each through the real CLI
// ---------------------------------------------------------------------------------------------------------

const INVALID: Record<string, { text: string; line?: number }> = {
  J001: { text: "version: 1\njourney: checkout\nsteps: [\n", line: 4 },
  J002: { text: VALID.replace("version: 1", "version: 2"), line: 1 },
  J003: { text: VALID.replace("criticality: high", "criticallity: high"), line: 4 },
  J004: { text: "version: 1\njourney: checkout\nsteps: []\n", line: 3 },
  J005: { text: VALID.replace("name: calculate_total", "name: add_to_cart"), line: 8 },
  J006: { text: VALID.replace("criticality: high", "criticality: urgent"), line: 4 },
  J007: { text: VALID.replace("PaymentService.charge", "PaymentSvc.charge"), line: 11 },
  J008: { text: "version: 1\njourney: dup\nsteps:\n  - name: s\n    entrypoint: dupe\n", line: 5 },
  J009: { text: VALID.replace("src/payment/payment-service.ts", "src/payment/missing.ts"), line: 12 },
};

test("AC-02: the valid journey passes with exit 0", (t) => {
  const r = shop(t);
  r.write(".impactgraph/journeys/valid.yml", VALID);
  const v = cli(r.dir, "journey", "validate");
  assert.equal(v.status, 0, v.err);
  assert.match(v.out, /1 journey file valid/);
});

for (const [code, c] of Object.entries(INVALID)) {
  test(`AC-02: ${code} file yields exactly ${code}, with its line, and exit 2`, (t) => {
    const r = shop(t);
    r.write(`.impactgraph/journeys/bad.yml`, c.text);
    const v = cli(r.dir, "journey", "validate", ".impactgraph/journeys/bad.yml");
    assert.equal(v.status, 2, v.out + v.err);
    const codes = [...v.err.matchAll(/error\[(J\d{3})\]/g)].map((m) => m[1]);
    assert.deepEqual(codes, [code], v.err);
    if (c.line !== undefined) assert.match(v.err, new RegExp(`bad\\.yml:${c.line}:`), v.err);
  });
}

test("J007 names the closest match in the form of MVP_SPEC 7", (t) => {
  const r = shop(t);
  r.write(".impactgraph/journeys/bad.yml", INVALID["J007"]!.text);
  const v = cli(r.dir, "journey", "validate");
  assert.match(v.err, /error\[J007\] \.impactgraph\/journeys\/bad.yml:11: entrypoint "PaymentSvc\.charge" not found\. Did you mean "PaymentService\.charge"\?/);
});

test("JSON journeys load the same way and report line numbers", (t) => {
  const r = shop(t);
  const json = JSON.stringify({ version: 1, journey: "pay", steps: [{ name: "charge", entrypoint: "PaymentService.charge" }] }, null, 2);
  r.write(".impactgraph/journeys/pay.json", json);
  assert.equal(cli(r.dir, "journey", "validate").status, 0);
  r.write(".impactgraph/journeys/pay.json", json.replace("PaymentService.charge", "PaymentService.chrage"));
  const v = cli(r.dir, "journey", "validate");
  assert.equal(v.status, 2);
  assert.match(v.err, /pay\.json:\d+: entrypoint "PaymentService\.chrage" not found\. Did you mean "PaymentService\.charge"\?/);
});

test("J008 is fixed by `file`, and J005 also covers a journey name used in two files", (t) => {
  const r = shop(t);
  r.write(".impactgraph/journeys/ok.yml", "version: 1\njourney: dup\nsteps:\n  - name: s\n    entrypoint: dupe\n    file: src/dup/a.ts\n");
  assert.equal(cli(r.dir, "journey", "validate").status, 0);
  r.write(".impactgraph/journeys/other.yml", "version: 1\njourney: dup\nsteps:\n  - name: t\n    entrypoint: dupe\n    file: src/dup/b.ts\n");
  const v = cli(r.dir, "journey", "validate");
  assert.equal(v.status, 2);
  assert.deepEqual([...v.err.matchAll(/error\[(J\d{3})\]/g)].map((m) => m[1]), ["J005"]);
});

test("every problem in a file is reported, one error per problem", () => {
  const text = "version: 3\njourney: Bad-Name\ncriticality: urgent\nstray: 1\nsteps:\n  - name: A\n    entrypoint: x\n";
  const r = parseJourneyFile("j.yml", text);
  assert.deepEqual(r.errors.map((e) => e.code).sort(), ["J002", "J003", "J006", "J006", "J006"]);
});

test("a step name must match ^[a-z][a-z0-9_]*$ (J006)", () => {
  const r = parseJourneyFile("j.yml", "version: 1\njourney: j\nsteps:\n  - name: 1st\n    entrypoint: a\n");
  assert.deepEqual(r.errors.map((e) => e.code), ["J006"]);
});

test("a configuration with an unknown field is a CONFIG error with exit 2", (t) => {
  const r = shop(t);
  r.write(".impactgraph/config.yml", "version: 1\nanalyses: {}\n");
  const v = cli(r.dir, "journey", "validate");
  assert.equal(v.status, 2);
  assert.match(v.err, /error\[CONFIG\].*unknown field "analyses"/);
});

test("closestMatches is deterministic and ignores far candidates", () => {
  assert.deepEqual(closestMatches("PaymentSvc.charge", ["PaymentService.charge", "OrderService.confirm", "StripeGateway.charge"]), ["PaymentService.charge"]);
  assert.deepEqual(closestMatches("zzzzzz", ["PaymentService.charge"]), []);
  assert.deepEqual(closestMatches("ab", ["ac", "aa", "ad"], 2), ["aa", "ac"]);
});

test("generated example is plain text without absolute paths", (t) => {
  const r = TestRepo.init();
  t.after(() => r.cleanup());
  cli(r.dir, "init");
  const text = readFileSync(join(r.dir, ".impactgraph/journeys/example.yml"), "utf8");
  assert.ok(!text.includes(r.dir));
});
