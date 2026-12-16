import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import {
  applyFrameworkAdapters, buildFlow, buildIndex, canonicalJson, extractGraph, loadConfig, loadProject, search,
  type FrameworkAdapter, type Graph,
} from "../src/index.js";
import { validate, type Schema } from "../src/util/jsonschema.js";

const FIXTURE = resolve("fixtures/nestjs-di");
const GRAPH_SCHEMA = JSON.parse(readFileSync(resolve("schemas/graph.schema.json"), "utf8")) as Schema;

test("adapters default off: empty adapter list returns byte-identical graph with zero framework edges", () => {
  const project = loadProject({ root: FIXTURE, tsconfig: "tsconfig.json" });
  const index = buildIndex(project);
  const core = extractGraph(project, index);
  const after = applyFrameworkAdapters(project, index, core, []);
  assert.equal(after, core);
  assert.equal(canonicalJson(after), canonicalJson(core));
  assert.equal(after.edges.filter((e) => e.origin === "framework").length, 0);
});

test("nestjs-di adapter: resolves APP_GUARD, @UseGuards, and single-provider @Inject at strongly_supported (never confirmed)", () => {
  const project = loadProject({ root: FIXTURE, tsconfig: "tsconfig.json" });
  const index = buildIndex(project);
  const core = extractGraph(project, index);
  const graph = applyFrameworkAdapters(project, index, core, ["nestjs-di"]);

  // Full JSON schema validation on the adapter-enriched graph.
  const schemaProblems = validate(GRAPH_SCHEMA, graph, "$", GRAPH_SCHEMA);
  assert.deepEqual(schemaProblems, [], `graph.schema.json errors: ${schemaProblems.join("; ")}`);

  const fwEdges = graph.edges.filter((e) => e.origin === "framework");
  assert.ok(fwEdges.length > 0, "expected framework edges from nestjs-di");
  for (const e of fwEdges) {
    assert.notEqual(e.confidence, "confirmed", `framework edge ${e.id} must never be confirmed`);
    assert.equal(e.reason, "di-resolution");
    assert.equal(e.provenance.provider, "adapter:nestjs-di");
  }

  const flow = buildFlow(graph);
  const checkoutId = "sym:src/order.controller.ts#OrderController.checkout";
  const checkoutAliasId = "sym:src/order.controller.ts#OrderController.checkoutViaAlias";
  const refundId = "sym:src/order.controller.ts#OrderController.refund";
  const privateHelperId = "sym:src/order.controller.ts#OrderController.formatAmount";
  const authGuardCanActivate = "sym:src/guards.ts#AuthGuard.canActivate";
  const roleGuardCanActivate = "sym:src/guards.ts#RoleGuard.canActivate";
  const stripeCharge = "sym:src/services.ts#StripeGateway.charge";

  // 1. Global APP_GUARD -> reaches public controller methods at strongly_supported (NOT confirmed), and skips private helpers.
  const authRes = search(flow, authGuardCanActivate);
  assert.equal(authRes.level.get(checkoutId), "strongly_supported");
  assert.equal(authRes.level.get(refundId), "strongly_supported");
  assert.equal(authRes.level.get(privateHelperId), undefined, "APP_GUARD must not attach to private helper methods");

  // 2. Method @UseGuards(RoleGuard) -> reaches refund at strongly_supported, NOT checkout.
  const roleRes = search(flow, roleGuardCanActivate);
  assert.equal(roleRes.level.get(refundId), "strongly_supported");
  assert.equal(roleRes.level.get(checkoutId), undefined);

  // 3. Single-provider @Inject(PAYMENT_TOKEN) and transitive useExisting (ALT_PAYMENT_TOKEN -> PAYMENT_TOKEN -> StripeGateway).
  const stripeRes = search(flow, stripeCharge);
  assert.equal(stripeRes.level.get(checkoutId), "strongly_supported");
  assert.equal(stripeRes.level.get(checkoutAliasId), "strongly_supported");
});

test("nestjs-di adapter: ambiguous multi-provider and dynamic useFactory emit zero DI edges and record unresolved sites", () => {
  const project = loadProject({ root: FIXTURE, tsconfig: "tsconfig.json" });
  const index = buildIndex(project);
  const core = extractGraph(project, index);
  const graph = applyFrameworkAdapters(project, index, core, ["nestjs-di"]);

  const fwEdges = graph.edges.filter((e) => e.origin === "framework");
  const badTargets = [
    "sym:src/services.ts#SmtpMailer",
    "sym:src/services.ts#SmtpMailer.send",
    "sym:src/services.ts#MockMailer",
    "sym:src/services.ts#MockMailer.send",
    "sym:src/services.ts#DynamicCache",
    "sym:src/services.ts#DynamicCache.get",
  ];
  for (const t of badTargets) {
    assert.equal(
      fwEdges.some((e) => e.to === t),
      false,
      `ambiguous/dynamic provider ${t} must not have a framework DI edge`,
    );
  }

  const diUnresolved = graph.unresolved.filter((u) => u.provenance.provider === "adapter:nestjs-di");
  assert.equal(diUnresolved.length, 2, "expected 2 unresolved sites for ambiguous MAILER_TOKEN and dynamic CACHE_TOKEN");
  for (const u of diUnresolved) {
    assert.ok(u.id.startsWith("u:adapter:nestjs-di:"), `adapter site id must be namespaced: ${u.id}`);
  }
  // Core graph must not be mutated in place.
  assert.equal(core.edges.filter((e) => e.origin === "framework").length, 0);
  assert.equal(core.unresolved.filter((u) => u.provenance.provider === "adapter:nestjs-di").length, 0);
});

test("engine trust-ceiling invariant: framework edge trying to emit confirmed is clamped in both applyFrameworkAdapters and buildFlow", () => {
  const project = loadProject({ root: FIXTURE, tsconfig: "tsconfig.json" });
  const index = buildIndex(project);
  const core = extractGraph(project, index);

  const from = "sym:src/order.controller.ts#OrderController.checkout";
  const to = "sym:src/guards.ts#RoleGuard.canActivate";
  const buggyAdapter: FrameworkAdapter = {
    id: "nestjs-di",
    reasonCode: "di-resolution",
    extract: () => ({
      edges: [{
        id: `e:calls:${from}>${to}@src/order.controller.ts:1:1`,
        type: "calls",
        from,
        to,
        // Deliberately buggy adapter claiming `confirmed`: engine MUST clamp this!
        confidence: "confirmed",
        reason: "di-resolution",
        evidence: {
          kind: "call-site",
          file: "src/order.controller.ts",
          range: { start: { line: 1, col: 1 }, end: { line: 1, col: 5 } },
          excerpt: "test",
          excerptSha256: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
        },
        method: "buggy-test",
      }],
      unresolved: [],
    }),
  };

  const clampedGraph = applyFrameworkAdapters(project, index, core, [], [buggyAdapter]);
  const added = clampedGraph.edges.find((e) => e.id === `e:calls:${from}>${to}@src/order.controller.ts:1:1`);
  assert.ok(added, "expected edge from buggyAdapter");
  assert.equal(added.origin, "framework");
  assert.equal(added.confidence, "strongly_supported", "applyFrameworkAdapters must clamp confirmed -> strongly_supported");

  // Even if a hand-crafted graph bypasses applyFrameworkAdapters with origin="framework" & confidence="confirmed",
  // buildFlow() MUST still clamp the hop below confirmed.
  const tampered: Graph = {
    ...clampedGraph,
    edges: clampedGraph.edges.map((e) => (e.id === added.id ? { ...e, confidence: "confirmed" as const } : e)),
  };
  const flow = buildFlow(tampered);
  const res = search(flow, to);
  assert.equal(res.level.get(from), "strongly_supported", "buildFlow must clamp framework edge below confirmed");
});

test("config validation: accepts adapters: [nestjs-di] and rejects unknown adapter names", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-cfg-adapters-"));
  try {
    mkdirSync(join(dir, ".impactgraph"), { recursive: true });
    writeFileSync(join(dir, ".impactgraph/config.yml"), "version: 1\nadapters:\n  - nestjs-di\n");
    const okCfg = loadConfig(dir);
    assert.deepEqual(okCfg.adapters, ["nestjs-di"]);

    writeFileSync(join(dir, ".impactgraph/config.yml"), "version: 1\nadapters:\n  - nonexistent-adapter\n");
    assert.throws(() => loadConfig(dir), /unknown adapter "nonexistent-adapter"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
