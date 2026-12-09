// Baseline B (scope lock 10.3), computed with the TypeScript compiler API only; no ImpactGraph. NOT RUN.
// B reports pair (change c, step S) iff the file declaring S's entrypoint is the changed file, or transitively imports it, through static
// `import` and `export ... from` declarations resolved by the compiler (type-only imports included). Dynamic import() and require are not followed.
// Usage: node baseline-b.mjs --tsconfig T --scope-root R --entrypoints entry.json --changes changes.json --out baseline-b.json
// changes.json: [{ "change_id": "C01", "file": "service/services/x.ts" }, ...]  (paths relative to the scope root, as in the draw outputs)
// Output: { reported: [{change_id, journey, step}], universe: n } for evaluate-g1b.mjs.
import { resolve } from "node:path";
import ts from "typescript";
import { args, readJson, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["tsconfig", "scope-root", "entrypoints", "changes", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const scopeRoot = resolve(a["scope-root"]);
const key = (p) => resolve(p).split("\\").join("/").toLowerCase();
const cfg = ts.getParsedCommandLineOfConfigFile(resolve(a.tsconfig), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
const program = ts.createProgram(cfg.fileNames, cfg.options);
const files = program.getSourceFiles().filter((f) => !f.isDeclarationFile);
const byKey = new Map(files.map((f) => [key(f.fileName), f]));

// static import graph
const imports = new Map();
for (const sf of files) {
  const out = new Set();
  for (const st of sf.statements) {
    if ((ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
      const r = ts.resolveModuleName(st.moduleSpecifier.text, sf.fileName, cfg.options, ts.sys).resolvedModule;
      if (r && byKey.has(key(r.resolvedFileName))) out.add(key(r.resolvedFileName));
    }
  }
  imports.set(key(sf.fileName), out);
}
const closureOf = (start) => { const seen = new Set([start]); const st = [start]; while (st.length) for (const n of imports.get(st.pop()) ?? []) if (!seen.has(n)) { seen.add(n); st.push(n); } return seen; };

// the file declaring each entrypoint (Class.method)
const entry = readJson(a.entrypoints);
const entryFile = {};
for (const [step, q] of Object.entries(entry)) {
  const [cls] = q.split(".");
  for (const sf of files) {
    if (!key(sf.fileName).startsWith(key(scopeRoot) + "/")) continue;
    let hit = false;
    ts.forEachChild(sf, (n) => { if (ts.isClassDeclaration(n) && n.name?.getText(sf) === cls) hit = true; });
    if (hit) { entryFile[step] = key(sf.fileName); break; }
  }
  if (!entryFile[step]) throw new Error(`entrypoint ${q} (${step}) not found in the Program`);
}
const changes = readJson(a.changes);
const reported = [];
for (const [step, ef] of Object.entries(entryFile)) {
  const closure = closureOf(ef);
  for (const c of changes) if (closure.has(key(resolve(scopeRoot, c.file)))) reported.push({ change_id: c.change_id, journey: step.split("-")[0], step });
}
writeNew(a.out, JSON.stringify({ note: "Baseline B reports; levels do not exist for B.", universe: changes.length * Object.keys(entry).length, reported }, null, 2));
console.log(JSON.stringify({ universe: changes.length * Object.keys(entry).length, reported: reported.length }));
