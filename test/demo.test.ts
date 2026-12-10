import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const DEMO = fileURLToPath(new URL("../../tools/demo.mjs", import.meta.url));

test("npm run demo: runs the example end to end, reports one confirmed step and cleans up after itself", () => {
  const r = spawnSync(process.execPath, [DEMO], { encoding: "utf8", timeout: 120_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /checkout \/ calculate_total\s+CONFIRMED/);
  assert.match(r.stdout, /Steps: 1 confirmed/);
  assert.match(r.stdout, /The temporary copy was removed/);
});

test("npm run demo --keep: leaves report.html at the printed path", (t) => {
  const r = spawnSync(process.execPath, [DEMO, "--keep"], { encoding: "utf8", timeout: 120_000 });
  assert.equal(r.status, 0, r.stderr);
  const m = r.stdout.match(/HTML report kept at: (.+report\.html)/);
  assert.ok(m?.[1], r.stdout);
  const html = m[1].trim();
  t.after(() => {
    // remove the kept temporary directory (three levels above report.html: out, .impactgraph, <tmp>)
    const tmp = dirname(dirname(dirname(html)));
    if (tmp.includes("impactgraph-demo-")) rmSync(tmp, { recursive: true, force: true });
  });
  assert.ok(existsSync(html));
  assert.ok(existsSync(join(dirname(html), "report.json")));
});
