// Merges the two conversions of one run (scope root = the pinned clone's src, and scope root = the workspace copy's src) into one file that must-reach.mjs accepts.
// Why: the specs load part of src from their own relative imports (the workspace copy) and the rest from the built package (mapped to the clone's src). In the pinned
// clone both land under one path, so the same function has the same key; in the workspace they have two roots. The keys are relative to the root and the copied files are byte-identical,
// so the union of keys by name equals what one conversion in place would give. I3a and the mapped-status counts are kept per root, not merged. NOT RUN when written.
import { args, readJson, writeNew } from "./lib.mjs";
const a = args();
for (const need of ["clone-root", "workspace-root", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const A = readJson(a["clone-root"]), B = readJson(a["workspace-root"]);
if (A.metaSha256 !== B.metaSha256 || A.metaEntries !== B.metaEntries || A.journey !== B.journey) throw new Error("the two conversions are not of the same run");
if (A.perTest.length !== B.perTest.length || A.perTest.some((e, i) => e.seq !== B.perTest[i].seq || e.phase !== B.perTest[i].phase || e.name !== B.perTest[i].name)) throw new Error("per-test lists differ");
const u = (x, y) => [...new Set([...x, ...y])].sort();
const steps = {};
for (const s of new Set([...Object.keys(A.steps), ...Object.keys(B.steps)])) {
  const m = u(A.steps[s]?.mapped ?? [], B.steps[s]?.mapped ?? []);
  steps[s] = { mappedCount: m.length, unmappedShare_u: Math.max(A.steps[s]?.unmappedShare_u ?? 0, B.steps[s]?.unmappedShare_u ?? 0), uCloneRoot: A.steps[s]?.unmappedShare_u ?? null, uWorkspaceRoot: B.steps[s]?.unmappedShare_u ?? null, mapped: m };
}
const out = {
  note: "Union of two conversions of one run by function key (see baseline-dryrun-merge.mjs). Reachability evidence only.",
  journey: A.journey, metaSha256: A.metaSha256, metaEntries: A.metaEntries,
  setupBucket: { mappedCount: u(A.setupBucket.mapped, B.setupBucket.mapped).length, mapped: u(A.setupBucket.mapped, B.setupBucket.mapped) },
  steps,
  perTest: A.perTest.map((e, i) => ({ seq: e.seq, phase: e.phase, name: e.name, mapped: u(e.mapped, B.perTest[i].mapped) })),
  i3b: { srcWrittenFiles: u(A.i3b?.srcWrittenFiles ?? [], B.i3b?.srcWrittenFiles ?? []) },
  perRoot: { clone: { mappedStatusCounts: A.mappedStatusCounts, i3a: A.i3a, i3bCauseCounts: A.i3b?.causeCounts }, workspace: { mappedStatusCounts: B.mappedStatusCounts, i3a: B.i3a, i3bCauseCounts: B.i3b?.causeCounts } },
  perRootMappedKeyCounts: { clone: new Set(A.perTest.flatMap((e) => e.mapped)).size, workspace: new Set(B.perTest.flatMap((e) => e.mapped)).size, union: new Set(A.perTest.flatMap((e, i) => [...e.mapped, ...B.perTest[i].mapped])).size },
};
writeNew(a.out, JSON.stringify(out));
console.log(JSON.stringify({ out: a.out, ...out.perRootMappedKeyCounts }));
