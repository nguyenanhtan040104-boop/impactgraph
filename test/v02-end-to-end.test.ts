import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { analyzeFull } from "../src/index.js";
import { validate, type Schema } from "../src/util/jsonschema.js";

const GRAPH_SCHEMA = JSON.parse(readFileSync(resolve("schemas/graph.schema.json"), "utf8")) as Schema;
const REPORT_SCHEMA = JSON.parse(readFileSync(resolve("schemas/report.schema.json"), "utf8")) as Schema;

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-C", cwd, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "core.autocrlf=false", ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function writeFiles(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(resolve(full, ".."), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
}

test("v0.2 end-to-end (real git repo): opt-in adapters recover DI/ORM/GraphQL impacts at strongly_supported with 0 FPs on cosmetic/unrelated changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-v02-e2e-"));
  try {
    writeFiles(dir, {
      "tsconfig.json": JSON.stringify({
        compilerOptions: {
          target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext",
          strict: true, experimentalDecorators: true, noEmit: true,
        },
        include: ["src/**/*.ts"],
      }, null, 2),
      ".impactgraph/journeys/checkout.yml": [
        "version: 1",
        "journey: checkout",
        "criticality: high",
        "steps:",
        "  - name: place_order",
        "    entrypoint: OrderResolver.placeOrder",
        "    file: src/order.resolver.ts",
      ].join("\n") + "\n",
      "src/shims.ts": [
        "export const APP_GUARD = 'APP_GUARD';",
        "export function Module(_m: { providers?: unknown[] }): ClassDecorator { return () => {}; }",
        "export function Injectable(): ClassDecorator { return () => {}; }",
        "export function Entity(): ClassDecorator { return () => {}; }",
        "export function EventSubscriber(): ClassDecorator { return () => {}; }",
        "export function ObjectType(): ClassDecorator { return () => {}; }",
        "export function Field(): MethodDecorator & PropertyDecorator { return () => {}; }",
        "export function Resolver(_t?: () => unknown): ClassDecorator { return () => {}; }",
        "export function Mutation(_t?: () => unknown): MethodDecorator { return () => {}; }",
        "export interface Repository<T> { save(e: T): Promise<T>; }",
      ].join("\n") + "\n",
      "src/auth.guard.ts": [
        "import { Injectable } from './shims.js';",
        "@Injectable()",
        "export class AuthGuard {",
        "  canActivate(token: string): boolean { return token.length > 0; }",
        "}",
      ].join("\n") + "\n",
      "src/order.entity.ts": [
        "import { Entity, Field, ObjectType } from './shims.js';",
        "@Entity()",
        "@ObjectType()",
        "export class Order {",
        "  subTotal = 100;",
        "  @Field()",
        "  get total(): number { return this.subTotal; }",
        "}",
      ].join("\n") + "\n",
      "src/order.subscriber.ts": [
        "import { EventSubscriber } from './shims.js';",
        "import { Order } from './order.entity.js';",
        "@EventSubscriber()",
        "export class OrderSubscriber {",
        "  listenTo(): typeof Order { return Order; }",
        "  afterInsert(_o: Order): void { /* audit */ }",
        "}",
      ].join("\n") + "\n",
      "src/order.resolver.ts": [
        "import { Mutation, Resolver, type Repository } from './shims.js';",
        "import { Order } from './order.entity.js';",
        "@Resolver(() => Order)",
        "export class OrderResolver {",
        "  constructor(private readonly repo: Repository<Order>) {}",
        "  @Mutation(() => Order)",
        "  async placeOrder(): Promise<Order> { return this.repo.save(new Order()); }",
        "}",
      ].join("\n") + "\n",
      "src/app.module.ts": [
        "import { APP_GUARD, Module } from './shims.js';",
        "import { AuthGuard } from './auth.guard.js';",
        "@Module({ providers: [{ provide: APP_GUARD, useClass: AuthGuard }] })",
        "export class AppModule {}",
      ].join("\n") + "\n",
      "src/unrelated.ts": "export function unrelatedHelper(x: number): number { return x + 1; }\n",
    });

    git(dir, "init", "-b", "main");
    git(dir, "add", "-A");
    git(dir, "commit", "-m", "base");

    const runCase = (
      adapters: string[],
      file: string,
      transform: (s: string) => string,
    ): { level: string; fwConfirmed: number } => {
      git(dir, "checkout", "-f", "main");
      git(dir, "clean", "-fd");
      if (adapters.length > 0) {
        writeFileSync(
          join(dir, ".impactgraph/config.yml"),
          `version: 1\nadapters:\n${adapters.map((a) => `  - ${a}`).join("\n")}\n`,
        );
      }
      const p = join(dir, file);
      writeFileSync(p, transform(readFileSync(p, "utf8")));
      const { report, graph } = analyzeFull({ cwd: dir, baseRef: "main" });
      assert.deepEqual(validate(GRAPH_SCHEMA, graph, "$", GRAPH_SCHEMA), []);
      assert.deepEqual(validate(REPORT_SCHEMA, report, "$", REPORT_SCHEMA), []);
      const fwConfirmed = graph.edges.filter((e) => e.origin === "framework" && e.confidence === "confirmed").length;
      const step = report.journeyImpacts.find((j) => j.journey === "checkout" && j.step === "place_order");
      assert.ok(step);
      return { level: step.level, fwConfirmed };
    };

    const ALL = ["nestjs-di", "typeorm-subscribers", "graphql-fields"];

    // 1. NestJS APP_GUARD change: missed without adapters -> strongly_supported with adapters (never confirmed).
    assert.equal(runCase([], "src/auth.guard.ts", (s) => s.replace("token.length > 0", "token.length > 3")).level, "no-evidence");
    const diOn = runCase(ALL, "src/auth.guard.ts", (s) => s.replace("token.length > 0", "token.length > 3"));
    assert.equal(diOn.level, "strongly_supported");
    assert.equal(diOn.fwConfirmed, 0);

    // 2. TypeORM @EventSubscriber change: missed without adapters -> strongly_supported with adapters.
    assert.equal(runCase([], "src/order.subscriber.ts", (s) => s.replace("/* audit */", "void _o;")).level, "no-evidence");
    const ormOn = runCase(ALL, "src/order.subscriber.ts", (s) => s.replace("/* audit */", "void _o;"));
    assert.equal(ormOn.level, "strongly_supported");
    assert.equal(ormOn.fwConfirmed, 0);

    // 3. GraphQL @Field getter change (0 static reads): missed without adapters -> strongly_supported with adapters.
    assert.equal(runCase([], "src/order.entity.ts", (s) => s.replace("this.subTotal", "this.subTotal + 1")).level, "no-evidence");
    const gqlOn = runCase(ALL, "src/order.entity.ts", (s) => s.replace("this.subTotal", "this.subTotal + 1"));
    assert.equal(gqlOn.level, "strongly_supported");
    assert.equal(gqlOn.fwConfirmed, 0);

    // 4. Cosmetic change on AuthGuard: stays no-evidence even with all adapters ON (0 FP).
    assert.equal(runCase(ALL, "src/auth.guard.ts", (s) => "// comment\n" + s).level, "no-evidence");

    // 5. Unrelated helper change: stays no-evidence even with all adapters ON (0 FP).
    assert.equal(runCase(ALL, "src/unrelated.ts", (s) => s.replace("x + 1", "x + 2")).level, "no-evidence");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
