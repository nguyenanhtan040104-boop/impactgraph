import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { version } from "../src/cli/main.js";
import { TOOL_VERSION } from "../src/index.js";

const bin = fileURLToPath(new URL("../src/cli/main.js", import.meta.url));

test("--version prints the package version", () => {
  const out = execFileSync(process.execPath, [bin, "--version"], { encoding: "utf8" }).trim();
  assert.equal(out, version());
});

test("the package version equals the tool version written into graph.json and report.json", () => {
  assert.equal(version(), TOOL_VERSION);
});

test("unknown command exits 2 with a message", () => {
  const r = spawnSync(process.execPath, [bin, "nope"], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /error\[USAGE\]/);
});

test("runs on Node 22 or newer", () => {
  assert.ok(Number(process.versions.node.split(".")[0]) >= 22);
});
