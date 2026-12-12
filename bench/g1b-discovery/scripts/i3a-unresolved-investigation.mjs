// Read-only investigation of the I3a pool (owner choice H3, 2026-12-12; PROTOCOL_i3a_unresolved_investigation.md).
// Lists every function in the I3a pool whose match status is NOT counted as resolved by 6.3a (name-mismatch, no-function-node-at-line, source-unreadable),
// for the twelve recorded exploratory runs, and records mechanical facts from the TypeScript AST of the pinned source for each.
// It does not change a rule, draw a new sample or touch the stored outputs. No ImpactGraph import. Not gate evidence.
// The classification code below (functionNodes, classify, processEntry) is a copy of coverage-to-functions.mjs, kept identical in behaviour.
// A consistency check compares the recomputed status counts and the seed-7 sample with the stored conversion of the same run; on any difference the
// run is marked "not consistent" and its rows must not be used.
// Usage: node i3a-unresolved-investigation.mjs --env <g1b-env folder> --conv-dir <folder with run-<spec>-r<i>.json> --stepmaps-dir <folder> --out-dir <new folder> [--seed 7]
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { args, decodeMappings, mulberry32, normalizeLf, originalPosition, partialShuffle, readJson, sha256, sortCandidates, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["env", "conv-dir", "stepmaps-dir", "out-dir"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const SEED = Number(a.seed ?? 7);
const E = resolve(a.env);
const scopeRoot = resolve(E, "vendure/packages/core/src");
const norm = (p) => resolve(p).split("\\").join("/").toLowerCase();
const scopeNorm = norm(scopeRoot) + "/";
const inScope = (p) => norm(p).startsWith(scopeNorm);
const rel = (p) => relative(scopeRoot, p).split("\\").join("/");
const RUNS = { "shop-order": ["J1", "J1-r"], order: ["J3", "J3-r"], "order-promotion": ["J4", "J4-r"], "shop-auth": ["J2", "r"] };
const MATCHED = new Set(["exact", "matched-decorator-position", "matched-reexport-getter", "matched-implicit-constructor"]);

// ---- copy of the TypeScript side of coverage-to-functions.mjs ----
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
        out.push({ name: nameOf(n), start, bodyStart, className: cls, inDecorator, kind: ts.SyntaxKind[n.kind], parentKind: n.parent ? ts.SyntaxKind[n.parent.kind] : null });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    out.classes = []; out.reexports = [];
    const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
    const visit2 = (n) => {
      if (ts.isClassDeclaration(n) && n.name) {
        const hasCtor = n.members.some((m) => ts.isConstructorDeclaration(m));
        const first = n.members.length ? lineOf(n.members[0].getStart(sf)) : lineOf(n.getEnd());
        out.classes.push({ name: n.name.getText(sf), startLine: lineOf(n.getStart(sf)), firstMemberLine: first, hasCtor });
      }
      if (ts.isExportDeclaration(n) && n.moduleSpecifier) out.reexports.push({ startLine: lineOf(n.getStart(sf)), endLine: lineOf(n.getEnd()) });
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
    if (v8Name === "get" && nodes.reexports.some((r) => r.startLine <= line && line <= r.endLine)) return "matched-reexport-getter";
    if (nodes.classes.some((c) => c.name === name && !c.hasCtor && c.startLine <= line && line < c.firstMemberLine)) return "matched-implicit-constructor";
    return "no-function-node-at-line";
  }
  if (at.some((n) => n.name === name || (n.name === "constructor" && (name === "constructor" || name === n.className)))) return "exact";
  if (v8Name.startsWith("__decorate.") && at.some((n) => n.inDecorator)) return "matched-decorator-position";
  return "name-mismatch";
}

// ---- new: AST facts for one mapped position (names are identifiers only; no source text is stored) ----
const sfCache = new Map();
function sourceFile(path) {
  if (sfCache.has(path)) return sfCache.get(path);
  let sf = null;
  try { sf = ts.createSourceFile(path, normalizeLf(readFileSync(path, "utf8")), ts.ScriptTarget.Latest, true); } catch { sf = null; }
  sfCache.set(path, sf);
  return sf;
}
function factsAt(path, line, v8Name) {
  const sf = sourceFile(path);
  if (!sf) return { readable: false };
  const L = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const declName = (n) => (n.name && n.name.getText ? n.name.getText(sf) : null);
  const startsHere = [], enclosing = [];
  let enumStart = false, moduleStart = false, decoratorCovers = false, classInitCovers = false;
  const visit = (n) => {
    const s = L(n.getStart(sf)), e = L(n.getEnd());
    if (s === line && startsHere.length < 8) startsHere.push({ kind: ts.SyntaxKind[n.kind], name: declName(n) });
    if (s === line && ts.isEnumDeclaration(n)) enumStart = true;
    if (s === line && ts.isModuleDeclaration(n)) moduleStart = true;
    if (s <= line && line <= e) {
      if (ts.isDecorator(n)) decoratorCovers = true;
      if (ts.isPropertyDeclaration(n) || ts.isClassStaticBlockDeclaration(n)) classInitCovers = true;
      if (ts.isClassDeclaration(n) || ts.isEnumDeclaration(n) || ts.isModuleDeclaration(n) || ts.isFunctionLike(n) || ts.isVariableStatement(n) || ts.isPropertyDeclaration(n) || ts.isDecorator(n)) enclosing.push({ kind: ts.SyntaxKind[n.kind], name: declName(n), startLine: s, endLine: e });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  const nodes = functionNodes(path) ?? [];
  const fnAt = nodes.filter((n) => n.start <= line && line <= n.bodyStart).map((n) => ({ name: n.name, kind: n.kind, parentKind: n.parentKind, inDecorator: n.inDecorator }));
  return { readable: true, v8Name, cleanName: cleanV8Name(v8Name), startsHere, enclosing: enclosing.slice(-6), fnAt, enumStart, moduleStart, decoratorCovers, classInitCovers };
}
// Locked category rules (PROTOCOL_i3a_unresolved_investigation.md, section 3); first match wins; anything else is "unclassified" and keeps its raw facts.
function category(status, f) {
  if (status === "source-unreadable") return "source-unreadable";
  if (!f.readable) return "source-unreadable";
  if (status === "no-function-node-at-line") {
    if (f.enumStart && f.cleanName === "") return "typescript-enum-function";
    if (f.moduleStart && f.cleanName === "") return "typescript-namespace-function";
    if (f.decoratorCovers && /^__(decorate|param|metadata)/.test(f.v8Name)) return "typescript-decorator-helper";
    if (f.classInitCovers) return "class-initializer-or-static-block";
    return "unclassified";
  }
  if (status === "name-mismatch") {
    const last = f.cleanName.includes(".") ? f.cleanName.split(".").pop() : null;
    if (last !== null && f.fnAt.some((n) => n.name === last)) return "qualified-v8-name";
    if (f.fnAt.length && f.fnAt.every((n) => n.name === "")) return "anonymous-source-function";
    if (f.cleanName === "") return "v8-name-empty-source-named";
    return "unclassified";
  }
  return "unclassified";
}

// ---- copy of the coverage side (mapped functions only) ----
const lineStarts = new Map(), decodedMaps = new Map();
function prepare(cache, url) {
  const c = cache?.[url];
  if (!c || !c.lineLengths) return { reason: "no-source-map-cache-entry" };
  if (!lineStarts.has(url)) { const starts = []; let acc = 0; for (const len of c.lineLengths) { starts.push(acc); acc += len + 1; } lineStarts.set(url, starts); }
  if (!decodedMaps.has(url)) {
    let m = c.data;
    if (typeof m === "string") { try { m = JSON.parse(m); } catch { m = null; } }
    decodedMaps.set(url, m && m.mappings && !m.sections ? { decoded: decodeMappings(m.mappings), sources: m.sources ?? [], root: m.sourceRoot ?? "" } : null);
  }
  const dm = decodedMaps.get(url);
  return dm ? { starts: lineStarts.get(url), dm } : { reason: "source-map-unusable" };
}
function offsetToLineCol(starts, off) { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; } return { line0: lo, col: off - starts[lo] }; }
function sourcePath(dm, srcIdx, scriptPath) {
  let s = dm.sources[srcIdx]; if (s === undefined) return null;
  if (dm.root) s = dm.root.endsWith("/") ? dm.root + s : dm.root + "/" + s;
  if (s.startsWith("file:")) return fileURLToPath(s);
  return isAbsolute(s) ? resolve(s) : resolve(dirname(scriptPath), s);
}
function processEntry(row, covDir) {
  const mapped = new Map();
  for (const f of row.files) {
    const doc = JSON.parse(readFileSync(join(covDir, f), "utf8"));
    for (const script of doc.result ?? []) {
      if (!script.url.startsWith("file:")) continue;
      let scriptPath; try { scriptPath = fileURLToPath(script.url); } catch { continue; }
      const prep = prepare(doc["source-map-cache"], script.url);
      for (const fn of script.functions) {
        if (!(fn.ranges?.length && fn.ranges[0].count > 0)) continue;
        const start = fn.ranges[0].startOffset;
        if (start === 0) continue;
        let orig = null, reason = prep.reason ?? null;
        if (!reason) {
          const { line0, col } = offsetToLineCol(prep.starts, start);
          const p = originalPosition(prep.dm.decoded, line0, col);
          if (!p) reason = "no-segment-at-position";
          else { const sp = sourcePath(prep.dm, p.srcIdx, scriptPath); orig = sp ? { path: sp, line: p.line } : null; if (!orig) reason = "source-index-unresolved"; }
        }
        if (orig && inScope(orig.path)) {
          const status = classify(orig.path, orig.line, fn.functionName);
          mapped.set(`${rel(orig.path)}:${orig.line}:${fn.functionName}`, { file: rel(orig.path), abs: orig.path, line: orig.line, name: fn.functionName, status });
        }
      }
    }
  }
  return mapped;
}

// ---- main ----
const outDir = resolve(a["out-dir"]);
if (existsSync(outDir)) throw new Error(`out-dir exists, refusing to overwrite: ${outDir}`);
mkdirSync(outDir, { recursive: true });
const perRun = [], distinct = new Map();
for (const [spec, [journey, prefix]] of Object.entries(RUNS)) {
  const stepMap = readJson(join(resolve(a["stepmaps-dir"]), `stepmap-${spec}.json`));
  for (const i of [1, 2, 3]) {
    const label = `${spec}-r${i}`;
    const covDir = join(E, "cov", `${prefix}${i}`), meta = join(E, "cov", `${prefix}${i}-meta.jsonl`);
    const rows = readFileSync(meta, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const where = new Map(); // key -> {entry, places:Set}
    for (const row of rows) {
      const m = processEntry(row, covDir);
      let places;
      if (row.phase === "gap") places = ["gap"];
      else places = Object.entries(stepMap).filter(([k]) => row.name === k).flatMap(([, v]) => v);
      if (!places.length) continue; // pool = steps + gap only, as in the converter
      for (const [k, v] of m) { const w = where.get(k) ?? { entry: v, places: new Set() }; for (const p of places) w.places.add(p); where.set(k, w); }
    }
    const pool = sortCandidates([...where.entries()].map(([k, w]) => ({ file: w.entry.file, symbol: `${w.entry.name}@${w.entry.line}`, key: k, status: w.entry.status })));
    const sample = partialShuffle(pool, 30, mulberry32(SEED));
    const statusCounts = {}; for (const w of where.values()) statusCounts[w.entry.status] = (statusCounts[w.entry.status] ?? 0) + 1;
    const stored = readJson(join(resolve(a["conv-dir"]), `run-${label}.json`));
    const sampleNot = sample.filter((x) => !MATCHED.has(x.status)).map((x) => x.key).sort();
    const storedNot = (stored.i3a.notExact ?? []).map((x) => x.key).sort();
    const eq = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    const sortObj = (o) => Object.fromEntries(Object.entries(o).sort());
    const consistent = pool.length === stored.i3a.poolSize && eq(sortObj(statusCounts), sortObj(stored.mappedStatusCounts)) && eq(sampleNot, storedNot) &&
      sample.filter((x) => x.status === "exact").length === stored.i3a.exact;
    const unresolved = [];
    for (const [k, w] of where) {
      if (MATCHED.has(w.entry.status)) continue;
      const f = factsAt(w.entry.abs, w.entry.line, w.entry.name);
      const cat = category(w.entry.status, f);
      const rec = { key: k, file: w.entry.file, line: w.entry.line, v8Name: w.entry.name, status: w.entry.status, category: cat, inSeed7Sample: sample.some((x) => x.key === k), foundIn: [...w.places].sort(), facts: f };
      unresolved.push(rec);
      const d = distinct.get(k) ?? { key: k, file: w.entry.file, line: w.entry.line, v8Name: w.entry.name, status: w.entry.status, category: cat, runs: [], places: new Set(), facts: f };
      d.runs.push(label); for (const p of w.places) d.places.add(p); distinct.set(k, d);
      if (d.category !== cat) d.categoryDiffersAcrossRuns = true;
    }
    unresolved.sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
    perRun.push({ run: label, poolSize: pool.length, statusCounts: sortObj(statusCounts), storedPoolSize: stored.i3a.poolSize, storedStatusCounts: sortObj(stored.mappedStatusCounts), seed7SampleUnresolved: sampleNot, storedSeed7Unresolved: storedNot, consistent, unresolvedCount: unresolved.length, unresolved });
    console.log(JSON.stringify({ run: label, pool: pool.length, unresolved: unresolved.length, consistent }));
  }
}
const distinctList = [...distinct.values()].map((d) => ({ ...d, runs: d.runs.sort(), places: [...d.places].sort() })).sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
const byCategory = {}; for (const d of distinctList) byCategory[d.category] = (byCategory[d.category] ?? 0) + 1;
const result = { note: "Read-only list of I3a-pool functions with a status not counted as resolved (6.3a). Descriptive; not gate evidence; no rule changed.", seed: SEED, allConsistent: perRun.every((r) => r.consistent), distinctUnresolved: distinctList.length, distinctByCategory: byCategory, distinct: distinctList, perRun };
writeNew(join(outDir, "i3a-unresolved.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ out: join(outDir, "i3a-unresolved.json"), allConsistent: result.allConsistent, distinctUnresolved: distinctList.length, byCategory, sha: sha256(JSON.stringify(result)).slice(0, 12) }));
