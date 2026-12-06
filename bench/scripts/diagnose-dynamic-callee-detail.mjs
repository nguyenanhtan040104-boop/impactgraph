// Read-only second-stage diagnostic. Usage: node bench/scripts/diagnose-dynamic-callee-detail.mjs <target-name>
// Replays, outside the analyzer, the decision the extractor made at every stored in-scope `dynamic-callee` site:
// same symbol resolution, ALL declarations of the symbol (not only the first), which of them is statically bound,
// which one made the site dynamic. Also classifies const initializers (alias chain, call results) and interface
// function-valued properties. It never calls extractGraph, never reads or writes graph.json, and writes only
// bench/results/<name>/diagnosis-dynamic-callee-detail.json (a new file; baseline files are not touched).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { buildIndex, loadProject } from "../../dist/src/index.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cfg = JSON.parse(readFileSync(join(repoRoot, "bench/g1a.config.json"), "utf8"));
const name = process.argv[2];
const target = cfg.targets.find((t) => t.name === name);
const root = join(repoRoot, target.path);
const outDir = join(repoRoot, process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "bench/results", name);
const sites = readFileSync(join(outDir, "callsites.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
  .filter((r) => r.inScope && r.class === "U" && r.reason === "dynamic-callee");

const project = loadProject({ root, tsconfig: target.tsconfig });
const index = buildIndex(project);
const checker = project.checker;
const byFile = new Map(project.files.map((f) => [f.path, f.sourceFile]));
const projectSf = new Set(project.files.map((f) => f.sourceFile));
const K = (k) => ts.SyntaxKind[k];

const unwrap = (e) => { let x = e; while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isTypeAssertionExpression(x)) x = x.expression; return x; };
const isFnLike = (e) => { if (!e) return false; const x = unwrap(e); return ts.isArrowFunction(x) || ts.isFunctionExpression(x) || ts.isClassExpression(x); };
const hasMod = (n, k) => ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === k);
// Copy of the analyzer's rule (src/ts/edges.ts staticallyBound), without the class-reassignment refinement.
function bound(d) {
  if (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d) || ts.isMethodSignature(d) || ts.isConstructorDeclaration(d) || ts.isClassDeclaration(d) || ts.isFunctionExpression(d)) return true;
  if (ts.isVariableDeclaration(d)) { const l = d.parent; return ts.isVariableDeclarationList(l) && (l.flags & ts.NodeFlags.Const) !== 0 && isFnLike(d.initializer); }
  if (ts.isPropertyDeclaration(d)) return hasMod(d, ts.SyntaxKind.ReadonlyKeyword) && isFnLike(d.initializer);
  return false;
}
function resolveSymbol(node) {
  let sym = ts.isIdentifier(node) && node.parent && ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
  if (sym && (sym.flags & ts.SymbolFlags.Alias)) { try { sym = checker.getAliasedSymbol(sym); } catch { return undefined; } }
  if (sym && (!sym.declarations || sym.declarations.length === 0)) return undefined;
  return sym;
}
const callsCache = new Map();
function callAt(file, line, col) {
  if (!callsCache.has(file)) {
    const sf = byFile.get(file); const m = new Map();
    const v = (n) => { if (ts.isCallExpression(n) || ts.isNewExpression(n)) { const p = sf.getLineAndCharacterOfPosition(n.getStart(sf)); const k = `${p.line + 1}:${p.character + 1}`; (m.get(k) ?? m.set(k, []).get(k)).push(n); } ts.forEachChild(n, v); };
    v(sf); callsCache.set(file, m);
  }
  return callsCache.get(file).get(`${line}:${col}`) ?? [];
}
const lineText = (file, line) => byFile.get(file).text.split("\n")[line - 1].trim().slice(0, 130);
const loc = (d) => { const sf = d.getSourceFile(); const p = sf.getLineAndCharacterOfPosition(d.getStart(sf)); return `${sf.fileName.replace(root.replace(/\\/g, "/") + "/", "")}:${p.line + 1}`; };

/** Follow `const a = b` / `const a = ns.b` aliases to a statically bound function, if the chain ends in one. */
function aliasTarget(d, depth = 0) {
  if (depth > 6 || !ts.isVariableDeclaration(d) || !d.initializer) return null;
  const init = unwrap(d.initializer);
  if (!(ts.isIdentifier(init) || ts.isPropertyAccessExpression(init))) return null;
  let s = checker.getSymbolAtLocation(ts.isIdentifier(init) ? init : init.name);
  if (s && (s.flags & ts.SymbolFlags.Alias)) { try { s = checker.getAliasedSymbol(s); } catch { return null; } }
  const ds = s?.declarations ?? [];
  if (ds.length === 0) return null;
  if (ds.every(bound)) return { kind: "single-bound-function", at: loc(ds[0]), count: ds.length, declKinds: ds.map((x) => K(x.kind)) };
  if (ds.length === 1 && ts.isVariableDeclaration(ds[0])) { const n = aliasTarget(ds[0], depth + 1); if (n) return n; }
  return { kind: "alias-to-non-bound", declKinds: ds.map((x) => K(x.kind)), at: loc(ds[0]) };
}

const groups = new Map();
const add = (key, ex) => { const g = groups.get(key) ?? { count: 0, examples: [] }; g.count++; if (g.examples.length < 4) g.examples.push(ex); groups.set(key, g); };
const ifaceDetail = { total: 0, interfaceDecl: 0, abstractClassMember: 0, typeLiteral: 0, other: 0, callable: 0, notCallable: 0, readonly: 0, mutable: 0, multiDecl: 0, singleDecl: 0 };
const ifaceNotCallable = [];
let unmatched = 0;

const posKey = (x) => `${x.file}:${x.line}:${x.col}`;
const siteCount = new Map();
for (const s of sites) siteCount.set(posKey(s), (siteCount.get(posKey(s)) ?? 0) + 1);
let reconciled = 0, unreconciled = 0;
function predictedDynamic(call) {
  const callee = unwrap(call.expression);
  if (!(ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee))) {
    if (ts.isElementAccessExpression(callee) || ts.isFunctionExpression(callee) || ts.isArrowFunction(callee) || callee.kind === ts.SyntaxKind.SuperKeyword) return false;
    return true;
  }
  const sym = resolveSymbol(ts.isIdentifier(callee) ? callee : callee.name);
  return !!sym && sym.declarations.some((d) => !bound(d));
}
const seen = new Set();
for (const s of sites) {
  if (seen.has(posKey(s))) continue; seen.add(posKey(s));
  const cands = callAt(s.file, s.line, s.col);
  if (cands.length === 0) { unmatched++; continue; }
  const dyn = cands.filter(predictedDynamic);
  if (dyn.length === siteCount.get(posKey(s))) reconciled += dyn.length; else { unreconciled += siteCount.get(posKey(s)); add("Z. UNRECONCILED position (recorded dynamic sites differ from replayed)", `${s.file}:${s.line} sites=${siteCount.get(posKey(s))} replayed=${dyn.length} ${lineText(s.file, s.line)}`); continue; }
  for (const call of dyn) {
  const callee = unwrap(call.expression);
  let nameNode, shape;
  if (ts.isIdentifier(callee)) { nameNode = callee; shape = "identifier"; }
  else if (ts.isPropertyAccessExpression(callee)) { nameNode = callee.name; shape = "member"; }
  else { add(`D'. callee is itself a call/other expression (${K(callee.kind)}): curried or call-result callee`, `${s.file}:${s.line} ${lineText(s.file, s.line)}`); continue; }
  const sym = resolveSymbol(nameNode);
  const ex = `${s.file}:${s.line} ${lineText(s.file, s.line)}`;
  if (!sym) { add("no-symbol", ex); continue; }
  const ds = sym.declarations;
  const info = ds.map((d) => ({ kind: K(d.kind), indexed: index.declToId.has(d), inProject: projectSf.has(d.getSourceFile()), bound: bound(d) }));
  const unbound = ds.filter((d) => !bound(d));
  if (unbound.length === 0) { add(`Y. every declaration is bound by the replicated rule but the site is dynamic; decls ${info.map((i) => i.kind + (i.indexed ? "[idx]" : "[not-idx]")).join("+")}`, ex); continue; }
  const trig = unbound[0];
  const tk = K(trig.kind);
  let key;
  if (ts.isParameter(trig)) key = "A. parameter (dynamic by nature)";
  else if (ts.isBindingElement(trig)) key = "A. destructured binding (dynamic by nature)";
  else if (ts.isPropertySignature(trig)) {
    ifaceDetail.total++;
    const owner = trig.parent;
    const ok = ts.isInterfaceDeclaration(owner) ? "interfaceDecl" : ts.isTypeLiteralNode(owner) ? "typeLiteral" : "other";
    ifaceDetail[ok]++;
    const t = checker.getTypeAtLocation(nameNode);
    const callable = t.getCallSignatures().length > 0;
    ifaceDetail[callable ? "callable" : "notCallable"]++;
    if (!callable && ifaceNotCallable.length < 5) ifaceNotCallable.push(`${s.file}:${s.line} ${lineText(s.file, s.line)}`);
    ifaceDetail[hasMod(trig, ts.SyntaxKind.ReadonlyKeyword) ? "readonly" : "mutable"]++;
    ifaceDetail[ds.length > 1 ? "multiDecl" : "singleDecl"]++;
    key = `B. function-valued property signature in ${ok}${callable ? "" : " (type NOT callable by checker)"}`;
  } else if (ts.isVariableDeclaration(trig)) {
    const l = trig.parent; const isConst = (l.flags & ts.NodeFlags.Const) !== 0;
    if (!isConst) key = "F. let/var variable (mutable)";
    else if (!trig.initializer) key = "F. const without initializer";
    else {
      const init = unwrap(trig.initializer);
      if (ts.isCallExpression(init)) {
        const t = checker.getTypeAtLocation(nameNode);
        key = `D. const = call result${t.getCallSignatures().length ? "" : " (type not callable)"}`;
      } else if (ts.isIdentifier(init) || ts.isPropertyAccessExpression(init)) {
        const a = aliasTarget(trig);
        key = a?.kind === "single-bound-function" ? "C. const alias chain ending in ONE statically bound function"
          : a?.kind === "alias-to-non-bound" ? "C'. const alias chain ending in a non-bound declaration (" + a.declKinds.join("+") + ")"
          : `C''. const = ${K(init.kind)} (could not follow)`;
      } else key = `E. const = ${K(init.kind)}`;
    }
  } else if (ts.isPropertyDeclaration(trig)) key = `G. class property (${hasMod(trig, ts.SyntaxKind.ReadonlyKeyword) ? "readonly" : "mutable"}, ${isFnLike(trig.initializer) ? "fn initializer" : "no fn initializer"})`;
  else key = `H. other ${tk}`;
  // flag the anomaly: every declaration bound would not be dynamic; record all kinds for FunctionDeclaration-first cases
  const first = ds[0];
  if ((ts.isFunctionDeclaration(first) || (ts.isVariableDeclaration(first) && isFnLike(first.initializer))) ) key = `X. first declaration is bound (${K(first.kind)}) but site is dynamic; triggering decl ${tk}; all decls ${info.map((i) => i.kind + (i.indexed ? "[idx]" : "[not-idx]") + (i.bound ? "[bound]" : "[UNBOUND]")).join("+")}`;
  add(key, ex);
  }
}
const out = { target: name, sites: sites.length, unmatched, reconciled, unreconciled, groups: [...groups.entries()].sort((a, b) => b[1].count - a[1].count).map(([group, g]) => ({ group, ...g })), interfacePropertySignatures: { ...ifaceDetail, notCallableExamples: ifaceNotCallable } };
writeFileSync(join(outDir, "diagnosis-dynamic-callee-detail.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`${sites.length} sites, ${unmatched} unmatched, reconciled ${reconciled}, unreconciled ${unreconciled}`);
for (const g of out.groups) console.log(String(g.count).padStart(5), g.group);
console.log(JSON.stringify(out.interfacePropertySignatures));
