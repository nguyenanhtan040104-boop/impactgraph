// Builds the workspace copy of rule P2b (lock 6.4d) and inserts the five approved tests of rule P1b (6.4e). Writes only into a NEW folder outside the pinned clone.
// Steps, in this order: (1) copy the files the two specs reach by static relative imports and by literal path joins on __dirname, keeping their paths relative to the clone root;
// (2) write MANIFEST.json (pinned hash and copy hash of every file) and MANIFEST.sha256 BEFORE any test is added (C2); (3) insert the tests of the proposal at the locked
// positions of the copied specs (each after the given original line, with one blank line before it), bottom-up so that the given line numbers stay valid; write INSERT_RECORD.json.
// It does not run tests, resolve packages, or touch the clone. Not gate evidence. No ImpactGraph import.
// Usage: node baseline-workspace-build.mjs --clone <pinned clone> --proposal <test-proposal.json> --out <new workspace folder>
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, copyFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { args, sha256 } from "./lib.mjs";

const a = args();
for (const need of ["clone", "proposal", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const clone = resolve(a.clone), out = resolve(a.out);
if (existsSync(out)) throw new Error(`out exists, refusing to overwrite: ${out}`);
if (out.startsWith(clone)) throw new Error("workspace must be outside the clone");
const SPECS = ["packages/core/e2e/order-promotion.e2e-spec.ts", "packages/core/e2e/shop-auth.e2e-spec.ts"];
const fileSha = (p) => sha256(readFileSync(p));
const isFile = (p) => existsSync(p) && statSync(p).isFile();
const EXT = ["", ".ts", ".tsx", ".d.ts", ".js", ".cjs", ".mjs", ".json", "/index.ts", "/index.tsx", "/index.js"];
function resolveRel(from, spec) {
  const base = resolve(dirname(from), spec);
  const bases = [base]; if (base.endsWith(".js")) bases.push(base.slice(0, -3));
  for (const b of bases) for (const e of EXT) if (isFile(b + e)) return b + e;
  return null;
}
const closure = new Set(), unresolved = [], runtimeRefs = [], notFiles = [];
const queue = SPECS.map((s) => join(clone, s));
while (queue.length) {
  const f = queue.pop();
  if (closure.has(f)) continue;
  closure.add(f);
  if (!/\.(ts|tsx|js|cjs|mjs)$/.test(f)) continue;
  const text = readFileSync(f, "utf8").split("\r\n").join("\n");
  const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
  const specs = [];
  const visit = (n) => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) specs.push(n.moduleSpecifier.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  for (const m of text.matchAll(/require\(\s*['"](\.[^'"]*)['"]\s*\)/g)) specs.push(m[1]);
  for (const s of specs) if (s.startsWith(".")) { const r = resolveRel(f, s); if (r) queue.push(r); else unresolved.push({ from: relative(clone, f).split("\\").join("/"), spec: s }); }
  for (const m of text.matchAll(/path\.(?:join|resolve)\(\s*__dirname\s*,\s*['"]([^'"]+)['"]\s*\)/g)) {
    const t = resolve(dirname(f), m[1]);
    const rel = relative(clone, t).split("\\").join("/");
    if (isFile(t)) { runtimeRefs.push({ from: relative(clone, f).split("\\").join("/"), path: rel }); queue.push(t); } else notFiles.push({ from: relative(clone, f).split("\\").join("/"), path: rel });
  }
}
// tsconfig files (owner decision after the failed C7 attempt 1, DECISIONS rows dg and dh): the compile plugin looks for tsconfig.json from the folder of each file upwards.
// Added: every tsconfig.json in the folders on the path from the two specs up to the clone root, and the files they extend (relative paths only; a bare package in extends is reported, not followed).
const tsconfigFiles = [], extendsUnresolved = [];
const addTs = (p, why) => { if (!closure.has(p)) { closure.add(p); tsconfigFiles.push({ path: relative(clone, p).split("\\").join("/"), why }); } };
const followExtends = (p) => {
  const cfg = ts.readConfigFile(p, ts.sys.readFile);
  if (cfg.error) { extendsUnresolved.push({ from: relative(clone, p).split("\\").join("/"), problem: "unreadable" }); return; }
  const ex = cfg.config?.extends; const list = ex === undefined ? [] : Array.isArray(ex) ? ex : [ex];
  for (const e of list) {
    if (!e.startsWith(".")) { extendsUnresolved.push({ from: relative(clone, p).split("\\").join("/"), extends: e, problem: "bare package, not followed" }); continue; }
    let q = resolve(dirname(p), e); if (!q.endsWith(".json")) q += ".json";
    if (isFile(q)) { const had = closure.has(q); addTs(q, "extended by " + relative(clone, p).split("\\").join("/")); if (!had) followExtends(q); } else extendsUnresolved.push({ from: relative(clone, p).split("\\").join("/"), extends: e, problem: "file not found" });
  }
};
const walkUp = (dir) => { const out = []; let d = dir; for (;;) { const c = join(d, "tsconfig.json"); if (isFile(c)) out.push(c); if (d === clone) break; const up = dirname(d); if (up === d || !up.startsWith(clone)) break; d = up; } return out; };
for (const s of SPECS) for (const c of walkUp(dirname(join(clone, s)))) { const had = closure.has(c); addTs(c, "on the path from a spec to the clone root"); if (!had) followExtends(c); }
const otherDirs = new Set([...closure].filter((p) => !p.endsWith("tsconfig.json")).map((p) => dirname(p)));
const tsconfigOnOtherFolders = []; for (const dd of otherDirs) for (const c of walkUp(dd)) if (!closure.has(c)) tsconfigOnOtherFolders.push(relative(clone, c).split("\\").join("/"));
const rels = [...closure].map((f) => relative(clone, f).split("\\").join("/")).sort();
for (const r of rels) { const dst = join(out, r); mkdirSync(dirname(dst), { recursive: true }); copyFileSync(join(clone, r), dst); }
const manifest = rels.map((r) => ({ path: r, pinnedSha256: fileSha(join(clone, r)), copySha256: fileSha(join(out, r)) }));
writeFileSync(join(out, "MANIFEST.json"), JSON.stringify({ note: "Written BEFORE any test was added. Every file is a byte copy of the pinned file.", fileCount: manifest.length, tsconfigFilesAdded: tsconfigFiles, tsconfigExtendsNotFollowed: extendsUnresolved, tsconfigOnOtherClosureFoldersNotCopied: [...new Set(tsconfigOnOtherFolders)].sort(), unresolvedRelativeImports: unresolved, runtimeReferencedFiles: runtimeRefs, runtimePathsNotFiles: notFiles, files: manifest }, null, 2) + "\n");
const manifestSha = fileSha(join(out, "MANIFEST.json"));
writeFileSync(join(out, "MANIFEST.sha256"), manifestSha + "\n");

// ---- insertion ----
const prop = JSON.parse(readFileSync(a.proposal, "utf8"));
const record = { manifestSha256: manifestSha, proposalSha256: fileSha(a.proposal), specs: {} };
for (const spec of SPECS) {
  const name = spec.split("/").pop();
  const blocks = prop.blocks.filter((b) => b.spec === name && b.possible === true).sort((x, y) => y.insertAfterLine - x.insertAfterLine);
  const p = join(out, spec);
  const lines = readFileSync(p, "utf8").split("\n"); // files are LF (checked by the check script)
  const pinnedLineCount = lines.length;
  const inserted = [];
  for (const b of blocks) {
    const add = ["", ...b.code.replace(/\s+$/, "").split("\n")];
    lines.splice(b.insertAfterLine, 0, ...add); // after original line number insertAfterLine
    inserted.push({ block: b.number, afterOriginalLine: b.insertAfterLine, addedLineCount: add.length, addedText: add.join("\n") });
  }
  writeFileSync(p, lines.join("\n"));
  record.specs[name] = { pinnedSha256: fileSha(join(clone, spec)), copyAfterInsertSha256: fileSha(p), pinnedLineCount, copyLineCount: lines.length, inserted: inserted.sort((x, y) => x.block - y.block) };
}
writeFileSync(join(out, "INSERT_RECORD.json"), JSON.stringify(record, null, 2) + "\n");
console.log(JSON.stringify({ out, files: rels.length, unresolvedRelativeImports: unresolved.length, runtimeReferencedFiles: runtimeRefs.length, runtimePathsNotFiles: notFiles.length, manifestSha256: manifestSha, inserted: Object.fromEntries(Object.entries(record.specs).map(([k, v]) => [k, v.inserted.length])) }));
