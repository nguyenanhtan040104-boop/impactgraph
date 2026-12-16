import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { applyFrameworkAdapters, buildFlow, buildIndex, canonicalJson, extractGraph, loadProject, search } from "../src/index.js";
import { validate, type Schema } from "../src/util/jsonschema.js";

const FIXTURE = resolve("fixtures/typeorm-subscribers");
const GRAPH_SCHEMA = JSON.parse(readFileSync(resolve("schemas/graph.schema.json"), "utf8")) as Schema;

test("typeorm-subscribers adapter: links @EventSubscriber and @Entity hooks by operation without cross-entity or non-ORM FPs", () => {
  const project = loadProject({ root: FIXTURE, tsconfig: "tsconfig.json" });
  const index = buildIndex(project);
  const core = extractGraph(project, index);
  const graph = applyFrameworkAdapters(project, index, core, ["typeorm-subscribers"]);
  const graph2 = applyFrameworkAdapters(project, index, core, ["typeorm-subscribers"]);
  assert.equal(canonicalJson(graph), canonicalJson(graph2), "adapter output must be byte-identical across runs");

  assert.deepEqual(validate(GRAPH_SCHEMA, graph, "$", GRAPH_SCHEMA), []);

  const fwEdges = graph.edges.filter((e) => e.origin === "framework");
  assert.ok(fwEdges.length > 0);
  for (const e of fwEdges) {
    assert.notEqual(e.confidence, "confirmed");
    assert.equal(e.reason, "orm-entity-lifecycle");
    assert.equal(e.provenance.provider, "adapter:typeorm-subscribers");
  }

  const flow = buildFlow(graph);
  const createOrder = "sym:src/order.service.ts#OrderService.createOrder";
  const loadOrder = "sym:src/order.service.ts#OrderService.loadOrder";
  const deleteOrder = "sym:src/order.service.ts#OrderService.deleteOrder";
  const hardDeleteOrder = "sym:src/order.service.ts#OrderService.hardDeleteOrder";
  const saveViaManager = "sym:src/order.service.ts#OrderService.saveViaManager";
  const writeAudit = "sym:src/order.service.ts#OrderService.writeAudit";
  const nonOrmCalls = "sym:src/order.service.ts#OrderService.nonOrmCalls";

  const afterInsert = "sym:src/subscribers.ts#OrderSubscriber.afterInsert";
  const beforeRemove = "sym:src/subscribers.ts#OrderSubscriber.beforeRemove";
  const normalizeTotal = "sym:src/entities.ts#Order.normalizeTotal";
  const hydrateCache = "sym:src/entities.ts#Order.hydrateCache";

  // afterInsert + @BeforeInsert fire on save (both repo.save and manager.save), NOT on findOne/remove/AuditLog.save/cache.save.
  const aiRes = search(flow, afterInsert);
  assert.equal(aiRes.level.get(createOrder), "strongly_supported");
  assert.equal(aiRes.level.get(saveViaManager), "strongly_supported");
  assert.equal(aiRes.level.get(loadOrder), undefined);
  assert.equal(aiRes.level.get(deleteOrder), undefined);
  assert.equal(aiRes.level.get(writeAudit), undefined);
  assert.equal(aiRes.level.get(nonOrmCalls), undefined, "cache.save(order) must not trigger TypeORM subscriber");

  const biRes = search(flow, normalizeTotal);
  assert.equal(biRes.level.get(createOrder), "strongly_supported");
  assert.equal(biRes.level.get(saveViaManager), "strongly_supported");
  assert.equal(biRes.level.get(writeAudit), undefined);
  assert.equal(biRes.level.get(nonOrmCalls), undefined);

  // beforeRemove fires on remove(), NOT on repo.delete(), Map.delete(), save(), or findOne().
  const brRes = search(flow, beforeRemove);
  assert.equal(brRes.level.get(deleteOrder), "strongly_supported");
  assert.equal(brRes.level.get(hardDeleteOrder), undefined, "repo.delete() does not fire TypeORM beforeRemove");
  assert.equal(brRes.level.get(nonOrmCalls), undefined, "Map.delete() must not trigger TypeORM beforeRemove");
  assert.equal(brRes.level.get(createOrder), undefined);

  // @AfterLoad fires on findOne(), NOT on Array.find() or save() or AuditLog.save().
  const alRes = search(flow, hydrateCache);
  assert.equal(alRes.level.get(loadOrder), "strongly_supported");
  assert.equal(alRes.level.get(nonOrmCalls), undefined, "Array<Order>.find() must not trigger TypeORM @AfterLoad");
  assert.equal(alRes.level.get(createOrder), undefined);
  assert.equal(alRes.level.get(writeAudit), undefined);

  // DynamicSubscriber and GlobalSubscriber (no listenTo) emit zero edges and record 2 namespaced unresolved sites.
  const dynAfterInsert = "sym:src/subscribers.ts#DynamicSubscriber.afterInsert";
  const globAfterInsert = "sym:src/subscribers.ts#GlobalSubscriber.afterInsert";
  assert.equal(fwEdges.some((e) => e.to === dynAfterInsert || e.to === globAfterInsert), false);
  const ormUnresolved = graph.unresolved.filter((u) => u.provenance.provider === "adapter:typeorm-subscribers");
  assert.equal(ormUnresolved.length, 2);
  for (const u of ormUnresolved) assert.ok(u.id.startsWith("u:adapter:typeorm-subscribers:"));
});
