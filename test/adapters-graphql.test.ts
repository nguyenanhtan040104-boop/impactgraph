import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { applyFrameworkAdapters, buildFlow, buildIndex, extractGraph, loadProject, search } from "../src/index.js";
import { validate, type Schema } from "../src/util/jsonschema.js";

const FIXTURE = resolve("fixtures/graphql-fields");
const GRAPH_SCHEMA = JSON.parse(readFileSync(resolve("schemas/graph.schema.json"), "utf8")) as Schema;

test("graphql-fields adapter: links @Field getters and @ResolveField to matching resolvers without cross-type FPs", () => {
  const project = loadProject({ root: FIXTURE, tsconfig: "tsconfig.json" });
  const index = buildIndex(project);
  const core = extractGraph(project, index);
  const graph = applyFrameworkAdapters(project, index, core, ["graphql-fields"]);

  assert.deepEqual(validate(GRAPH_SCHEMA, graph, "$", GRAPH_SCHEMA), []);

  const fwEdges = graph.edges.filter((e) => e.origin === "framework");
  assert.ok(fwEdges.length > 0);
  for (const e of fwEdges) {
    assert.notEqual(e.confidence, "confirmed");
    assert.equal(e.reason, "graphql-field-serialization");
    assert.equal(e.provenance.provider, "adapter:graphql-fields");
  }

  const flow = buildFlow(graph);
  const activeOrder = "sym:src/order.resolver.ts#OrderResolver.activeOrder";
  const addItem = "sym:src/order.resolver.ts#OrderResolver.addItem";
  const activeCustomer = "sym:src/order.resolver.ts#OrderResolver.activeCustomer";
  const orderTotal = "sym:src/order.entity.ts#Order.total";
  const orderSecret = "sym:src/order.entity.ts#Order.internalSecret";
  const formattedTotal = "sym:src/order.resolver.ts#OrderResolver.formattedTotal";
  const customerFullName = "sym:src/order.entity.ts#Customer.fullName";

  // Order.total (zero static reads!) reaches both activeOrder (@Query(() => Order)) and addItem (Promise<Order>),
  // at strongly_supported (never confirmed), and does NOT reach activeCustomer.
  const totalRes = search(flow, orderTotal);
  assert.equal(totalRes.level.get(activeOrder), "strongly_supported");
  assert.equal(totalRes.level.get(addItem), "strongly_supported");
  assert.equal(totalRes.level.get(activeCustomer), undefined);

  // @ResolveField formattedTotal on @Resolver(() => Order) reaches activeOrder and addItem, NOT activeCustomer.
  const rfRes = search(flow, formattedTotal);
  assert.equal(rfRes.level.get(activeOrder), "strongly_supported");
  assert.equal(rfRes.level.get(addItem), "strongly_supported");
  assert.equal(rfRes.level.get(activeCustomer), undefined);

  // Private getter Order.internalSecret and un-decorated @ObjectType getter Customer.unexposedHelper must NOT be linked.
  const unexposedHelper = "sym:src/order.entity.ts#Customer.unexposedHelper";
  assert.equal(fwEdges.some((e) => e.to === orderSecret), false);
  assert.equal(fwEdges.some((e) => e.to === unexposedHelper), false, "un-decorated @ObjectType getter must not be serialized");

  // Customer.fullName (@Field) and schema-first @Resolver('Customer') @ResolveField displayName reach activeCustomer ONLY.
  const custRes = search(flow, customerFullName);
  assert.equal(custRes.level.get(activeCustomer), "strongly_supported");
  assert.equal(custRes.level.get(activeOrder), undefined);
  assert.equal(custRes.level.get(addItem), undefined);

  const displayName = "sym:src/order.resolver.ts#CustomerFieldResolver.displayName";
  const dnRes = search(flow, displayName);
  assert.equal(dnRes.level.get(activeCustomer), "strongly_supported");
  assert.equal(dnRes.level.get(activeOrder), undefined);
});
