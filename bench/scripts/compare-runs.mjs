// Read-only comparison of the baseline run and a revised run. Usage:
//   node bench/scripts/compare-runs.mjs <target> [--base bench/results] [--rev bench/results-r2]
// 1. site-level diff of callsites.jsonl (class and reason changes, matched by file:line:col:enclosing, in order)
// 2. graph-level diff (edges added / removed / changed, by stable edge id)
// 3. for every site that moved to H: re-open the project and check the callee declaration (interface PropertySignature,
//    single declaration, type at the DECLARATION is callable, not a bare type parameter)
// 4. for every property that received new `calls` edges: does the graph contain any outgoing implements_member edge from it
//    (i.e. any implementation the analyzer can link), and does any step-like caller exist
// Writes <rev>/<target>/comparison-vs-baseline.json only.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { loadProject } from "../../dist/src/index.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const arg = (n, d) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d);
const name = process.argv[2];
const baseDir = join(repoRoot, arg("--base", "bench/results"), name);
const revDir = join(repoRoot, arg("--rev", "bench/results-r2"), name);
const cfg = JSON.parse(readFileSync(join(repoRoot, "bench/g1a.config.json"), "utf8"));
const target = cfg.targets.find((t) => t.name === name);
const root = join(repoRoot, target.path);
const rd = (p) => readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

// ---- 1. site diff ----
const a = rd(join(baseDir, "callsites.jsonl")), b = rd(join(revDir, "callsites.jsonl"));
const key = (r) => `${r.file}:${r.line}:${r.col}:${r.enclosing}`;
const pending = new Map();
for (const r of b) (pending.get(key(r)) ?? pending.set(key(r), []).get(key(r))).push(r);
const sideChanges = {}, scopedChanges = {}, moved = [];
let missing = 0;
for (const r of a) {
  const c = pending.get(key(r))?.shift();
  if (!c) { missing++; continue; }
  const from = r.class + (r.reason ? `/${r.reason}` : ""), to = c.class + (c.reason ? `/${c.reason}` : "");
  if (from !== to) { sideChanges[`${from} -> ${to}`] = (sideChanges[`${from} -> ${to}`] ?? 0) + 1; if (r.inScope) { scopedChanges[`${from} -> ${to}`] = (scopedChanges[`${from} -> ${to}`] ?? 0) + 1; if (to === "H") moved.push(r); } }
}

// ---- 2. graph diff ----
const ga = JSON.parse(readFileSync(join(baseDir, "graph.json"), "utf8")), gb = JSON.parse(readFileSync(join(revDir, "graph.json"), "utf8"));
const ea = new Map(ga.edges.map((e) => [e.id, e])), eb = new Map(gb.edges.map((e) => [e.id, e]));
const added = [...eb.keys()].filter((k) => !ea.has(k)), removed = [...ea.keys()].filter((k) => !eb.has(k));
const changed = [...eb.keys()].filter((k) => ea.has(k) && JSON.stringify(ea.get(k)) !== JSON.stringify(eb.get(k)));
const addedByType = {};
for (const k of added) { const e = eb.get(k); const t = `${e.type}/${e.confidence}/${e.reason}`; addedByType[t] = (addedByType[t] ?? 0) + 1; }
const removedByType = {};
for (const k of removed) { const e = ea.get(k); const t = `${e.type}/${e.confidence}/${e.reason}`; removedByType[t] = (removedByType[t] ?? 0) + 1; }
const nodesAdded = gb.nodes.length - ga.nodes.length;
const unresolvedA = ga.unresolved.length, unresolvedB = gb.unresolved.length;

// ---- 3. verify the sites that moved to H ----
const project = loadProject({ root, tsconfig: target.tsconfig });
const checker = project.checker;
const byFile = new Map(project.files.map((f) => [f.path, f.sourceFile]));
const K = (k) => ts.SyntaxKind[k];
const unwrap = (e) => { let x = e; while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isTypeAssertionExpression(x)) x = x.expression; return x; };
const callsAt = (file, line, col) => {
  const sf = byFile.get(file); const out = [];
  const v = (n) => { if (ts.isCallExpression(n)) { const p = sf.getLineAndCharacterOfPosition(n.getStart(sf)); if (p.line + 1 === line && p.character + 1 === col) out.push(n); } ts.forEachChild(n, v); };
  v(sf); return out;
};
const verdict = {};
const bad = [];
const examples = {};
const targetProps = new Set();
for (const r of moved) {
  let verdictKey = "no-matching-call";
  for (const call of callsAt(r.file, r.line, r.col)) {
    const callee = unwrap(call.expression);
    if (!(ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee))) continue;
    const nm = ts.isIdentifier(callee) ? callee : callee.name;
    let sym = checker.getSymbolAtLocation(nm);
    if (sym && (sym.flags & ts.SymbolFlags.Alias)) { try { sym = checker.getAliasedSymbol(sym); } catch { sym = undefined; } }
    const ds = sym?.declarations ?? [];
    if (ds.length !== 1 || !ts.isPropertySignature(ds[0])) continue;
    const d = ds[0];
    const typeNode = d.type ? K(d.type.kind) : "untyped";
    const declType = checker.getTypeAtLocation(d);
    const okIface = ts.isInterfaceDeclaration(d.parent) && !d.questionToken && declType.getCallSignatures().length > 0;
    const isTypeParam = (declType.flags & ts.TypeFlags.TypeParameter) !== 0;
    verdictKey = okIface && !isTypeParam ? `ok: interface property, declaration type node ${typeNode}` : `NOT OK: iface=${ts.isInterfaceDeclaration(d.parent)} optional=${!!d.questionToken} callable=${declType.getCallSignatures().length > 0} typeParam=${isTypeParam}`;
    const sf = d.getSourceFile(); const pos = sf.getLineAndCharacterOfPosition(d.getStart(sf));
    targetProps.add(`${sf.fileName.replace(root.replace(/\\/g, "/") + "/", "")}#${(d.parent.name?.text ?? "?")}.${d.name.getText()}`);
    if (!okIface || isTypeParam) bad.push(`${r.file}:${r.line}`);
    if (!(verdictKey in examples)) examples[verdictKey] = [];
    if (examples[verdictKey].length < 3) examples[verdictKey].push(`${r.file}:${r.line} -> ${sf.fileName.replace(root.replace(/\\/g, "/") + "/", "")}:${pos.line + 1} ${d.getText().replace(/\s+/g, " ").slice(0, 90)}`);
    break;
  }
  verdict[verdictKey] = (verdict[verdictKey] ?? 0) + 1;
}

// ---- 4. linkage of the new H targets ----
const newCallTargets = new Set(added.map((k) => eb.get(k)).filter((e) => e.type === "calls").map((e) => e.to));
const implFrom = new Map();
for (const e of gb.edges) if (e.type === "implements_member") implFrom.set(e.from, (implFrom.get(e.from) ?? 0) + 1);
const withImpl = [...newCallTargets].filter((t) => implFrom.has(t));
const newCallEdges = added.map((k) => eb.get(k)).filter((e) => e.type === "calls");
const callersOfNew = new Set(newCallEdges.map((e) => e.from));

const result = {
  target: name, baseDir, revDir, siteMissingInRevised: missing,
  siteChangesAllFiles: sideChanges, siteChangesInScope: scopedChanges, movedToHInScope: moved.length,
  movedVerification: verdict, movedBadSites: bad, movedExamples: examples,
  graph: { edgesBase: ga.edges.length, edgesRevised: gb.edges.length, added: added.length, removed: removed.length, changed: changed.length, addedByType, removedByType, nodesAdded, unresolvedBase: unresolvedA, unresolvedRevised: unresolvedB },
  linkage: {
    newCallEdges: newCallEdges.length, distinctNewCallTargets: newCallTargets.size, distinctCallers: callersOfNew.size,
    newTargetsWithAnyImplementsMemberEdge: withImpl.length, newTargetsWithNone: newCallTargets.size - withImpl.length,
    note: "implements_member edges exist only where a class declares `implements`/extends the interface; object-literal and structural implementers are not linked",
  },
};
writeFileSync(join(revDir, "comparison-vs-baseline.json"), JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 1));
