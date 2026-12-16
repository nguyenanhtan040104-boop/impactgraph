// Turns the V8 coverage files of ONE journey run (written with coverage-hook.mjs) into per-step sets of executed, source-mapped functions,
// and computes the source-map checks I3a and I3b of the scope lock (6.3 and 6.6). No ImpactGraph import. NOT RUN: written for the DRAFT lock.
// Usage:
//   node coverage-to-functions.mjs --coverage-dir DIR --meta meta.jsonl --scope-root <abs>/packages/core/src --journey J1
//        --step-map stepmap.json --i3-seed N --out run-J1-r1.json
// stepmap.json: { "<test name or prefix>": ["J1-S1", ...] } matched with name === key or name.startsWith(key).
// --i3-seed: the seed for the 30-function I3a sample, fixed by the owner BEFORE running (U15). The run writes a new file only.
// UNVERIFIED assumptions (checked by the dry run): V8 "source-map-cache" is present and its `data` is the parsed source map;
// vite-node/swc source maps list sources as absolute paths or paths relative to the script. Anything that cannot be resolved is
// reported as unmapped with a reason, never guessed.
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { BURNED_GATE_SEEDS, RESERVED_GATE_SEEDS, i3aApplicability, i3bBuild, args, decodeMappings, mulberry32, normalizeLf, originalPosition, partialShuffle, readJson, sha256, sortCandidates, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["coverage-dir", "meta", "scope-root", "journey", "step-map", "i3-seed", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
// Mode (registered 2026-12-13, lock 7.2, DECISIONS rows dt and du). Without --mode the behaviour and the output are exactly as before, except that a reserved gate seed is refused.
// --mode gate: --i3-seed must be 20261213 and --i3b-seed 20261214. --mode exploratory: no reserved gate seed, --i3b-seed required. Only with --mode the output gets i3a.applicability and the i3b sample.
const MODE = a.mode;
if (MODE !== undefined && MODE !== "gate" && MODE !== "exploratory") throw new Error("--mode must be gate or exploratory");
const reservedSeeds = [...Object.values(RESERVED_GATE_SEEDS), ...BURNED_GATE_SEEDS];
const i3aSeed = Number(a["i3-seed"]), i3bSeed = a["i3b-seed"] === undefined ? undefined : Number(a["i3b-seed"]);
if (!Number.isSafeInteger(i3aSeed) || i3aSeed < 0 || i3aSeed > 0xffffffff) throw new Error("--i3-seed must be an unsigned 32-bit integer");
if (i3bSeed !== undefined && (!Number.isSafeInteger(i3bSeed) || i3bSeed < 0 || i3bSeed > 0xffffffff)) throw new Error("--i3b-seed must be an unsigned 32-bit integer");
if (MODE === undefined && i3bSeed !== undefined) throw new Error("--i3b-seed needs --mode");
if (MODE === "gate") {
  if (i3aSeed !== RESERVED_GATE_SEEDS.i3a) throw new Error(`gate mode requires --i3-seed ${RESERVED_GATE_SEEDS.i3a}`);
  if (i3bSeed !== RESERVED_GATE_SEEDS.i3b) throw new Error(`gate mode requires --i3b-seed ${RESERVED_GATE_SEEDS.i3b}`);
} else {
  if (reservedSeeds.includes(i3aSeed) || (i3bSeed !== undefined && reservedSeeds.includes(i3bSeed))) throw new Error("a reserved gate seed may be used only with --mode gate");
  if (MODE === "exploratory" && i3bSeed === undefined) throw new Error("--mode exploratory needs --i3b-seed");
}
const scopeRoot = resolve(a["scope-root"]);
const norm = (p) => resolve(p).split("\\").join("/").toLowerCase();
const scopeNorm = norm(scopeRoot) + "/";
const inScope = (p) => norm(p).startsWith(scopeNorm);
const rel = (p) => relative(scopeRoot, p).split("\\").join("/");
const stepMap = readJson(a["step-map"]);
const matchCount = {};
const stepsOfTest = (name) => {
  const hit = new Set();
  // Exact names only (decision U25, owner 2026-12-10): a key that matched by prefix once merged two tests into one step.
  for (const [k, v] of Object.entries(stepMap)) if (name === k) { matchCount[k] = (matchCount[k] ?? 0) + 1; for (const s of v) hit.add(s); }
  return [...hit];
};

// ---- TypeScript side: function-like nodes of a source file, cached ----
const fnCache = new Map();
function functionNodes(path) {
  if (fnCache.has(path)) return fnCache.get(path);
  let out = null;
  try {
    const sf = ts.createSourceFile(path, normalizeLf(readFileSync(path, "utf8")), ts.ScriptTarget.Latest, true);
    out = [];
    const nameOf = (n) => {
      if (ts.isConstructorDeclaration(n)) return "constructor";
      if (n.name) return n.name.getText(sf);
      const p = n.parent;
      if (p && (ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p)) && p.name) return p.name.getText(sf);
      return "";
    };
    const visit = (n) => {
      if (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n) ||
          ts.isConstructorDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n)) {
        const start = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
        const bodyStart = n.body ? sf.getLineAndCharacterOfPosition(n.body.getStart(sf)).line + 1 : start;
        const cls = ts.isConstructorDeclaration(n) && n.parent && n.parent.name ? n.parent.name.getText(sf) : null;
        let inDecorator = false;
        for (let q = n.parent; q; q = q.parent) if (ts.isDecorator(q)) { inDecorator = true; break; }
        out.push({ name: nameOf(n), start, bodyStart, className: cls, inDecorator });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    // U23a & run-2 amendment (DECISIONS row es): class heads, export-from declarations, and enum declarations
    out.classes = []; out.reexports = []; out.enums = [];
    const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
    const visit2 = (n) => {
      if (ts.isClassDeclaration(n) && n.name) {
        const hasCtor = n.members.some((m) => ts.isConstructorDeclaration(m));
        const first = n.members.length ? lineOf(n.members[0].getStart(sf)) : lineOf(n.getEnd());
        out.classes.push({ name: n.name.getText(sf), startLine: lineOf(n.getStart(sf)), firstMemberLine: first, hasCtor });
      }
      if (ts.isExportDeclaration(n) && n.moduleSpecifier) out.reexports.push({ startLine: lineOf(n.getStart(sf)), endLine: lineOf(n.getEnd()) });
      if (ts.isEnumDeclaration(n)) out.enums.push({ startLine: lineOf(n.getStart(sf)) });
      ts.forEachChild(n, visit2);
    };
    visit2(sf);
  } catch { out = null; }
  fnCache.set(path, out);
  return out;
}
const cleanV8Name = (n) => n.replace(/^(get|set|async|static) /, "");
function classify(path, line, v8Name) {
  const nodes = functionNodes(path);
  if (!nodes) return "source-unreadable";
  const name = cleanV8Name(v8Name);
  const at = nodes.filter((n) => n.start <= line && line <= n.bodyStart);
  if (!at.length) {
    // Decision U23a: TypeScript-generated functions with no source function. Own statuses, never merged into exact.
    if (v8Name === "get" && nodes.reexports.some((r) => r.startLine <= line && line <= r.endLine)) return "matched-reexport-getter";
    if (nodes.classes.some((c) => c.name === name && !c.hasCtor && c.startLine <= line && line < c.firstMemberLine)) return "matched-implicit-constructor";
    if (v8Name === "" && nodes.enums.some((e) => e.startLine === line)) return "matched-enum-declaration";
    return "no-function-node-at-line";
  }
  if (at.some((n) => n.name === name || (n.name === "constructor" && (name === "constructor" || name === n.className)))) return "exact";
  // Decision U23 (owner, 2026-12-10): TypeScript emits a wrapper named __decorate.<x> around arrow functions written inside a decorator.
  // Such a function matches by POSITION when a function-like node inside a decorator covers the mapped line. Reported as its own status.
  if (v8Name.startsWith("__decorate.") && at.some((n) => n.inDecorator)) return "matched-decorator-position";
  // Run-2 amendment (DECISIONS row es, lock 6.3a H1): qualified V8 name (Class.method) and unique anonymous source function at line. Own statuses, never merged into exact.
  if (name.includes(".")) {
    const tail = name.slice(name.lastIndexOf(".") + 1);
    if (tail && at.some((n) => n.name === tail)) return "matched-qualified-v8-name";
  }
  if (name !== "" && at.length === 1 && at[0].name === "") return "matched-anonymous-at-line";
  return "name-mismatch";
}

// ---- coverage side ----
const metaRows = readFileSync(a.meta, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const lineStarts = new Map(); // script url -> cumulative offsets
const decodedMaps = new Map(); // script url -> {decoded, sources}
function prepare(cache, url) {
  const c = cache?.[url];
  if (!c || !c.lineLengths) return { reason: "no-source-map-cache-entry" };
  if (!lineStarts.has(url)) {
    const starts = []; let acc = 0;
    for (const len of c.lineLengths) { starts.push(acc); acc += len + 1; }
    lineStarts.set(url, starts);
  }
  if (!decodedMaps.has(url)) {
    let m = c.data;
    if (typeof m === "string") { try { m = JSON.parse(m); } catch { m = null; } }
    decodedMaps.set(url, m && m.mappings && !m.sections ? { decoded: decodeMappings(m.mappings), sources: m.sources ?? [], root: m.sourceRoot ?? "" } : null);
  }
  const dm = decodedMaps.get(url);
  return dm ? { starts: lineStarts.get(url), dm } : { reason: "source-map-unusable" };
}
function offsetToLineCol(starts, off) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; }
  return { line0: lo, col: off - starts[lo] };
}
function sourcePath(dm, srcIdx, scriptPath) {
  let s = dm.sources[srcIdx];
  if (s === undefined) return null;
  if (dm.root) s = dm.root.endsWith("/") ? dm.root + s : dm.root + "/" + s;
  if (s.startsWith("file:")) return fileURLToPath(s);
  return isAbsolute(s) ? resolve(s) : resolve(dirname(scriptPath), s);
}
const groupOf = (relPath) => relPath.split("/").slice(0, 2).join("/");

function processEntry(row) {
  const mapped = new Map(); // key -> {file,line,name,status}
  const unmapped = []; // {file,name,reason,cause}
  const unmappedIds = []; // {file,startOffset,name}: stable V8 identity, input of the I3b sample (the cause is not part of it)
  let wrappers = 0;
  for (const f of row.files) {
    const doc = JSON.parse(readFileSync(join(a["coverage-dir"], f), "utf8"));
    for (const script of doc.result ?? []) {
      if (!script.url.startsWith("file:")) continue;
      let scriptPath; try { scriptPath = fileURLToPath(script.url); } catch { continue; }
      const prep = prepare(doc["source-map-cache"], script.url);
      for (const fn of script.functions) {
        if (!(fn.ranges?.length && fn.ranges[0].count > 0)) continue;
        const start = fn.ranges[0].startOffset;
        const scriptInScope = inScope(scriptPath);
        if (start === 0) { if (scriptInScope) wrappers++; continue; } // module wrapper / top-level script function
        let orig = null, reason = prep.reason ?? null;
        if (!reason) {
          const { line0, col } = offsetToLineCol(prep.starts, start);
          const p = originalPosition(prep.dm.decoded, line0, col);
          if (!p) reason = "no-segment-at-position";
          else { const sp = sourcePath(prep.dm, p.srcIdx, scriptPath); orig = sp ? { path: sp, line: p.line } : null; if (!orig) reason = "source-index-unresolved"; }
        }
        if (orig && inScope(orig.path)) {
          const status = classify(orig.path, orig.line, fn.functionName);
          const r = rel(orig.path);
          mapped.set(`${r}:${orig.line}:${fn.functionName}`, { file: r, line: orig.line, name: fn.functionName, status });
        } else if (scriptInScope || (orig && inScope(orig.path))) {
          // unmapped in-scope function: objective test of I3b, no function-like node with this name in the script's own file
          const nodes = functionNodes(scriptPath);
          const nm = cleanV8Name(fn.functionName);
          let cause;
          if (!nodes) cause = "cannot-test-source-unreadable";
          else if (nm === "") cause = "anonymous-needs-review";
          else cause = nodes.some((n) => n.name === nm) ? "src-written-candidate" : "tool-generated-no-source-counterpart";
          unmapped.push({ file: rel(scriptPath), name: fn.functionName, reason: reason ?? "mapped-outside-scope", cause });
          unmappedIds.push({ file: rel(scriptPath), startOffset: start, name: fn.functionName, reason: reason ?? "mapped-outside-scope", cause });
        }
      }
    }
  }
  return { mapped, unmapped, wrappers, unmappedIds };
}

// ---- aggregate per step and gap bucket ----
const steps = {}; // step -> {mapped:Map, unmapped:Map}
const gap = new Map();
const unmappedAll = new Map();
const unmappedIdAll = [];
const perTest = []; // only kept with --per-test (inputs of m-a-checks.mjs)
let entries = 0, wrapperTotal = 0;
const addTo = (m, e) => { for (const [k, v] of e.mapped) m.mapped.set(k, v); for (const u of e.unmapped) m.unmapped.set(`${u.file}:${u.name}:${u.cause}`, u); };
for (const row of metaRows) {
  entries++;
  const e = processEntry(row);
  wrapperTotal += e.wrappers;
  for (const u of e.unmapped) unmappedAll.set(`${u.file}:${u.name}:${u.cause}`, u);
  for (const x of e.unmappedIds) unmappedIdAll.push(x);
  if (a["per-test"]) perTest.push({ seq: row.seq, phase: row.phase, name: row.name, mapped: [...e.mapped.keys()].sort() });
  if (row.phase === "gap") { for (const [k, v] of e.mapped) gap.set(k, v); continue; }
  for (const s of stepsOfTest(row.name)) { steps[s] ??= { mapped: new Map(), unmapped: new Map() }; addTo(steps[s], e); }
}

const stepOut = {};
for (const [s, v] of Object.entries(steps)) {
  const mappedN = v.mapped.size, unmappedN = v.unmapped.size;
  const byGroup = {};
  for (const m of v.mapped.values()) (byGroup[groupOf(m.file)] ??= { mapped: 0, unmapped: 0 }).mapped++;
  for (const u of v.unmapped.values()) (byGroup[groupOf(u.file)] ??= { mapped: 0, unmapped: 0 }).unmapped++;
  stepOut[s] = {
    mappedCount: mappedN, unmappedInScopeCount: unmappedN,
    unmappedShare_u: mappedN + unmappedN ? unmappedN / (mappedN + unmappedN) : null,
    byFileGroup: byGroup,
    mapped: [...v.mapped.keys()].sort(),
    unmapped: [...v.unmapped.values()],
  };
}

for (const k of Object.keys(stepMap)) if (matchCount[k] !== 1) throw new Error(`step-map key matched ${matchCount[k] ?? 0} tests, expected exactly 1: ${k}`);
// I3a: seeded sample of 30 mapped functions over the whole run; all must be "exact", (U23) "matched-decorator-position", or (U23a) "matched-reexport-getter" or "matched-implicit-constructor" (30 of 30).
const allMapped = new Map();
for (const v of [...Object.values(steps).map((x) => x.mapped), gap]) for (const [k, m] of v) allMapped.set(k, m);
const pool = sortCandidates([...allMapped.entries()].map(([k, m]) => ({ file: m.file, symbol: `${m.name}@${m.line}`, key: k, status: m.status })));
const sample = partialShuffle(pool, 30, mulberry32(i3aSeed));
const MATCHED = new Set(["exact", "matched-decorator-position", "matched-reexport-getter", "matched-implicit-constructor", "matched-qualified-v8-name", "matched-anonymous-at-line", "matched-enum-declaration"]);
const i3a = { seed: Number(a["i3-seed"]), poolSize: pool.length, sampleSize: sample.length, exact: sample.filter((x) => x.status === "exact").length, matchedDecoratorPosition: sample.filter((x) => x.status === "matched-decorator-position").length, matchedReexportGetter: sample.filter((x) => x.status === "matched-reexport-getter").length, matchedImplicitConstructor: sample.filter((x) => x.status === "matched-implicit-constructor").length, matchedQualifiedV8Name: sample.filter((x) => x.status === "matched-qualified-v8-name").length, matchedAnonymousAtLine: sample.filter((x) => x.status === "matched-anonymous-at-line").length, matchedEnumDeclaration: sample.filter((x) => x.status === "matched-enum-declaration").length, notExact: sample.filter((x) => !MATCHED.has(x.status)) };
i3a.pass30of30 = sample.length === 30 && i3a.notExact.length === 0;
// whole-run status counts (reported, not a pass criterion)
const statusCounts = {};
for (const m of allMapped.values()) statusCounts[m.status] = (statusCounts[m.status] ?? 0) + 1;
// I3b: causes of unmapped in-scope functions
const causeCounts = {};
for (const u of unmappedAll.values()) causeCounts[u.cause] = (causeCounts[u.cause] ?? 0) + 1;

const result = {
  note: "Reachability evidence only. Written by coverage-to-functions.mjs for the DRAFT G1b scope lock; this is a source-map and execution record, not an impact label.",
  journey: a.journey, scopeRoot: scopeRoot.split("\\").join("/"), metaEntries: entries,
  metaSha256: sha256(readFileSync(a.meta, "utf8")),
  moduleWrapperFunctionsSkipped: wrapperTotal,
  setupBucket: { mappedCount: gap.size, mapped: [...gap.keys()].sort() },
  steps: stepOut,
  i3a, mappedStatusCounts: statusCounts,
  ...(a["per-test"] ? { perTest } : {}),
  i3b: { unmappedInScopeCount: unmappedAll.size, causeCounts, srcWrittenFiles: [...new Set([...unmappedAll.values()].filter((u) => u.cause === "src-written-candidate").map((u) => u.file))].sort(), needsHumanReview: [...unmappedAll.values()].filter((u) => u.cause !== "tool-generated-no-source-counterpart") },
};
// Registered modes (lock 6.3b, 7.2; DECISIONS rows dq, dt, du): per-root applicability of I3a and the I3b sample. Without --mode none of this is written.
let modeExit = 0, modeMessage = null;
if (MODE !== undefined) {
  const applicability = i3aApplicability(pool.length);
  result.mode = MODE;
  result.i3a.applicability = applicability;
  // I3b by V8 identity (row dv): the count, the causes, the review list and the files all come from the same identities as the sample. The old grouping (file, name, cause) is kept under i3b.legacy only.
  let b;
  try { b = i3bBuild(unmappedIdAll, i3bSeed); }
  catch (e) { if (e.conflicts) { console.error("STOP: " + e.message); process.exit(4); } throw e; }
  const legacy = { unmappedInScopeCount: result.i3b.unmappedInScopeCount, causeCounts: result.i3b.causeCounts, srcWrittenFiles: result.i3b.srcWrittenFiles, needsHumanReviewCount: result.i3b.needsHumanReview.length, note: "grouped by file, function name and cause; not the I3b sample frame" };
  const files = (list) => [...new Set(list.filter((x) => x.cause === "src-written-candidate").map((x) => x.file))].sort();
  result.i3b = {
    countBasis: "V8 identity: file, V8 start offset, V8 function name",
    unmappedInScopeCount: b.identityCount, causeCounts: b.frameCauseCounts,
    srcWrittenFiles: files(b.all), srcWrittenFilesInSample: files(b.selected),
    needsHumanReview: b.needsHumanReview,
    legacy,
    sample: { seed: i3bSeed, key: "file, V8 start offset (10 digits), V8 function name; the cause is not part of the key", frameCount: b.identityCount, frameSha256: sha256(JSON.stringify(b.frame)), classifyAll: b.classifyAll, selectedCount: b.selected.length, selectedCauseCounts: b.selectedCauseCounts, selected: b.selected, selectedSha256: sha256(JSON.stringify(b.selected.map((x) => ({ file: x.file, symbol: x.symbol })))), selectedWithCauseSha256: sha256(JSON.stringify(b.selected)) },
  };
  if (MODE === "gate") {
    if (applicability === "insufficient-pool-stop") { modeExit = 2; modeMessage = `STOP (6.3b): the I3a pool of this root has ${pool.length} functions, fewer than 30; missing data, no sample reduced`; }
    else if (applicability === "evaluate-30-of-30" && !result.i3a.pass30of30) { modeExit = 3; modeMessage = "STOP (H1): I3a is not 30 of 30 for this root; no new draw, no earlier result is used"; }
  }
}
writeNew(a.out, JSON.stringify(result, null, 2));
if (modeMessage) { console.error(modeMessage); process.exitCode = modeExit; }
console.log(JSON.stringify({ out: a.out, i3a: { sampleSize: i3a.sampleSize, exact: i3a.exact, matchedDecoratorPosition: i3a.matchedDecoratorPosition, matchedReexportGetter: i3a.matchedReexportGetter, matchedImplicitConstructor: i3a.matchedImplicitConstructor, pass30of30: i3a.pass30of30 }, i3b: result.i3b.causeCounts }));
