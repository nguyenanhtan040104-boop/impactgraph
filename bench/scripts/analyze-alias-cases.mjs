// Read-only analysis of the "const alias chain" dynamic-callee sites (proposal P-B, on hold). Usage:
//   node bench/scripts/analyze-alias-cases.mjs <target-name> [--out bench/results]
// Reads the BASELINE callsites.jsonl, re-opens the pinned project, and for every in-scope dynamic-callee site whose callee
// is a const alias chain that ends in statically bound declarations, records the exact declaration pattern. It does not
// call extractGraph and writes only <out>/<name>/analysis-alias-cases.json (a new file).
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
const K = (k) => ts.SyntaxKind[k];
const unwrap = (e) => { let x = e; while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isTypeAssertionExpression(x)) x = x.expression; return x; };
const isFnLike = (e) => { if (!e) return false; const x = unwrap(e); return ts.isArrowFunction(x) || ts.isFunctionExpression(x) || ts.isClassExpression(x); };
const hasMod = (n, k) => ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === k);
function bound(d) {
  if (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d) || ts.isMethodSignature(d) || ts.isConstructorDeclaration(d) || ts.isClassDeclaration(d) || ts.isFunctionExpression(d)) return true;
  if (ts.isVariableDeclaration(d)) { const l = d.parent; return ts.isVariableDeclarationList(l) && (l.flags & ts.NodeFlags.Const) !== 0 && isFnLike(d.initializer); }
  if (ts.isPropertyDeclaration(d)) return hasMod(d, ts.SyntaxKind.ReadonlyKeyword) && isFnLike(d.initializer);
  return false;
}
function resolveSym(node) {
  let sym = checker.getSymbolAtLocation(node);
  let viaAlias = false;
  if (sym && (sym.flags & ts.SymbolFlags.Alias)) { viaAlias = true; try { sym = checker.getAliasedSymbol(sym); } catch { return {}; } }
  if (sym && (!sym.declarations || sym.declarations.length === 0)) return {};
  return { sym, viaAlias };
}
const callsCache = new Map();
function callsAt(file, line, col) {
  if (!callsCache.has(file)) {
    const sf = byFile.get(file); const m = new Map();
    const v = (n) => { if (ts.isCallExpression(n) || ts.isNewExpression(n)) { const p = sf.getLineAndCharacterOfPosition(n.getStart(sf)); const k = `${p.line + 1}:${p.character + 1}`; (m.get(k) ?? m.set(k, []).get(k)).push(n); } ts.forEachChild(n, v); };
    v(sf); callsCache.set(file, m);
  }
  return callsCache.get(file).get(`${line}:${col}`) ?? [];
}
const rel = (d) => { const sf = d.getSourceFile(); const p = sf.getLineAndCharacterOfPosition(d.getStart(sf)); return `${sf.fileName.replace(root.replace(/\\/g, "/") + "/", "")}:${p.line + 1}`; };
const text = (d) => d.getText().replace(/\s+/g, " ").slice(0, 110);

/** Walk one alias chain. Returns { links, final } where final is the list of declarations the chain ends in, or a reason it does not. */
function chain(d) {
  const links = [];
  for (let depth = 0; depth < 8; depth++) {
    if (!ts.isVariableDeclaration(d) || !(d.parent.flags & ts.NodeFlags.Const) || !d.initializer) return { links, fail: `link-not-const-with-initializer:${K(d.kind)}` };
    const init = unwrap(d.initializer);
    links.push({ at: rel(d), annotated: !!d.type, cast: init !== d.initializer, initKind: K(init.kind), exported: hasMod(d.parent.parent, ts.SyntaxKind.ExportKeyword) });
    if (!(ts.isIdentifier(init) || ts.isPropertyAccessExpression(init))) return { links, fail: `initializer-${K(init.kind)}` };
    const nameNode = ts.isIdentifier(init) ? init : init.name;
    const { sym, viaAlias } = resolveSym(nameNode);
    if (!sym) return { links, fail: "no-symbol" };
    links[links.length - 1].viaImportOrReexport = viaAlias;
    if (ts.isPropertyAccessExpression(init)) {
      const rs = checker.getSymbolAtLocation(init.expression);
      const rd = rs?.declarations?.[0];
      links[links.length - 1].receiver = !rs ? "no-symbol" : (rs.flags & ts.SymbolFlags.Alias) ? "import-alias/namespace" : rd ? K(rd.kind) : "?";
      if (rs && (rs.flags & ts.SymbolFlags.Alias)) { const a = (() => { try { return checker.getAliasedSymbol(rs); } catch { return undefined; } })(); if (a) links[links.length - 1].receiver = `namespace-import(${(a.flags & ts.SymbolFlags.ValueModule) ? "module" : (a.flags & ts.SymbolFlags.Enum) ? "enum" : "other:" + a.flags})`; }
    }
    const ds = sym.declarations;
    if (ds.every(bound)) return { links, final: ds };
    if (ds.length === 1 && ts.isVariableDeclaration(ds[0])) { d = ds[0]; continue; }
    return { links, fail: `ends-in-non-bound:${ds.map((x) => K(x.kind)).join("+")}` };
  }
  return { links, fail: "chain-too-long" };
}

const cases = [];
const seen = new Set();
for (const s of sites) {
  const k = `${s.file}:${s.line}:${s.col}`; if (seen.has(k)) continue; seen.add(k);
  for (const call of callsAt(s.file, s.line, s.col)) {
    const callee = unwrap(call.expression);
    if (!(ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee))) continue;
    const nm = ts.isIdentifier(callee) ? callee : callee.name;
    const { sym } = resolveSym(nm);
    if (!sym || sym.declarations.length !== 1) continue;
    const d = sym.declarations[0];
    if (!ts.isVariableDeclaration(d) || !(d.parent.flags & ts.NodeFlags.Const) || !d.initializer) continue;
    const init = unwrap(d.initializer);
    if (!(ts.isIdentifier(init) || ts.isPropertyAccessExpression(init))) continue;
    const c = chain(d);
    if (!c.final) continue;
    const finalKinds = c.final.map((x) => K(x.kind));
    const inProject = c.final.map((x) => index.declToId.has(x));
    cases.push({
      site: `${s.file}:${s.line}`, calleeShape: ts.isIdentifier(callee) ? "identifier" : "member",
      calleeDecl: rel(d), chainLength: c.links.length, links: c.links,
      finalKinds, finalCount: c.final.length, finalAt: rel(c.final[0]), finalInProject: inProject.every(Boolean), finalExternal: inProject.every((x) => !x),
      crossFile: rel(d).split(":")[0] !== rel(c.final[0]).split(":")[0],
      annotatedAlias: c.links.some((l) => l.annotated), castInChain: c.links.some((l) => l.cast),
      reexportOrImport: c.links.some((l) => l.viaImportOrReexport),
      finalIsMethod: c.final.some((x) => ts.isMethodDeclaration(x) || ts.isMethodSignature(x)),
      finalIsOverloadSet: c.final.length > 1,
      finalIsClass: c.final.some((x) => ts.isClassDeclaration(x)),
      sample: text(d), _decl: d, _final: c.final,
    });
  }
}
// Does the BASELINE graph already link each alias symbol to its final target? (impact would flow through that edge)
const graph = JSON.parse(readFileSync(join(outDir, "graph.json"), "utf8"));
const refOut = new Map();
for (const e of graph.edges) if (e.type === "references") (refOut.get(e.from) ?? refOut.set(e.from, new Set()).get(e.from)).add(e.to);
const aliasLinks = new Map();
for (const c of cases) {
  const aid = index.declToId.get(c._decl);
  const fids = c._final.map((x) => index.declToId.get(x));
  aliasLinks.set(c.calleeDecl, { aliasIndexed: !!aid, directEdgeToFinal: !!aid && fids.every((f) => f && refOut.get(aid)?.has(f)), anyRefOut: !!aid && refOut.has(aid), chainLength: c.chainLength });
}
const linkSummary = { aliasDeclarations: aliasLinks.size, aliasIndexed: 0, referencesEdgeToFinalTarget: 0, reachableOnlyThroughLongerChain: 0, noReferencesEdge: 0 };
for (const v of aliasLinks.values()) { if (v.aliasIndexed) linkSummary.aliasIndexed++; if (v.directEdgeToFinal) linkSummary.referencesEdgeToFinalTarget++; else if (v.anyRefOut) linkSummary.reachableOnlyThroughLongerChain++; else linkSummary.noReferencesEdge++; }
const tally = (f) => { const m = {}; for (const c of cases) { const k = f(c); m[k] = (m[k] ?? 0) + 1; } return Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1])); };
const ex = (f, n = 3) => cases.filter(f).slice(0, n).map((c) => `${c.site} :: ${c.sample}  ->  ${c.finalAt} (${c.finalKinds.join("+")})`);
const result = {
  target: name, deadSites: sites.length, aliasCases: cases.length, distinctAliasDeclarations: new Set(cases.map((c) => c.calleeDecl)).size, distinctFinalTargets: new Set(cases.map((c) => c.finalAt)).size,
  baselineGraphLinkage: linkSummary, byFinalKinds: tally((c) => c.finalKinds.length > 1 ? `${c.finalKinds[0]} x${c.finalKinds.length}` : c.finalKinds[0]),
  byChainLength: tally((c) => String(c.chainLength)),
  byCalleeShape: tally((c) => c.calleeShape),
  byFinalLocation: tally((c) => c.finalInProject ? "in-project" : c.finalExternal ? "external (would be class E, not R)" : "mixed"),
  byCrossFile: tally((c) => c.crossFile ? "cross-file" : "same-file"),
  byAnnotatedAlias: tally((c) => c.annotatedAlias ? "alias has a type annotation" : "no annotation"),
  byCast: tally((c) => c.castInChain ? "cast (as/satisfies/!) in chain" : "no cast"),
  byImportOrReexport: tally((c) => c.reexportOrImport ? "chain goes through an import/re-export specifier" : "direct"),
  byInitializerReceiver: tally((c) => c.links.map((l) => l.receiver ?? "(identifier)").join(" > ")),
  finalIsMethod: cases.filter((c) => c.finalIsMethod).length, finalIsClass: cases.filter((c) => c.finalIsClass).length, finalIsOverloadSet: cases.filter((c) => c.finalIsOverloadSet).length,
  examples: { methodFinal: ex((c) => c.finalIsMethod), classFinal: ex((c) => c.finalIsClass), overload: ex((c) => c.finalIsOverloadSet), annotated: ex((c) => c.annotatedAlias), crossFile: ex((c) => c.crossFile), sameFile: ex((c) => !c.crossFile), multiLink: ex((c) => c.chainLength > 1), external: ex((c) => c.finalExternal), cast: ex((c) => c.castInChain, 4), reexport: ex((c) => c.reexportOrImport, 3) },
};
writeFileSync(join(outDir, "analysis-alias-cases.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ ...result, examples: undefined }, null, 1));
for (const [k, v] of Object.entries(result.examples)) { console.log("--", k); for (const l of v) console.log("  ", l.slice(0, 220)); }
