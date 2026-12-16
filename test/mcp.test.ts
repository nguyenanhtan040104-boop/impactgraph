import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { handleMcpMessage } from "../src/index.js";

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", ["-C", cwd, "-c", "user.name=test", "-c", "user.email=test@example.invalid", "-c", "core.autocrlf=false", ...args], {
    stdio: ["ignore", "pipe", "pipe"],
  });
}

test("mcp stdio server: initialize, tools/list, validate_journeys, and analyze over real JSON-RPC stdio", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-mcp-e2e-"));
  try {
    cpSync(resolve("examples/shop"), dir, { recursive: true });
    git(dir, "init", "-b", "main");
    git(dir, "add", "-A");
    git(dir, "commit", "-m", "base");
    // Edit roundCurrency in working tree so checkout/calculate_total becomes CONFIRMED.
    const moneyPath = join(dir, "src/util/money.ts");
    writeFileSync(moneyPath, readFileSync(moneyPath, "utf8").replace("value * 100", "value * 1000"));

    // Unit checks: notifications return null, malformed inputs return -32600, client responses drop silently,
    // unknown methods return -32601, protocol 2025-03-26 echoes cleanly, and flag-like baseRef is rejected.
    assert.equal(handleMcpMessage({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
    assert.equal(handleMcpMessage(null)?.error?.code, -32600);
    assert.equal(handleMcpMessage({ jsonrpc: "2.0", id: 1, result: {} }), null);
    const unk = handleMcpMessage({ jsonrpc: "2.0", id: 99, method: "nope/unknown" });
    assert.equal(unk?.error?.code, -32601);
    const neg = handleMcpMessage({ jsonrpc: "2.0", id: 100, method: "initialize", params: { protocolVersion: "2025-03-26" } }) as { result: { protocolVersion: string } };
    assert.equal(neg.result.protocolVersion, "2025-03-26");
    const badRef = handleMcpMessage({ jsonrpc: "2.0", id: 101, method: "tools/call", params: { name: "impactgraph_analyze", arguments: { baseRef: "--all", cwd: dir } } }) as { result: { isError: boolean } };
    assert.equal(badRef.result.isError, true);

    // Real stdio subprocess check via CLI `impactgraph mcp`.
    const cli = resolve("dist/src/cli/main.js");
    const child = spawn(process.execPath, [cli, "mcp"], { cwd: dir, stdio: ["pipe", "pipe", "pipe"] });
    const responses: Array<Record<string, unknown>> = [];
    let buf = "";

    const done = new Promise<void>((resolveDone, rejectDone) => {
      child.stdout.on("data", (chunk: Buffer) => {
        buf += chunk.toString("utf8");
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? "";
        for (const l of lines) {
          if (!l.trim()) continue;
          responses.push(JSON.parse(l) as Record<string, unknown>);
          if (responses.length === 4) child.stdin.end();
        }
      });
      child.on("error", rejectDone);
      child.on("close", (code) => {
        if (responses.length < 4) rejectDone(new Error(`mcp exited early with code ${code}, responses=${responses.length}`));
        else resolveDone();
      });
    });

    const send = (obj: unknown): void => { child.stdin.write(JSON.stringify(obj) + "\n"); };
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1.0" } } });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "impactgraph_validate_journeys", arguments: { cwd: dir } } });
    send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "impactgraph_analyze", arguments: { cwd: dir, baseRef: "main" } } });

    await done;

    const r1 = responses.find((r) => r["id"] === 1) as { result: { serverInfo: { name: string } } };
    assert.equal(r1.result.serverInfo.name, "impactgraph");

    const r2 = responses.find((r) => r["id"] === 2) as { result: { tools: Array<{ name: string }> } };
    assert.deepEqual(r2.result.tools.map((t) => t.name), ["impactgraph_analyze", "impactgraph_validate_journeys", "impactgraph_explain"]);

    const r3 = responses.find((r) => r["id"] === 3) as { result: { isError?: boolean; content: Array<{ text: string }> } };
    assert.equal(r3.result.isError, undefined);

    const r4 = responses.find((r) => r["id"] === 4) as { result: { isError?: boolean; content: Array<{ text: string }> } };
    assert.equal(r4.result.isError, undefined);
    assert.ok(r4.result.content[0]!.text.includes("checkout / calculate_total   CONFIRMED"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
