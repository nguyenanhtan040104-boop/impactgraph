// Tables E0 to E7 of PROTOCOL_baseline_copy_dry_run.md. Reads the merged conversions, the must-reach outputs, the test results and the exploratory data; writes one new file.
// Descriptive only: it does not choose, approve or rank a baseline and applies no acceptance threshold. No ImpactGraph import. NOT RUN when written.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { args, readJson, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["out-dir", "hb", "proposal", "old-proposal", "ai-map", "c1", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const OUT = a["out-dir"], HB = a.hb;
const NEW = ["order-promotion", "shop-auth"], OLDSPECS = ["shop-order", "order", "order-promotion", "shop-auth"];
const BLOCKS = { 1: { spec: "order-promotion", steps: ["J4-S1", "J4-S4"] }, 2: { spec: "order-promotion", steps: ["J1-S1", "J4-S2"] }, 3: { spec: "shop-auth", steps: ["J2-S1", "J2-S2"] }, 4: { spec: "shop-auth", steps: ["J2-S4a", "J2-S4b"] }, 5: { spec: "shop-auth", steps: ["J2-S3"] } };
const proposal = readJson(a.proposal), oldProposal = readJson(a["old-proposal"]), c1 = readJson(a.c1).c1, aiMap = readJson(a["ai-map"]);
const R = [1, 2, 3];
const merged = Object.fromEntries(NEW.map((s) => [s, R.map((i) => readJson(join(OUT, "conv", `merged-${s}-r${i}.json`)))]));
const old = Object.fromEntries(OLDSPECS.map((s) => [s, R.map((i) => readJson(join(HB, "conv", `run-${s}-r${i}.json`)))]));
const setS = (x) => new Set(x), inter = (sets) => new Set([...sets[0]].filter((k) => sets.every((x) => x.has(k)))), union = (sets) => new Set(sets.flatMap((x) => [...x]));
const minus = (x, y) => new Set([...x].filter((k) => !y.has(k)));
const symDiff = (x, y) => minus(x, y).size + minus(y, x).size;
// entrypoints: as in hook-borrow-analysis.mjs
const allKeys = union([...NEW.flatMap((s) => merged[s].flatMap((r) => r.perTest.map((e) => setS(e.mapped)))), ...OLDSPECS.flatMap((s) => old[s].flatMap((r) => r.perTest.map((e) => setS(e.mapped))))]);
const entryKeys = {};
for (const [step, v] of Object.entries(c1)) {
  const method = v.symbol.split(".")[1];
  const file = v.locations[0].replace(/^.*packages\/core\/src\//, "").replace(/:\d+$/, "");
  const hits = [...allKeys].filter((k) => k.startsWith(`${file}:`) && k.endsWith(`:${method}`));
  if (hits.length !== 1) throw new Error(`entrypoint ${step} ${v.symbol}: ${hits.length} keys`);
  entryKeys[step] = hits[0];
}
const entryNames = (set) => Object.entries(entryKeys).filter(([, k]) => set.has(k)).map(([s]) => s);
const SESSION_FILE = "service/services/session.service.ts";
const indicators = (set) => {
  const keys = [...set];
  const sess = keys.filter((k) => k.startsWith(SESSION_FILE + ":"));
  return {
    entrypointsPresent: entryNames(set),
    sessionCreationFunctions: sess.filter((k) => /:(createAnonymousSession|createNewAuthenticatedSession)$/.test(k)).map((k) => k.split(":").pop()),
    sessionServiceFunctionsInDelta: sess.map((k) => k.split(":").pop()).sort(),
    logoutNamedFunctions: keys.filter((k) => /logout/i.test(k.split(":").pop())).sort(),
  };
};
const titleOf = (b) => (b.code.match(/it\('([^']*)'/) || [])[1];
const nameIn = (run, title) => { const h = run.perTest.filter((e) => e.phase === "test" && e.name.endsWith(" > " + title)); if (h.length !== 1) throw new Error(`added test "${title}" found ${h.length} times`); return h[0].name; };
const before = (run, e) => run.perTest.filter((x) => x.seq < e.seq).sort((x, y) => y.seq - x.seq)[0];
const tables = { note: "Descriptive only. Nothing here chooses, ranks or approves a baseline. Function keys are file:line:name." };

// E0 roots
tables.E0 = NEW.flatMap((s) => R.map((i) => ({ spec: s, run: i, ...merged[s][i - 1].perRootMappedKeyCounts, testsInRun: merged[s][i - 1].perTest.filter((e) => e.phase === "test").length, metaEntries: merged[s][i - 1].metaEntries })));
// E1 results
tables.E1 = [];
for (const s of NEW) for (const i of R) {
  const p = join(OUT, `run-${s}-r${i}`);
  const exit = existsSync(join(p, "exit-code.txt")) ? readFileSync(join(p, "exit-code.txt"), "utf8").trim() : null;
  let res = null; try { res = JSON.parse(readFileSync(join(p, "results.json"), "utf8")); } catch { res = null; }
  const row = { spec: s, run: i, exitCode: exit, resultsParsed: res !== null };
  if (res) {
    const all = res.testResults.flatMap((f) => f.assertionResults.map((t) => ({ name: [...t.ancestorTitles, t.title].join(" > "), status: t.status })));
    const cnt = {}; for (const t of all) cnt[t.status] = (cnt[t.status] ?? 0) + 1;
    row.counts = cnt; row.total = all.length; row.failedNames = all.filter((t) => t.status === "failed").map((t) => t.name);
    row.addedTests = Object.entries(BLOCKS).filter(([, b]) => b.spec === s).map(([n]) => { const t = titleOf(proposal.blocks.find((x) => x.number === Number(n))); const h = all.filter((x) => x.name.endsWith(" > " + t)); return { block: Number(n), found: h.length, status: h[0]?.status ?? null }; });
  }
  tables.E1.push(row);
}
// E2 added tests
tables.E2 = [];
for (const [n, b] of Object.entries(BLOCKS)) {
  const title = titleOf(proposal.blocks.find((x) => x.number === Number(n)));
  const perRun = R.map((i) => {
    const run = merged[b.spec][i - 1]; const name = nameIn(run, title); const e = run.perTest.find((x) => x.phase === "test" && x.name === name); const g = before(run, e);
    return { run: i, deltaSize: e.mapped.length, set: setS(e.mapped), gapBeforeSize: g?.mapped.length ?? null, gapBeforePhase: g?.phase ?? null, gapBeforeEntrypoints: entryNames(setS(g?.mapped ?? [])), ind: indicators(setS(e.mapped)) };
  });
  tables.E2.push({ block: Number(n), spec: b.spec, deltaSizes: perRun.map((r) => r.deltaSize), intersectionSize: inter(perRun.map((r) => r.set)).size, unionSize: union(perRun.map((r) => r.set)).size, gapBefore: perRun.map((r) => ({ size: r.gapBeforeSize, phase: r.gapBeforePhase, entrypoints: r.gapBeforeEntrypoints })), perRun: perRun.map((r) => ({ run: r.run, ...r.ind })) });
}
// E3 calibration on exploratory in-place baselines
tables.E3 = [];
for (const [spec, key] of [["shop-order", "shop-order.e2e-spec.ts"], ["order", "order.e2e-spec.ts"]]) {
  const t = oldProposal[key]?.test ?? null; if (!t) continue;
  const name = [...t.describePath, t.title].join(" > ");
  tables.E3.push({ spec, line: t.line, perRun: R.map((i) => { const e = old[spec][i - 1].perTest.find((x) => x.phase === "test" && x.name === name); return { run: i, deltaSize: e?.mapped.length ?? null, ...(e ? indicators(setS(e.mapped)) : {}) }; }) });
}
// E4 candidates
const candKeys = (p) => (existsSync(p) ? new Set(readJson(p).map((c) => c.key)) : null);
const tablesB = readJson(join(HB, "tables", "tables.json")).tables.B3;
tables.E4 = [];
for (const [n, b] of Object.entries(BLOCKS)) for (const s of b.steps) {
  const nw = candKeys(join(OUT, "mr", `block${n}`, `candidates-${s}.json`));
  const bo = candKeys(join(HB, "mr", `${b.spec}_borrowed_order_227`, `candidates-${s}.json`));
  const bs = candKeys(join(HB, "mr", `${b.spec}_borrowed_shop-order_205`, `candidates-${s}.json`));
  const boot = tablesB.find((r) => r.spec === b.spec && r.step === s)?.bootOnly ?? null;
  tables.E4.push({ step: s, block: Number(n), spec: b.spec, newBlockBaseline: nw?.size ?? null, exploratoryBorrowedOrder227: bo?.size ?? null, exploratoryBorrowedShopOrder205: bs?.size ?? null, exploratoryBootOnly: boot,
    newMinusOrder227: nw && bo ? minus(nw, bo).size : null, order227MinusNew: nw && bo ? minus(bo, nw).size : null, symDiffNewVsOrder227: nw && bo ? symDiff(nw, bo) : null,
    newMinusShopOrder205: nw && bs ? minus(nw, bs).size : null, shopOrder205MinusNew: nw && bs ? minus(bs, nw).size : null, symDiffNewVsShopOrder205: nw && bs ? symDiff(nw, bs) : null });
}
// E5 step set stability, new runs against the exploratory runs of the same spec
tables.E5 = [];
for (const [n, b] of Object.entries(BLOCKS)) for (const s of b.steps) {
  const ns = merged[b.spec].map((r) => setS(r.steps[s]?.mapped ?? [])), os = old[b.spec].map((r) => setS(r.steps[s]?.mapped ?? []));
  tables.E5.push({ step: s, newIntersection: inter(ns).size, newUnion: union(ns).size, exploratoryIntersection: inter(os).size, exploratoryUnion: union(os).size, symDiffOfIntersections: symDiff(inter(ns), inter(os)) });
}
// E6 I3a and I3b per root and run (H1: 30 of 30, no new draw)
tables.E6 = NEW.flatMap((s) => R.map((i) => { const m = merged[s][i - 1].perRoot; const f = (x) => ({ poolSize: x.i3a.poolSize, exact: x.i3a.exact, decoratorPosition: x.i3a.matchedDecoratorPosition, reexportGetter: x.i3a.matchedReexportGetter, implicitConstructor: x.i3a.matchedImplicitConstructor, notResolvedKeys: x.i3a.notExact.map((n) => n.key), pass30of30: x.i3a.pass30of30, nameMismatch: x.mappedStatusCounts["name-mismatch"] ?? 0, noFunctionNode: x.mappedStatusCounts["no-function-node-at-line"] ?? 0, i3bCauseCounts: x.i3bCauseCounts }); return { spec: s, run: i, seed: 7, cloneRoot: f(m.clone), workspaceRoot: f(m.workspace) }; }));
tables.E6u = Object.fromEntries(NEW.map((s) => [s, Object.fromEntries(Object.keys(merged[s][0].steps).sort().map((st) => [st, { maxOfRoots: Math.max(...merged[s].map((r) => r.steps[st]?.unmappedShare_u ?? 0)), perRun: merged[s].map((r) => ({ clone: r.steps[st]?.uCloneRoot ?? null, workspace: r.steps[st]?.uWorkspaceRoot ?? null })) }]))]));
tables.entrypointKeys = entryKeys;
writeNew(a.out, JSON.stringify(tables, (k, v) => (v instanceof Set ? [...v] : v), 2));
console.log(JSON.stringify({ out: a.out, E4: tables.E4.map((r) => [r.step, r.newBlockBaseline]) }));
