// C1, S4 and S5 checks of the scope lock, with the TypeScript compiler API only (no ImpactGraph). NOT RUN.
//   C1: every journey entrypoint (Class.method) exists in the Program built from the one tsconfig;
//   S5: the Program contains no e2e, spec or dist file of packages/core, and packages/core/dist does not exist;
//   S4: imports of the scope files that do not resolve to a symbol (they would become `any`), with a separate count for @vendure/common.
// Usage: node check-c1.mjs --tsconfig <abs>/packages/core/build/tsconfig.build.json --scope-root <abs>/packages/core/src
//        --entrypoints entry.json --out check-c1.json
// Output is a record, not a pass/fail verdict; the owner reads it against S4, S5 and C1.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";
import { args, readJson, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["tsconfig", "scope-root", "entrypoints", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const scopeRoot = resolve(a["scope-root"]);
const coreRoot = dirname(scopeRoot);
const norm = (p) => resolve(p).split("\\").join("/").toLowerCase();
const inScope = (p) => norm(p).startsWith(norm(scopeRoot) + "/");
const cfg = ts.getParsedCommandLineOfConfigFile(resolve(a.tsconfig), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
const program = ts.createProgram(cfg.fileNames, cfg.options);
const checker = program.getTypeChecker();
const files = program.getSourceFiles().filter((f) => !f.isDeclarationFile);

// C1
const entry = readJson(a.entrypoints);
const c1 = {};
for (const [step, q] of Object.entries(entry)) {
  const [cls, member] = q.split(".");
  const hits = [];
  for (const sf of files) {
    if (!inScope(sf.fileName)) continue;
    ts.forEachChild(sf, (n) => {
      if (ts.isClassDeclaration(n) && n.name?.getText(sf) === cls) {
        for (const m of n.members) if ((ts.isMethodDeclaration(m) || ts.isGetAccessorDeclaration(m)) && m.name.getText(sf) === member) hits.push(`${sf.fileName.split("\\").join("/")}:${sf.getLineAndCharacterOfPosition(m.getStart(sf)).line + 1}`);
      }
    });
  }
  c1[step] = { symbol: q, status: hits.length === 1 ? "found" : hits.length === 0 ? "MISSING" : "AMBIGUOUS", locations: hits };
}

// S5
const polluted = program.getSourceFiles().map((f) => f.fileName.split("\\").join("/")).filter((p) => norm(p).startsWith(norm(coreRoot) + "/") && (/\/e2e\//.test(p) || /\.(e2e-)?spec\.ts$/.test(p) || /\/dist\//.test(p)));
const s5 = { distDirectoryExists: existsSync(join(coreRoot, "dist")), e2eSpecOrDistFilesInProgram: polluted.slice(0, 50), count: polluted.length };

// S4
let unresolved = 0, unresolvedCommon = 0, importsSeen = 0; const sample = [];
for (const sf of files) {
  if (!inScope(sf.fileName)) continue;
  for (const st of sf.statements) {
    if ((ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) {
      importsSeen++;
      const sym = checker.getSymbolAtLocation(st.moduleSpecifier);
      if (!sym) {
        unresolved++;
        const spec = st.moduleSpecifier.text;
        if (spec.startsWith("@vendure/common")) unresolvedCommon++;
        if (sample.length < 50) sample.push({ file: sf.fileName.split("\\").join("/"), specifier: spec });
      }
    }
  }
}
const record = { note: "Environment-state record for C1, S4, S5; not a verdict.", tsconfig: a.tsconfig.split("\\").join("/"), programFiles: files.length, c1, s5, s4: { importsSeen, unresolved, unresolvedVendureCommon: unresolvedCommon, sample } };
writeNew(a.out, JSON.stringify(record, null, 2));
console.log(JSON.stringify({ c1: Object.fromEntries(Object.entries(c1).map(([k, v]) => [k, v.status])), s5: { dist: s5.distDirectoryExists, polluted: s5.count }, s4: { importsSeen, unresolved, unresolvedCommon } }));
