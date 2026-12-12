// Read-only investigation of attempt1 of the dry run (owner request 2026-12-12; PROTOCOL_ws_root_unmapped_investigation.md).
// Reads the recorded raw coverage, meta files, conversions, candidate files and test results of attempt1 and of the exploratory conversions; writes ONLY into a new folder.
// Does not change attempt1, a rule or a converter; draws no sample; runs no test. The one process it starts is must-reach.mjs on stored conversions (variants V1 and V2 of table T6).
// No ImpactGraph import. Not gate evidence. Usage:
//   node ws-root-unmapped-investigation.mjs --env <g1b-env> --attempt <attempt1 folder> --proposal <test-proposal.json> --scripts <scripts folder> --out-dir <new folder>
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const arg = (k) => { const i = process.argv.indexOf("--" + k); return i < 0 ? undefined : process.argv[i + 1]; };
for (const k of ["env", "attempt", "proposal", "scripts", "out-dir"]) if (arg(k) === undefined) throw new Error(`missing --${k}`);
const ENV = arg("env").replace(/\\/g, "/"), ATT = arg("attempt").replace(/\\/g, "/"), OUT = arg("out-dir").replace(/\\/g, "/"), SCR = arg("scripts").replace(/\\/g, "/");
if (existsSync(OUT)) throw new Error("output folder exists, refusing to overwrite: " + OUT);
mkdirSync(OUT, { recursive: true });
const rj = (p) => JSON.parse(readFileSync(p, "utf8"));
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const norm = (p) => resolve(p).split("\\").join("/").toLowerCase();
const WS_SRC = ENV + "/baseline-workspace/packages/core/src", CL_SRC = ENV + "/vendure/packages/core/src";
const wsN = norm(WS_SRC) + "/", clN = norm(CL_SRC) + "/";
const under = (p, n) => norm(p).startsWith(n);
const rootOf = (p) => (under(p, wsN) ? "workspace-src" : under(p, clN) ? "clone-src" : null);
const classifyUrl = (p) => {
  const n = norm(p);
  if (under(p, wsN)) return "workspace-src";
  if (under(p, clN)) return "clone-src";
  if (n.startsWith(norm(ENV + "/vendure/packages/core/dist") + "/")) return "clone-dist";
  if (n.includes("/node_modules/")) return "node_modules";
  if (n.startsWith(norm(ENV + "/baseline-workspace/packages/core/e2e") + "/")) return "workspace-e2e";
  if (n.startsWith(norm(ENV + "/baseline-workspace/e2e-common") + "/")) return "workspace-e2e-common";
  if (n.startsWith(norm(ENV + "/vendure/e2e-common") + "/")) return "clone-e2e-common";
  return "other";
};
const SPECS = ["order-promotion", "shop-auth"];
const result = { note: "Read-only investigation of attempt1. Descriptive. Nothing here changes a rule, approves a baseline or is gate evidence.", tables: {} };

// ---- T1, T2, T3: raw coverage scan per run ----
const T1 = [], T2 = new Map(), contrast = new Map();
for (const spec of SPECS) for (const i of [1, 2, 3]) {
  const dir = `${ATT}/run-${spec}-r${i}`;
  const meta = readFileSync(`${dir}/meta.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const urls = new Map(); // url -> {group, hasEntry, mapRoot, fnsExecuted}
  const noEntryFns = new Map(); // key -> info
  for (const row of meta) for (const f of row.files) {
    const doc = rj(`${dir}/cov/${f}`);
    const cache = doc["source-map-cache"] ?? {};
    for (const script of doc.result ?? []) {
      if (!script.url.startsWith("file:")) continue;
      let sp; try { sp = fileURLToPath(script.url); } catch { continue; }
      const entry = cache[script.url];
      const hasEntry = !!(entry && entry.lineLengths);
      let mapSource = null, mapRoot = null;
      if (hasEntry) {
        let m = entry.data; if (typeof m === "string") { try { m = JSON.parse(m); } catch { m = null; } }
        if (m && m.sources && m.sources.length) {
          let s = m.sources[0]; if (m.sourceRoot) s = m.sourceRoot.endsWith("/") ? m.sourceRoot + s : m.sourceRoot + "/" + s;
          try { mapSource = s.startsWith("file:") ? fileURLToPath(s) : isAbsolute(s) ? resolve(s) : resolve(dirname(sp), s); } catch { mapSource = null; }
          mapRoot = mapSource === null ? "unresolvable" : rootOf(mapSource) ?? "outside-both-src";
        } else mapRoot = m ? "map-without-sources" : "map-unparsable";
      }
      const executed = (script.functions ?? []).filter((fn) => fn.ranges?.length && fn.ranges[0].count > 0 && fn.ranges[0].startOffset !== 0);
      if (!executed.length && !urls.has(script.url)) continue;
      const u = urls.get(script.url) ?? { group: classifyUrl(sp), hasEntry, mapRoot, mapSource, executedFns: 0 };
      u.executedFns += executed.length; urls.set(script.url, u);
      if (hasEntry && u.group === "clone-dist" && contrast.size < 3 && !contrast.has(script.url)) contrast.set(script.url, { url: script.url, scriptRoot: u.group, cacheEntry: true, mapSources0: mapSource, mapSourceRoot: mapRoot });
      if (!hasEntry && under(sp, wsN)) for (const fn of executed) {
        const rel = relative(WS_SRC, sp).split("\\").join("/");
        const key = `${rel}|${fn.functionName}`;
        const e = noEntryFns.get(key) ?? { file: rel, name: fn.functionName, url: script.url, offsetsSeen: new Set(), entries: 0, phases: new Set(), cloneSrcUrlAlsoLoaded: null };
        e.offsetsSeen.add(fn.ranges[0].startOffset); e.entries++; e.phases.add(row.phase); noEntryFns.set(key, e);
      }
    }
  }
  const byGroup = {};
  for (const [url, u] of urls) { const g = (byGroup[u.group] ??= { scripts: 0, withCacheEntry: 0, withoutCacheEntry: 0, executedFns: 0, mapSourceRoots: {} }); g.scripts++; g.executedFns += u.executedFns; if (u.hasEntry) { g.withCacheEntry++; g.mapSourceRoots[u.mapRoot] = (g.mapSourceRoots[u.mapRoot] ?? 0) + 1; } else g.withoutCacheEntry++; }
  const cloneSrcUrls = [...urls.keys()].filter((u) => urls.get(u).group === "clone-src");
  T1.push({ spec, run: i, metaEntries: meta.length, distinctScriptsWithExecutedFns: urls.size, byGroup, noEntryFunctionsUnderWorkspaceSrc: noEntryFns.size, scriptsUnderCloneSrcAnyKind: cloneSrcUrls.length });
  for (const [k, e] of noEntryFns) {
    const g = T2.get(`${spec}|${k}`) ?? { spec, file: e.file, name: e.name, url: e.url, runs: [], offsets: new Set() };
    g.runs.push({ run: i, entries: e.entries, phases: [...e.phases] }); for (const o of e.offsetsSeen) g.offsets.add(o); T2.set(`${spec}|${k}`, g);
  }
}
result.tables.T1_scripts_per_run = T1;
result.tables.T1_contrast_sample_built_scripts = [...contrast.values()];
// T2: the functions, with conversion cross-check and exploratory comparison
const wsConv = {}, exploratory = {};
for (const spec of SPECS) for (const i of [1, 2, 3]) { wsConv[`${spec}-${i}`] = rj(`${ATT}/conv/workspace-${spec}-r${i}.json`); exploratory[`${spec}-${i}`] = rj(`${ENV}/hook-borrow-check/conv/run-${spec}-r${i}.json`); }
const stepsUnmapped = (c) => { const m = new Map(); for (const [s, v] of Object.entries(c.steps)) for (const u of v.unmapped) { const k = `${u.file}|${u.name}`; (m.get(k) ?? m.set(k, new Set()).get(k)).add(s); } return m; };
const crossCheck = [];
for (const spec of SPECS) for (const i of [1, 2, 3]) {
  const c = wsConv[`${spec}-${i}`];
  const raw = T1.find((t) => t.spec === spec && t.run === i).noEntryFunctionsUnderWorkspaceSrc;
  crossCheck.push({ spec, run: i, rawDistinctNoEntryFunctions: raw, conversionUnmappedInScopeCount: c.i3b.unmappedInScopeCount, equal: raw === c.i3b.unmappedInScopeCount, conversionMappedKeysUnionOverSteps: new Set(Object.values(c.steps).flatMap((s) => s.mapped)).size, conversionSetupBucketMapped: c.setupBucket.mappedCount });
}
result.tables.T2_crosscheck_raw_vs_conversion = crossCheck;
const T2rows = [...T2.values()].map((g) => {
  const sm = stepsUnmapped(wsConv[`${g.spec}-1`]).get(`${g.file}|${g.name}`);
  return { spec: g.spec, file: g.file, functionName: g.name, scriptUrlUnderWorkspaceSrc: g.url.includes("/baseline-workspace/packages/core/src/"), distinctStartOffsets: g.offsets.size, runs: g.runs, stepsInConversionRun1: sm ? [...sm].sort() : "gap-only or not in step lists" };
}).sort((a, b) => (a.spec + a.file + a.functionName < b.spec + b.file + b.functionName ? -1 : 1));
result.tables.T2_functions = T2rows;
// T3: same files as scripts under the CLONE src in attempt1 (would they have been assigned to the clone root?) and under dist
const files = [...new Set(T2rows.map((r) => `${r.spec}|${r.file}`))].map((s) => s.split("|"));
result.tables.T3_assignment = files.map(([spec, file]) => {
  const wsPath = `${WS_SRC}/${file}`, clPath = `${CL_SRC}/${file}`;
  const t1 = T1.filter((t) => t.spec === spec);
  return { spec, file, underWorkspaceSrc: under(wsPath, wsN), underCloneSrc: under(wsPath, clN), cloneCopyExists: existsSync(clPath), bytesEqualToCloneCopy: existsSync(clPath) ? sha(wsPath) === sha(clPath) : null, scriptsUnderCloneSrcInAnyRun: t1.map((t) => t.scriptsUnderCloneSrcAnyKind) };
});
// T4: attempt1 workspace-root unmapped set vs exploratory in-place unmapped set (same spec, same run number)
result.tables.T4_vs_exploratory = SPECS.flatMap((spec) => [1, 2, 3].map((i) => {
  const a = new Set([...stepsUnmapped(wsConv[`${spec}-${i}`]).keys()]), b = new Set([...stepsUnmapped(exploratory[`${spec}-${i}`]).keys()]);
  const x = wsConv[`${spec}-${i}`].i3b, y = exploratory[`${spec}-${i}`].i3b;
  return { spec, run: i, attempt1WorkspaceRootStepUnmapped: a.size, exploratoryStepUnmapped: b.size, onlyAttempt1: [...a].filter((k) => !b.has(k)).length, onlyExploratory: [...b].filter((k) => !a.has(k)).length, i3bCountAttempt1: x.unmappedInScopeCount, i3bCountExploratory: y.unmappedInScopeCount, causeCountsEqual: JSON.stringify(x.causeCounts) === JSON.stringify(y.causeCounts), srcWrittenFilesEqual: JSON.stringify(x.srcWrittenFiles) === JSON.stringify(y.srcWrittenFiles) };
}));
// T5: where u is used (static) and its values
const grep = (file, re) => readFileSync(`${SCR}/${file}`, "utf8").split("\n").map((l, n) => ({ file, line: n + 1, text: l.trim().slice(0, 150) })).filter((x) => re.test(x.text));
result.tables.T5_u_usage_static = [...grep("must-reach.mjs", /unmappedShare_u|uCap|u-cap/), ...grep("baseline-dryrun-merge.mjs", /unmappedShare_u/), ...grep("baseline-dryrun-run.sh", /u-cap/)];
result.tables.T5_runner_passes_u_cap = readFileSync(`${SCR}/baseline-dryrun-run.sh`, "utf8").includes("--u-cap");
const T5v = [];
for (const spec of SPECS) for (const i of [1, 2, 3]) {
  const m = rj(`${ATT}/conv/merged-${spec}-r${i}.json`), cl = rj(`${ATT}/conv/clone-${spec}-r${i}.json`), ws = wsConv[`${spec}-${i}`];
  for (const s of Object.keys(m.steps).sort()) {
    const mk = m.steps[s].mappedCount, un = (ws.steps[s]?.unmappedInScopeCount ?? 0), uc = (cl.steps[s]?.unmappedInScopeCount ?? 0);
    T5v.push({ spec, run: i, step: s, uPassedToMustReach: m.steps[s].unmappedShare_u, uCloneRoot: cl.steps[s]?.unmappedShare_u ?? null, uWorkspaceRoot: ws.steps[s]?.unmappedShare_u ?? null, mappedMerged: mk, unmappedWorkspaceRoot: un, unmappedCloneRoot: uc, D1_unmappedBothRoots_over_mappedMerged_plus_unmappedBothRoots: mk + un + uc ? (un + uc) / (mk + un + uc) : null });
  }
}
result.tables.T5_u_values = T5v;
result.tables.T5_D1_note = "D1 is a descriptive quantity of this investigation only: the converter's own definition (unmapped over mapped plus unmapped) applied to the merged mapped keys of the step and the unmapped in-scope functions of both roots. It is not a rule of the protocol.";
// T6: must-reach on stored conversions, with and without the workspace root
const proposal = rj(arg("proposal"));
const BLOCKS = { 1: "order-promotion", 2: "order-promotion", 3: "shop-auth", 4: "shop-auth", 5: "shop-auth" };
const fullNameOf = (spec, n) => { const b = proposal.blocks.find((x) => x.number === n); const t = (b.code.match(/it\('([^']*)'/) || [])[1]; const m = rj(`${ATT}/conv/merged-${spec}-r1.json`); const h = m.perTest.filter((e) => e.phase === "test" && e.name.endsWith(" > " + t)); if (h.length !== 1) throw new Error("block " + n); return h[0].name; };
const exploratoryI3b = [`${ENV}/hook-borrow-check/conv/run-shop-order-r1.json`, `${ENV}/hook-borrow-check/conv/run-shop-order-r2.json`, `${ENV}/hook-borrow-check/conv/run-shop-order-r3.json`, `${ENV}/hook-borrow-check/conv/run-order-r1.json`, `${ENV}/hook-borrow-check/conv/run-order-r2.json`, `${ENV}/hook-borrow-check/conv/run-order-r3.json`];
const mergedAll = SPECS.flatMap((s) => [1, 2, 3].map((i) => `${ATT}/conv/merged-${s}-r${i}.json`));
const cloneAll = SPECS.flatMap((s) => [1, 2, 3].map((i) => `${ATT}/conv/clone-${s}-r${i}.json`));
const variants = { V1_clone_conversions_same_I3b_files_as_attempt1: { i3b: [...mergedAll, ...exploratoryI3b], runsPrefix: "clone" }, V2_clone_conversions_I3b_files_from_clone_root_only: { i3b: [...cloneAll, ...exploratoryI3b], runsPrefix: "clone" } };
const cand = (p) => (existsSync(p) ? new Set(rj(p).map((c) => c.key)) : null);
const T6 = [];
for (const [vname, v] of Object.entries(variants)) for (const [nStr, spec] of Object.entries(BLOCKS)) {
  const n = Number(nStr), od = `${OUT}/mr-${vname}/block${n}`;
  const runs = [1, 2, 3].map((i) => `${ATT}/conv/${v.runsPrefix}-${spec}-r${i}.json`).join(",");
  const r = spawnSync(process.execPath, [`${SCR}/must-reach.mjs`, "--runs", runs, "--out-dir", od, "--baseline-test", fullNameOf(spec, n), "--i3b-runs", v.i3b.join(",")], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`must-reach failed for ${vname} block ${n}: ${(r.stderr || "").slice(0, 300)}`);
  const sum = rj(`${od}/must-reach-summary.json`);
  const steps = Object.keys(sum.steps).filter((s) => existsSync(`${od}/candidates-${s}.json`));
  for (const s of steps) {
    const a = cand(`${od}/candidates-${s}.json`), b = cand(`${ATT}/mr/block${n}/candidates-${s}.json`);
    T6.push({ variant: vname, block: n, step: s, candidatesVariant: a.size, candidatesAttempt1: b?.size ?? null, onlyVariant: b ? [...a].filter((k) => !b.has(k)).length : null, onlyAttempt1: b ? [...b].filter((k) => !a.has(k)).length : null, identical: b ? a.size === b.size && [...a].every((k) => b.has(k)) : null, excludedAsI3bFile: sum.steps[s].excludedAsI3bFile });
  }
}
result.tables.T6_candidates_without_workspace_root = T6;
// T7: test count, 75 against 75 passed + 1 skipped
const T7 = {};
const list = rj(`${ENV}/baseline-workspace-preflight/attempt2/list.json`);
T7.preflightListCountsPerFile = Object.fromEntries(SPECS.map((s) => [s, list.filter((t) => t.file.endsWith(`/${s}.e2e-spec.ts`)).length]));
T7.runResults = SPECS.flatMap((s) => [1, 2, 3].map((i) => { const r = rj(`${ATT}/run-${s}-r${i}/results.json`); const all = r.testResults.flatMap((f) => f.assertionResults); return { spec: s, run: i, total: all.length, byStatus: all.reduce((m, t) => ((m[t.status] = (m[t.status] ?? 0) + 1), m), {}), skippedTitlesInList: all.filter((t) => t.status === "skipped").map((t) => list.some((x) => x.name === [...t.ancestorTitles, t.title].join(" > ") || x.name.endsWith(" > " + t.title))), metaTestEntries: readFileSync(`${ATT}/run-${s}-r${i}/meta.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.phase === "test").length }; }));
const specSrc = readFileSync(`${ENV}/baseline-workspace/packages/core/e2e/order-promotion.e2e-spec.ts`, "utf8").split("\n");
T7.skipIfLinesInOrderPromotionCopy = specSrc.map((l, n) => ({ line: n + 1, text: l.trim() })).filter((x) => /\bit\.(skipIf|skip|todo|runIf)\b|\btest\.(skipIf|skip|todo)\b/.test(x.text));
T7.skipIfLinesInShopAuthCopy = readFileSync(`${ENV}/baseline-workspace/packages/core/e2e/shop-auth.e2e-spec.ts`, "utf8").split("\n").map((l, n) => ({ line: n + 1, text: l.trim() })).filter((x) => /\bit\.(skipIf|skip|todo|runIf)\b|\btest\.(skipIf|skip|todo)\b/.test(x.text));
T7.checkScriptCountRule = readFileSync(`${SCR}/baseline-workspace-check.mjs`, "utf8").split("\n").map((l, n) => ({ line: n + 1, text: l.trim() })).filter((x) => /callee === "it"/.test(x.text));
T7.c5FromWorkspaceCheck = rj(`${ENV}/baseline-workspace-attempt3-check.json`).C5;
result.tables.T7_test_counts = T7;
writeFileSync(`${OUT}/investigation.json`, JSON.stringify(result, (k, v) => (v instanceof Set ? [...v] : v), 2));
console.log(JSON.stringify({ out: `${OUT}/investigation.json`, tables: Object.keys(result.tables) }));
