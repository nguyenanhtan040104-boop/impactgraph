import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { initProject, loadConfig, validateJourneys } from "../src/index.js";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-C", cwd, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "core.autocrlf=false", ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  });
}

test("init --auto on NestJS fixture discovers controller steps, detects nestjs-di adapter, and validates cleanly", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-init-auto-nest-"));
  try {
    cpSync(resolve("fixtures/nestjs-di"), dir, { recursive: true });
    git(dir, "init", "-b", "main");
    git(dir, "add", "-A");
    git(dir, "commit", "-m", "base");

    const res = initProject(dir, { auto: true });
    assert.equal(res.discoveredJourneys, 1);
    assert.equal(res.discoveredSteps, 3);
    assert.deepEqual(res.detectedAdapters, ["nestjs-di"]);
    assert.ok(existsSync(join(dir, ".impactgraph/config.yml")));
    assert.ok(existsSync(join(dir, ".impactgraph/journeys/auto-order_controller.yml")));

    const cfg = loadConfig(dir);
    assert.deepEqual(cfg.adapters, ["nestjs-di"]);

    const val = validateJourneys(dir, [], dir);
    assert.equal(val.ok, true, `expected valid auto-generated journeys: ${val.lines.join("\n")}`);

    // Running init --auto a second time never overwrites existing files.
    const res2 = initProject(dir, { auto: true });
    assert.equal(res2.created.length, 0);
    assert.ok(res2.skipped.includes(".impactgraph/config.yml"));
    assert.ok(res2.skipped.includes(".impactgraph/journeys/auto-order_controller.yml"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("init --auto discovers Express router handlers and Next.js App Router route.ts handlers", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-init-auto-http-"));
  try {
    mkdirSync(join(dir, "src/routes"), { recursive: true });
    mkdirSync(join(dir, "src/app/api/checkout"), { recursive: true });
    writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({
      compilerOptions: { target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", strict: true, noEmit: true },
      include: ["src/**/*.ts"],
    }));
    writeFileSync(join(dir, "src/routes/users.ts"), [
      "interface Router { get(p: string, h: () => void): void; post(p: string, h: () => void): void; }",
      "export function listUsers(): void {}",
      "export function createUser(): void {}",
      "export function registerRoutes(router: Router): void {",
      "  router.get('/users', listUsers);",
      "  router.post('/users', createUser);",
      "}",
    ].join("\n") + "\n");
    writeFileSync(join(dir, "src/app/api/checkout/route.ts"), [
      "export async function POST(): Promise<string> { return 'ok'; }",
      "export async function GET(): Promise<string> { return 'status'; }",
      "export const DELETE = async (): Promise<string> => 'deleted';",
    ].join("\n") + "\n");

    git(dir, "init", "-b", "main");
    git(dir, "add", "-A");
    git(dir, "commit", "-m", "base");

    const res = initProject(dir, { auto: true });
    assert.equal(res.discoveredJourneys, 2);
    assert.equal(res.discoveredSteps, 5);
    assert.deepEqual(res.detectedAdapters, []);
    assert.ok(readFileSync(join(dir, ".impactgraph/journeys/auto-users.yml"), "utf8").includes("listUsers"));
    const nextYml = readFileSync(join(dir, ".impactgraph/journeys/auto-api_checkout.yml"), "utf8");
    assert.ok(nextYml.includes("POST") && nextYml.includes("DELETE"));

    const val = validateJourneys(dir, [], dir);
    assert.equal(val.ok, true, `expected valid Express/Next.js journeys: ${val.lines.join("\n")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
