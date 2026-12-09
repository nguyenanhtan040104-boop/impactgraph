// Vitest setup file for M-a (scope lock 6.3): takes V8 coverage between tests so each test gets its own delta.
// Use with NODE_V8_COVERAGE=<dir> and G1B_COVERAGE_META=<meta.jsonl>, as an extra `setupFiles` entry for a copy of the e2e vitest config
// kept OUTSIDE the Vendure tree (never edit the pinned checkout). It does not import ImpactGraph and does not change test behavior.
// Each v8.takeCoverage() call writes a new coverage file and resets V8 counters; the files it produced are recorded with a label:
//   phase "gap"  = everything since the previous take (boot, beforeAll, hooks, time between tests): the SETUP BUCKET
//   phase "test" = from the start of the test (after the gap take) to its end
// UNVERIFIED: whether the vitest pool used by the pinned config keeps NODE_V8_COVERAGE in the worker process, whether the hook order
// puts the file's own beforeEach hooks into "gap" or "test", and whether source-map-cache entries are written. These are exactly checks
// I1 and I2 of the scope lock, done in the dry run (not authorized yet). NOT RUN.
import v8 from "node:v8";
import { appendFileSync, readdirSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";

const dir = process.env.NODE_V8_COVERAGE;
const meta = process.env.G1B_COVERAGE_META;
let seq = 0;

function take(phase, name) {
  const before = new Set(readdirSync(dir));
  v8.takeCoverage();
  const files = readdirSync(dir).filter((f) => !before.has(f));
  appendFileSync(meta, JSON.stringify({ seq: ++seq, pid: process.pid, phase, name, files }) + "\n");
}
const currentName = () => expect.getState().currentTestName ?? "(no test)";

if (dir && meta) {
  beforeAll(() => take("gap", "beforeAll"));
  beforeEach(() => take("gap", `before: ${currentName()}`));
  afterEach(() => take("test", currentName()));
  afterAll(() => take("gap", "afterAll"));
}
