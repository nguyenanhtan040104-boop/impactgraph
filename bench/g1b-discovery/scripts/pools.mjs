// Mechanical candidate pools for the labeled-change categories (scope lock 7.1 and 7.2). It uses the TypeScript compiler API only
// and does NOT import ImpactGraph; the call resolution below is this script's own and deliberately simple (a call counts only when the
// checker resolves it to a function-like declaration inside the scope root). Calls to interface or abstract members, any-typed
// receivers and unresolved symbols are NOT edges here; they are counted in `unresolvedCallCount` so the labeler can see them.
// Usage:
//   node pools.mjs --tsconfig <abs>/packages/core/build/tsconfig.build.json --scope-root <abs>/packages/core/src
//        --runs run-J1-r1.json,run-J2-r1.json,... --entrypoints entry.json --out-dir DIR
// entry.json: { "J1-S1": "ShopOrderResolver.addItemToOrder", ... }  (class.method, as confirmed in JOURNEY_OWNER_ANSWERS.md)
// "reached" = in the mapped delta of at least one step of the given runs (setup bucket NOT counted).
// Output: DIR/pool-<category>.json (new files only) and DIR/pools-summary.json. Pools are inputs for draw.mjs; nothing is drawn here.
// Category rules are the ones of scope lock 7.2; the "unrelated" pool is only a necessary condition: the labeler must still document
// that no call chain from a journey entrypoint exists (scope lock 7.2). NOT RUN.
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { args, readJson, sha256, sortCandidates, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["tsconfig", "scope-root", "runs", "entrypoints", "out-dir"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const scopeRoot = resolve(a["scope-root"]);
const norm = (p) => resolve(p).split("\\").join("/").toLowerCase();
const scopeNorm = norm(scopeRoot) + "/";
const inScope = (p) => norm(p).startsWith(scopeNorm);
const rel = (p) => relative(scopeRoot, p).split("\\").join("/");

const cfg = ts.getParsedCommandLineOfConfigFile(resolve(a.tsconfig), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
const program = ts.createProgram(cfg.fileNames, cfg.options);
const checker = program.getTypeChecker();

// reached keys from coverage runs
const reachedByFile = new Map();
for (const p of String(a.runs).split(",")) {
  const j = readJson(p);
  for (const st of Object.values(j.steps)) for (const k of st.mapped) {
    const [file, line, ...rest] = k.split(":");
    (reachedByFile.get(file) ?? reachedByFile.set(file, []).get(file)).push({ line: Number(line), name: rest.join(":").replace(/^(get|set|async|static) /, "") });
  }
}

// 1) collect function-like declarations in scope
const fns = []; const byNode = new Map(); const byQName = new Map();
for (const sf of program.getSourceFiles()) {
  if (sf.isDeclarationFile || !inScope(sf.fileName)) continue;
  const r = rel(sf.fileName);
  const lc = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;
  const visit = (n, cls) => {
    let nextCls = cls;
    if ((ts.isClassDeclaration(n) || ts.isClassExpression(n)) && n.name) nextCls = n;
    if (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isConstructorDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) ||
        ((ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && n.parent && (ts.isPropertyDeclaration(n.parent) || ts.isVariableDeclaration(n.parent)) && n.parent.name)) {
      const nameNode = ts.isConstructorDeclaration(n) ? null : n.name ?? n.parent?.name;
      const name = ts.isConstructorDeclaration(n) ? "constructor" : nameNode?.getText(sf);
      if (name) {
        const isMember = cls && (ts.isMethodDeclaration(n) || ts.isConstructorDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) || ts.isPropertyDeclaration(n.parent));
        const qname = isMember ? `${cls.name.getText(sf)}.${name}` : name;
        const rec = { id: `${r}#${qname}@${lc(n.getStart(sf))}`, file: r, symbol: qname, name, start: lc(n.getStart(sf)), bodyStart: n.body ? lc(n.body.getStart(sf)) : lc(n.getStart(sf)), cls: isMember ? cls : null, node: n, callees: new Set(), unresolved: 0, reached: false };
        fns.push(rec); byNode.set(n, rec);
        (byQName.get(qname) ?? byQName.set(qname, []).get(qname)).push(rec);
      }
    }
    ts.forEachChild(n, (c) => visit(c, nextCls));
  };
  visit(sf, null);
}
for (const f of fns) f.reached = (reachedByFile.get(f.file) ?? []).some((x) => x.line >= f.start && x.line <= f.bodyStart && (x.name === f.name || (f.name === "constructor" && x.name === f.cls?.name?.getText())));

// 2) edges: calls resolved to in-scope function-like declarations
function target(expr) {
  const node = ts.isPropertyAccessExpression(expr) ? expr.name : ts.isIdentifier(expr) ? expr : null;
  if (!node) return null;
  let s = checker.getSymbolAtLocation(node);
  if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
  const d = s?.valueDeclaration ?? s?.declarations?.[0];
  return d ?? null;
}
for (const f of fns) {
  const body = f.node.body;
  if (!body) continue;
  const walk = (n) => {
    if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
      let d = target(n.expression);
      if (d && ts.isClassDeclaration(d) && ts.isNewExpression(n)) d = d.members.find((m) => ts.isConstructorDeclaration(m)) ?? null;
      const t = d ? byNode.get(d) : null;
      if (t) f.callees.add(t.id); else f.unresolved++;
    }
    ts.forEachChild(n, walk);
  };
  walk(body);
}

// 3) pools
const heritageInScope = (cls) => {
  for (const h of cls.heritageClauses ?? []) for (const t of h.types) {
    let s = checker.getSymbolAtLocation(t.expression);
    if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
    const d = s?.declarations?.[0];
    if (!d || !inScope(d.getSourceFile().fileName)) continue;
    if (h.token === ts.SyntaxKind.ImplementsKeyword) return true;
    if (h.token === ts.SyntaxKind.ExtendsKeyword && ts.isClassDeclaration(d) && d.modifiers?.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword)) return true;
  }
  return false;
};
const asCand = (f) => ({ file: f.file, symbol: `${f.symbol}@${f.start}`, bodyStart: f.bodyStart, kind: f.cls ? "method" : "function", reached: f.reached, calleeCount: f.callees.size, unresolvedCallCount: f.unresolved });
const reachedFns = fns.filter((f) => f.reached);
const pools = {
  leaf: reachedFns.filter((f) => f.callees.size === 0).map(asCand),
  middle: reachedFns.filter((f) => f.cls && /^(service\/services|service\/helpers)\//.test(f.file) && f.callees.size >= 1).map(asCand),
  implementation: fns.filter((f) => f.cls && heritageInScope(f.cls)).map(asCand),
  cosmetic: reachedFns.map(asCand),
};
// types: exported interface or type alias in scope referenced from a reached function
const typeSet = new Map();
for (const f of reachedFns) {
  const walk = (n) => {
    if (ts.isTypeReferenceNode(n)) {
      let s = checker.getSymbolAtLocation(n.typeName);
      if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
      for (const d of s?.declarations ?? []) {
        if ((ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d)) && inScope(d.getSourceFile().fileName) && d.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) {
          const sf = d.getSourceFile(); const line = sf.getLineAndCharacterOfPosition(d.getStart(sf)).line + 1;
          typeSet.set(`${rel(sf.fileName)}#${d.name.getText(sf)}`, { file: rel(sf.fileName), symbol: `${d.name.getText(sf)}@${line}`, kind: ts.isInterfaceDeclaration(d) ? "interface" : "type-alias" });
        }
      }
    }
    ts.forEachChild(n, walk);
  };
  if (f.node.body) walk(f.node.body);
  for (const p of f.node.parameters ?? []) if (p.type) walk(p.type);
}
pools.types = [...typeSet.values()];
// unrelated: not reached and not in the direct-call closure of any entrypoint
const entry = readJson(a.entrypoints);
const closure = new Set(); const stack = [];
const missingEntrypoints = [];
for (const [step, q] of Object.entries(entry)) {
  const hits = byQName.get(q) ?? [];
  if (!hits.length) { missingEntrypoints.push({ step, symbol: q }); continue; } // C1-type finding: symbol not found in the Program
  for (const h of hits) if (!closure.has(h.id)) { closure.add(h.id); stack.push(h); }
}
const byId = new Map(fns.map((f) => [f.id, f]));
while (stack.length) { const f = stack.pop(); for (const c of f.callees) if (!closure.has(c)) { closure.add(c); stack.push(byId.get(c)); } }
// Scope lock 7.2: files that contain an unmapped in-scope covered function written in src (I3b) are excluded from this pool; the list is recorded.
const i3bFiles = new Set();
for (const p of String(a.runs).split(",")) for (const f of readJson(p).i3b?.srcWrittenFiles ?? []) i3bFiles.add(f);
const relFile = (f) => relative(scopeRoot, f.file ?? "").split("\\").join("/");
const unrelatedAll = fns.filter((f) => !f.reached && !closure.has(f.id));
pools.unrelated = unrelatedAll.filter((f) => !i3bFiles.has(f.file)).map(asCand);
const i3bExcluded = { files: [...i3bFiles].sort(), candidatesRemoved: unrelatedAll.length - pools.unrelated.length };

const summary = { note: "Mechanical pools only; the labeler documents chains and decides impact. Not impact labels.", tsconfig: a.tsconfig.split("\\").join("/"), programFilesInScope: new Set(fns.map((f) => f.file)).size, functionLikeInScope: fns.length, reachedFunctions: reachedFns.length, missingEntrypoints, pools: {} };
summary.i3bExcludedFromUnrelated = i3bExcluded;
for (const [name, list] of Object.entries(pools)) {
  const sorted = sortCandidates(list);
  const out = join(a["out-dir"], `pool-${name}.json`);
  writeNew(out, JSON.stringify(sorted, null, 2));
  summary.pools[name] = { size: sorted.length, file: out, sha256: sha256(JSON.stringify(sorted)) };
}
writeNew(join(a["out-dir"], "call-edges.json"), JSON.stringify({ note: "Resolved direct calls only (see header of pools.mjs). Used by hop-distance.mjs.", entrypoints: Object.fromEntries(Object.entries(entry).map(([s, q]) => [s, (byQName.get(q) ?? []).map((h) => h.id)])), functions: fns.map((f) => ({ id: f.id, file: f.file, symbol: f.symbol, name: f.name, start: f.start, bodyStart: f.bodyStart, callees: [...f.callees], unresolvedCallCount: f.unresolved })) }, null, 2));
writeNew(join(a["out-dir"], "pools-summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ functionLikeInScope: fns.length, missingEntrypoints: missingEntrypoints.length, pools: Object.fromEntries(Object.entries(summary.pools).map(([k, v]) => [k, v.size])) }));
