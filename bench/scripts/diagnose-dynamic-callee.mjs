// Read-only diagnostic. Usage: node bench/scripts/diagnose-dynamic-callee.mjs <target-name>
// Takes the stored baseline callsites.jsonl, re-opens the pinned project, and for every in-scope `dynamic-callee`
// site records what the callee actually is (declaration kind and shape). It does not call the extractor, does not
// touch the graph and writes only bench/results/<name>/diagnosis-dynamic-callee.json.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { loadProject } from "../../dist/src/index.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cfg = JSON.parse(readFileSync(join(repoRoot, "bench/g1a.config.json"), "utf8"));
const name = process.argv[2];
const target = cfg.targets.find((t) => t.name === name);
const root = join(repoRoot, target.path);
const outDir = join(repoRoot, "bench/results", name);
const sites = readFileSync(join(outDir, "callsites.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
  .filter((r) => r.inScope && r.class === "U" && r.reason === "dynamic-callee");

const project = loadProject({ root, tsconfig: target.tsconfig });
const checker = project.checker;
const byFile = new Map(project.files.map((f) => [f.path, f.sourceFile]));
const K = (k) => ts.SyntaxKind[k];

function unwrap(e) {
  let x = e;
  while (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isTypeAssertionExpression(x)) x = x.expression;
  return x;
}
const callsByPos = new Map();
function callsOf(file) {
  if (!callsByPos.has(file)) {
    const sf = byFile.get(file);
    const m = new Map();
    const visit = (n) => {
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        const p = sf.getLineAndCharacterOfPosition(n.getStart(sf));
        m.set(`${p.line + 1}:${p.character + 1}`, n);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
    callsByPos.set(file, m);
  }
  return callsByPos.get(file);
}
const isFnLike = (e) => { if (!e) return false; const x = unwrap(e); return ts.isArrowFunction(x) || ts.isFunctionExpression(x) || ts.isClassExpression(x); };
const isProject = (sf) => project.files.some((f) => f.sourceFile === sf);

const groups = new Map();
const examples = new Map();
let unmatched = 0;
for (const s of sites) {
  const call = callsOf(s.file).get(`${s.line}:${s.col}`);
  if (!call) { unmatched++; continue; }
  const callee = unwrap(call.expression);
  const shape = ts.isIdentifier(callee) ? "identifier-callee" : ts.isPropertyAccessExpression(callee) ? "member-callee" : ts.isElementAccessExpression(callee) ? "element-callee" : K(callee.kind);
  const nameNode = ts.isIdentifier(callee) ? callee : ts.isPropertyAccessExpression(callee) ? callee.name : callee;
  let sym = checker.getSymbolAtLocation(nameNode);
  if (sym && sym.flags & ts.SymbolFlags.Alias) { try { sym = checker.getAliasedSymbol(sym); } catch { sym = undefined; } }
  const d = sym?.declarations?.[0];
  let group;
  if (!d) group = "no-declaration";
  else if (ts.isParameter(d)) group = `Parameter / ${d.type ? K(d.type.kind) : "untyped"}`;
  else if (ts.isPropertySignature(d)) {
    const owner = d.parent;
    const ownerKind = ts.isInterfaceDeclaration(owner) ? "interface" : ts.isTypeLiteralNode(owner) ? "type-literal" : K(owner.kind);
    const ty = d.type ? (ts.isFunctionTypeNode(d.type) ? "function-type" : K(d.type.kind)) : "untyped";
    group = `PropertySignature in ${ownerKind} / ${ty}${isProject(d.getSourceFile()) ? "" : " (declared outside project)"}`;
  } else if (ts.isMethodSignature(d)) group = "MethodSignature (unexpected)";
  else if (ts.isVariableDeclaration(d)) {
    const list = d.parent;
    const kind = ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) ? "const" : (list.flags & ts.NodeFlags.Let) ? "let" : "var";
    group = `Variable ${kind} / initializer ${d.initializer ? (isFnLike(d.initializer) ? "function-like" : K(unwrap(d.initializer).kind)) : "none"}`;
  } else if (ts.isBindingElement(d)) group = "BindingElement";
  else if (ts.isPropertyDeclaration(d)) group = `PropertyDeclaration / ${d.initializer ? (isFnLike(d.initializer) ? "function-initializer" : "other-initializer") : "no-initializer"}`;
  else group = K(d.kind);
  const key = `${shape} :: ${group}`;
  groups.set(key, (groups.get(key) ?? 0) + 1);
  const ex = examples.get(key) ?? [];
  if (ex.length < 3) { ex.push(`${s.file}:${s.line}  ${byFile.get(s.file).text.split("\n")[s.line - 1].trim().slice(0, 120)}`); examples.set(key, ex); }
}
const rows = [...groups.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ group: k, count: n, examples: examples.get(k) }));
const result = { target: name, baselineCallsitesSha256: "see SHA256SUMS", dynamicCalleeSites: sites.length, unmatchedPositions: unmatched, groups: rows };
writeFileSync(join(outDir, "diagnosis-dynamic-callee.json"), JSON.stringify(result, null, 2) + "\n");
console.log(`${sites.length} dynamic-callee sites, ${unmatched} unmatched`);
for (const r of rows) console.log(String(r.count).padStart(5), r.group);
