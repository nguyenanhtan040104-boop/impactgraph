// Read-only audit of EVERY const alias declaration behind the baseline dynamic-callee sites (P-B pre-registration).
// Usage: node bench/scripts/audit-alias-declarations.mjs <target> [--out bench/results]
// Inputs: baseline callsites.jsonl + baseline graph.json + the pinned checkout. It never calls extractGraph and writes only
//   <out>/<target>/audit-alias-declarations.json and audit-alias-declarations.csv (reviewer sheet, VERDICT columns blank).
// The rule columns are MECHANICAL checks of the pre-registered rule (bench/PROPOSAL_P-B.md section 2). They are not verdicts:
// whether each alias really points at the stated function is for the independent reviewer.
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
const graph = JSON.parse(readFileSync(join(outDir, "graph.json"), "utf8"));

const project = loadProject({ root, tsconfig: target.tsconfig });
const index = buildIndex(project);
const checker = project.checker;
const byFile = new Map(project.files.map((f) => [f.path, f.sourceFile]));
const K = (k) => ts.SyntaxKind[k];
const rootNorm = root.replace(/\\/g, "/") + "/";
const rel = (d) => { const sf = d.getSourceFile(); const p = sf.getLineAndCharacterOfPosition(d.getStart(sf)); return { file: sf.fileName.replace(rootNorm, ""), line: p.line + 1 }; };
const unwrapPlain = (e) => { let x = e; while (ts.isParenthesizedExpression(x)) x = x.expression; return x; };
const unwrapAll = (e) => { let x = e; while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isTypeAssertionExpression(x)) x = x.expression; return x; };
const isFnLike = (e) => { if (!e) return false; const x = unwrapAll(e); return ts.isArrowFunction(x) || ts.isFunctionExpression(x); };
const isConstDecl = (d) => ts.isVariableDeclaration(d) && ts.isVariableDeclarationList(d.parent) && (d.parent.flags & ts.NodeFlags.Const) !== 0;
const callsCache = new Map();
function callsAt(file, line, col) {
  if (!callsCache.has(file)) {
    const sf = byFile.get(file); const m = new Map();
    const v = (n) => { if (ts.isCallExpression(n) || ts.isNewExpression(n)) { const p = sf.getLineAndCharacterOfPosition(n.getStart(sf)); const k = `${p.line + 1}:${p.character + 1}`; (m.get(k) ?? m.set(k, []).get(k)).push(n); } ts.forEachChild(n, v); };
    v(sf); callsCache.set(file, m);
  }
  return callsCache.get(file).get(`${line}:${col}`) ?? [];
}
/** Re-export check: kinds of alias declarations the checker walks through to reach the symbol. */
function aliasKinds(sym) {
  const kinds = []; const seen = new Set();
  while (sym && (sym.flags & ts.SymbolFlags.Alias) && !seen.has(sym)) {
    seen.add(sym);
    const d = sym.declarations?.[0]; kinds.push(d ? K(d.kind) : "?");
    let next; try { next = checker.getImmediateAliasedSymbol(sym); } catch { next = undefined; }
    sym = next;
  }
  return { kinds, final: sym };
}
function resolveLink(nameNode) {
  const sym = checker.getSymbolAtLocation(nameNode);
  if (!sym) return { fail: "no-symbol" };
  const { kinds, final } = aliasKinds(sym);
  const target = (sym.flags & ts.SymbolFlags.Alias) ? final : sym;
  if (!target || !target.declarations || target.declarations.length === 0) return { fail: "no-declarations", kinds };
  return { sym: target, kinds };
}

const boundFinal = (d) => ts.isFunctionDeclaration(d) || (isConstDecl(d) && isFnLike(d.initializer));

/** Evaluate the pre-registered rule for one alias declaration. */
function evaluate(aliasDecl) {
  const reasons = []; const flags = []; const links = [];
  let d = aliasDecl; let finalDecls = null;
  for (let depth = 0; depth < 8; depth++) {
    if (!isConstDecl(d) || !d.initializer) { reasons.push(`link-not-const-with-initializer:${K(d.kind)}`); break; }
    if (depth === 3) { reasons.push("chain-longer-than-3"); break; }
    const raw = d.initializer; const plain = unwrapPlain(raw); const init = unwrapAll(raw); // look through casts to audit them, but exclude them
    if (init !== plain) reasons.push("cast-or-nonnull-in-chain");
    if (!(ts.isIdentifier(init) || ts.isPropertyAccessExpression(init))) { reasons.push(`initializer-${K(init.kind)}`); break; }
    const link = { at: rel(d), annotated: !!d.type, initializer: init.getText().slice(0, 60), receiver: null, reexportKinds: [] };
    if (ts.isPropertyAccessExpression(init)) {
      let rs = checker.getSymbolAtLocation(init.expression);
      if (rs && (rs.flags & ts.SymbolFlags.Alias)) { try { rs = checker.getAliasedSymbol(rs); } catch { rs = undefined; } }
      const isNs = !!rs && (rs.flags & (ts.SymbolFlags.ValueModule | ts.SymbolFlags.NamespaceModule)) !== 0 && (rs.declarations ?? []).some((x) => ts.isSourceFile(x));
      link.receiver = isNs ? "es-module-namespace" : `NOT-NAMESPACE:${rs?.declarations?.[0] ? K(rs.declarations[0].kind) : "?"}`;
      if (!isNs) reasons.push("receiver-not-an-es-namespace");
    }
    const nameNode = ts.isIdentifier(init) ? init : init.name;
    const r = resolveLink(nameNode);
    if (r.fail) { reasons.push(r.fail); links.push(link); break; }
    link.reexportKinds = [...(r.kinds ?? [])];
    // A namespace member that is declared in a different file than the namespace module was re-exported (export * / export { x } from).
    if (link.receiver === "es-module-namespace") {
      let rs2 = checker.getSymbolAtLocation(init.expression);
      if (rs2 && (rs2.flags & ts.SymbolFlags.Alias)) { try { rs2 = checker.getAliasedSymbol(rs2); } catch { rs2 = undefined; } }
      const modFile = rs2?.declarations?.find((x) => ts.isSourceFile(x))?.fileName;
      const declFile = r.sym.declarations[0].getSourceFile().fileName;
      if (modFile && modFile !== declFile) { link.reexportKinds.push("DECLARED-IN-OTHER-FILE-THAN-NAMESPACE-MODULE"); reasons.push("re-export-hop"); }
    }
    // an import binding is a plain use of another module's export; ExportSpecifier / NamespaceExport / ExportDeclaration mean a re-export hop
    if ((r.kinds ?? []).some((k) => k === "ExportSpecifier" || k === "NamespaceExport" || k === "ExportAssignment")) reasons.push("re-export-hop");
    links.push(link);
    const ds = r.sym.declarations;
    if (ds.length > 1 && !ds.every((x) => ts.isFunctionDeclaration(x))) { reasons.push(`target-has-${ds.length}-declarations-not-all-function-declarations`); break; }
    if (ds.every(boundFinal)) { finalDecls = ds; break; }
    if (ds.length === 1 && isConstDecl(ds[0])) { d = ds[0]; continue; }
    reasons.push(`ends-in-non-function:${ds.map((x) => K(x.kind)).join("+")}`); break;
  }
  if (!finalDecls && reasons.length === 0) reasons.push("no-final-target");
  if (finalDecls) {
    if (!finalDecls.every((x) => index.declToId.has(x))) reasons.push("final-target-not-in-project");
    if (finalDecls.some((x) => ts.isMethodDeclaration(x) || ts.isGetAccessorDeclaration(x) || ts.isClassDeclaration(x))) reasons.push("final-target-method-getter-or-class");
    if (finalDecls.length > 1) flags.push(`overload-set-of-${finalDecls.length}-function-declarations (one symbol)`);
    if (finalDecls.some((x) => !ts.isFunctionDeclaration(x))) flags.push("final-target-is-const-bound-function-expression-not-a-function-declaration");
    if (links.some((l) => l.annotated)) flags.push("alias-has-type-annotation");
    if (links.some((l) => l.reexportKinds.length)) flags.push(`import-or-alias-hop:${[...new Set(links.flatMap((l) => l.reexportKinds))].join(",")}`);
  }
  return { qualifies: reasons.length === 0, exclusionReasons: [...new Set(reasons)], flags, links, finalDecls };
}

// ---- gather alias declarations from the baseline dynamic sites -------------------------------------------------
const aliases = new Map(); // key = alias declaration location
const seen = new Set();
for (const s of sites) {
  const k = `${s.file}:${s.line}:${s.col}`; if (seen.has(k)) continue; seen.add(k);
  for (const call of callsAt(s.file, s.line, s.col)) {
    const callee = unwrapAll(call.expression);
    if (!(ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee))) continue;
    const r = resolveLink(ts.isIdentifier(callee) ? callee : callee.name);
    if (!r.sym || r.sym.declarations.length !== 1) continue;
    const d = r.sym.declarations[0];
    if (!isConstDecl(d) || !d.initializer) continue;
    const init = unwrapAll(d.initializer);
    if (!(ts.isIdentifier(init) || ts.isPropertyAccessExpression(init))) continue;
    const ev = evaluate(d);
    if (!ev.finalDecls) continue; // not an "alias chain ending in a bound function": belongs to other groups (C' in the diagnosis)
    const at = rel(d); const key = `${at.file}:${at.line}`;
    const rec = aliases.get(key) ?? { decl: d, at, ev, callers: new Map(), sites: [] };
    rec.sites.push(`${s.file}:${s.line}`);
    rec.callers.set(s.enclosing, (rec.callers.get(s.enclosing) ?? 0) + 1);
    aliases.set(key, rec);
  }
}

const refOut = new Map();
for (const e of graph.edges) if (e.type === "references") (refOut.get(e.from) ?? refOut.set(e.from, new Map()).get(e.from)).set(e.to, e);
const nodeIds = new Set(graph.nodes.map((n) => n.id));

const rows = [];
for (const [key, rec] of [...aliases.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const aliasId = index.declToId.get(rec.decl) ?? null;
  const finalIds = [...new Set(rec.ev.finalDecls.map((x) => index.declToId.get(x)).filter(Boolean))];
  const nextHop = rec.ev.links.length ? null : null;
  const directRef = aliasId && finalIds.length === 1 ? refOut.get(aliasId)?.get(finalIds[0]) : undefined;
  rows.push({
    alias: key, aliasId, name: rec.decl.name.getText(), exported: ts.canHaveModifiers(rec.decl.parent.parent) && (ts.getModifiers(rec.decl.parent.parent) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
    initializer: rec.ev.links[0]?.initializer, chainLength: rec.ev.links.length, receiver: rec.ev.links.map((l) => l.receiver ?? "(identifier)").join(" > "),
    finalAt: `${rel(rec.ev.finalDecls[0]).file}:${rel(rec.ev.finalDecls[0]).line}`, finalKind: rec.ev.finalDecls.map((x) => K(x.kind)).join("+"), finalIds,
    callSites: rec.sites.length, distinctCallers: rec.callers.size, callers: [...rec.callers.keys()].sort(),
    qualifies: rec.ev.qualifies, exclusionReasons: rec.ev.exclusionReasons, flags: rec.ev.flags,
    baselineGraph: { aliasNodeExists: !!aliasId && nodeIds.has(aliasId), directReferencesEdgeToFinal: !!directRef, edgeConfidence: directRef?.confidence ?? null, edgeReason: directRef?.reason ?? null },
  });
  void nextHop;
}
const summary = {
  target: name, aliasDeclarations: rows.length, callSites: rows.reduce((a, r) => a + r.callSites, 0),
  qualifyUnderPreRegisteredRule: rows.filter((r) => r.qualifies).length, excluded: rows.filter((r) => !r.qualifies).length,
  qualifyingCallSites: rows.filter((r) => r.qualifies).reduce((a, r) => a + r.callSites, 0),
  excludedByReason: rows.filter((r) => !r.qualifies).reduce((m, r) => { for (const x of r.exclusionReasons) m[x] = (m[x] ?? 0) + 1; return m; }, {}),
  flagCounts: rows.reduce((m, r) => { for (const f of r.flags) { const k = f.replace(/:.*$/, "").replace(/-of-\d+-/, "-of-N-"); m[k] = (m[k] ?? 0) + 1; } return m; }, {}),
  finalKindCounts: rows.reduce((m, r) => { m[r.finalKind] = (m[r.finalKind] ?? 0) + 1; return m; }, {}),
  directReferencesEdgeToFinal: rows.filter((r) => r.baselineGraph.directReferencesEdgeToFinal).length,
  qualifyingAndFinalIsFunctionDeclarationOnly: rows.filter((r) => r.qualifies && !r.flags.some((f) => f.startsWith("final-target-is-const-bound"))).length,
};
writeFileSync(join(outDir, "audit-alias-declarations.json"), JSON.stringify({ summary, rows }, null, 2) + "\n");
const csv = (rs) => rs.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""').replace(/\r?\n/g, "\\n")}"`).join(",")).join("\n") + "\n";
writeFileSync(join(outDir, "audit-alias-declarations.csv"), csv([
  ["no", "alias_declaration", "alias_name", "initializer", "claimed_final_target", "final_kind", "call_sites", "distinct_callers", "mechanical_rule_result", "exclusion_reasons", "flags", "VERDICT (alias-points-at-target | wrong-target | not-an-alias)", "reviewer_comment"],
  ...rows.map((r, i) => [i + 1, r.alias, r.name, r.initializer, r.finalAt, r.finalKind, r.callSites, r.distinctCallers, r.qualifies ? "qualifies" : "excluded", r.exclusionReasons.join("; "), r.flags.join("; "), "", ""]),
]));
console.log(JSON.stringify(summary, null, 1));
