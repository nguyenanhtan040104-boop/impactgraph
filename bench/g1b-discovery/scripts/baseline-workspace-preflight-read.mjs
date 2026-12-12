// Reads the output of the C7 collection run and compares package resolution between the workspace copy and the pinned clone. Read-only. Not gate evidence.
// Usage: node baseline-workspace-preflight-read.mjs --clone <clone> --workspace <ws> --proposal <test-proposal.json> --run <run folder> --out <new file>
import { readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { createRequire, isBuiltin } from "node:module";
import { join, resolve } from "node:path";
import ts from "typescript";
import { args } from "./lib.mjs";
const a = args();
for (const need of ["clone", "workspace", "proposal", "run", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
if (existsSync(a.out)) throw new Error("out exists, refusing to overwrite");
const clone = resolve(a.clone), ws = resolve(a.workspace), run = resolve(a.run);
const rep = {};
// 1. collection result
const exit = existsSync(join(run, "exit-code.txt")) ? readFileSync(join(run, "exit-code.txt"), "utf8").trim() : null;
const stderr = existsSync(join(run, "stderr.txt")) ? readFileSync(join(run, "stderr.txt"), "utf8") : "";
const stdout = existsSync(join(run, "stdout.txt")) ? readFileSync(join(run, "stdout.txt"), "utf8") : "";
let list = null; try { list = JSON.parse(readFileSync(join(run, "list.json"), "utf8")); } catch { list = null; }
const prop = JSON.parse(readFileSync(a.proposal, "utf8"));
const addedTitles = prop.blocks.map((b) => ({ spec: b.spec, title: (b.code.match(/it\('([^']*)'/) || [])[1] }));
rep.collection = { exitCode: exit, stderrBytes: stderr.length, stdoutBytes: stdout.length, listJsonParsed: list !== null, errorWordsInStderr: /error|cannot find|failed to resolve|ERR_/i.test(stderr), errorWordsInStdout: /error|cannot find|failed to resolve|ERR_/i.test(stdout) };
if (list) {
  const byFile = {};
  for (const t of list) { const f = String(t.file).split("\\").join("/").split("/").pop(); byFile[f] = (byFile[f] ?? 0) + 1; }
  rep.collection.testsPerFile = byFile;
  rep.collection.expectedPerFile = { "order-promotion.e2e-spec.ts": 75, "shop-auth.e2e-spec.ts": 53 };
  rep.collection.addedTitlesFound = addedTitles.map((x) => ({ spec: x.spec, found: list.some((t) => String(t.file).endsWith(x.spec) && String(t.name).endsWith(x.title)) }));
  rep.collection.countsAsExpected = Object.entries(rep.collection.expectedPerFile).every(([k, v]) => byFile[k] === v);
}
rep.collection.pass = exit === "0" && list !== null && rep.collection.countsAsExpected === true && rep.collection.addedTitlesFound.every((x) => x.found) && !rep.collection.errorWordsInStderr;
// 2. package resolution: every bare specifier of every copied file, from the workspace path and from the pinned path
const manifest = JSON.parse(readFileSync(join(ws, "MANIFEST.json"), "utf8"));
const pairs = [];
for (const f of manifest.files) {
  if (!/\.(ts|tsx|js|cjs|mjs)$/.test(f.path)) continue;
  const text = readFileSync(join(clone, f.path), "utf8").split("\r\n").join("\n");
  const sf = ts.createSourceFile(f.path, text, ts.ScriptTarget.Latest, true);
  const specs = new Set();
  const v = (n) => { if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) specs.add(n.moduleSpecifier.text); ts.forEachChild(n, v); };
  v(sf);
  for (const m of text.matchAll(/require\(\s*['"]([^'".][^'"]*)['"]\s*\)/g)) specs.add(m[1]);
  for (const s of specs) if (!s.startsWith(".") && !s.startsWith("/") && !isBuiltin(s)) pairs.push([f.path, s]);
}
const tryResolve = (base, spec) => { try { return realpathSync(createRequire(base).resolve(spec)).split("\\").join("/"); } catch (e) { return "UNRESOLVED:" + (e.code ?? "error"); } };
const rows = pairs.map(([p, s]) => ({ file: p, spec: s, workspace: tryResolve(join(ws, p), s), pinned: tryResolve(join(clone, p), s) }));
const same = rows.filter((r) => r.workspace === r.pinned && !r.workspace.startsWith("UNRESOLVED"));
const bothUnres = rows.filter((r) => r.workspace.startsWith("UNRESOLVED") && r.pinned.startsWith("UNRESOLVED"));
const differ = rows.filter((r) => r.workspace !== r.pinned);
const uniq = (arr) => [...new Set(arr)];
rep.resolution = { pairsChecked: rows.length, distinctSpecifiers: uniq(rows.map((r) => r.spec)).length, sameRealFile: same.length, unresolvedInBothByNodeCjsResolution: bothUnres.length, unresolvedSpecifiersInBoth: uniq(bothUnres.map((r) => r.spec)).sort(), differ: differ.length, differDetails: differ.slice(0, 40), note: "Node's CommonJS resolution; packages that only expose an import condition can be unresolved here on both sides, and the collection run above is what shows whether the test runner resolves them." };
rep.resolution.pass = differ.length === 0;
rep.pass = rep.collection.pass && rep.resolution.pass;
rep.note = "C7 only. No test body, hook or coverage ran. Assertions and background sessions remain untried.";
writeFileSync(a.out, JSON.stringify(rep, null, 2) + "\n");
console.log(JSON.stringify({ collectionPass: rep.collection.pass, resolutionPass: rep.resolution.pass, pass: rep.pass, exit, testsPerFile: rep.collection.testsPerFile, pairs: rows.length, differ: differ.length, unresolvedInBoth: bothUnres.length }));
