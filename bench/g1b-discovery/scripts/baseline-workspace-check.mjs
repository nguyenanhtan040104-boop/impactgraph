// Checks C1 to C6 of lock 6.4d on the workspace built by baseline-workspace-build.mjs, and writes a diff against the pinned specs. Read-only on the clone and the workspace.
// Not gate evidence. No test is run, no package is resolved (that is C7, the preflight, which needs a separate decision). No ImpactGraph import.
// Usage: node baseline-workspace-check.mjs --clone <pinned clone> --workspace <workspace> --proposal <test-proposal.json> --commit <pinned commit> --out <new report file> --diff-dir <new folder>
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import ts from "typescript";
import { args, sha256 } from "./lib.mjs";

const a = args();
for (const need of ["clone", "workspace", "proposal", "commit", "out", "diff-dir"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const clone = resolve(a.clone), ws = resolve(a.workspace);
if (existsSync(a.out) || existsSync(a["diff-dir"])) throw new Error("output exists, refusing to overwrite");
const fileSha = (p) => sha256(readFileSync(p));
const SPECS = ["packages/core/e2e/order-promotion.e2e-spec.ts", "packages/core/e2e/shop-auth.e2e-spec.ts"];
const expectedCount = { "order-promotion.e2e-spec.ts": 2, "shop-auth.e2e-spec.ts": 3 };
const res = { C1: {}, C2: {}, C3: {}, C4: {}, C5: {}, C6: {} };
const prop = JSON.parse(readFileSync(a.proposal, "utf8"));
const rec = JSON.parse(readFileSync(join(ws, "INSERT_RECORD.json"), "utf8"));

// C1
{
  const head = execFileSync("git", ["-C", clone, "rev-parse", "HEAD"]).toString().trim();
  const dirty = execFileSync("git", ["-C", clone, "status", "--porcelain", "--untracked-files=no"]).toString().trim();
  const untracked = execFileSync("git", ["-C", clone, "status", "--porcelain"]).toString().split("\n").filter((l) => l.startsWith("??"));
  res.C1 = { headEqualsPinned: head === a.commit, trackedFilesModified: dirty === "" ? 0 : dirty.split("\n").length, untrackedEntriesInClone: untracked.length, workspaceOutsideClone: !ws.startsWith(clone) };
  res.C1.pass = res.C1.headEqualsPinned && res.C1.trackedFilesModified === 0 && res.C1.workspaceOutsideClone;
}
// C2
{
  const mpath = join(ws, "MANIFEST.json");
  const m = JSON.parse(readFileSync(mpath, "utf8"));
  const bad = [];
  let nonSpecIdentical = 0;
  for (const f of m.files) {
    const isSpec = SPECS.includes(f.path);
    const pinnedNow = fileSha(join(clone, f.path)), copyNow = fileSha(join(ws, f.path));
    if (pinnedNow !== f.pinnedSha256) bad.push({ path: f.path, why: "pinned file changed since the manifest" });
    if (f.copySha256 !== f.pinnedSha256) bad.push({ path: f.path, why: "manifest copy hash differs from pinned hash" });
    if (!isSpec) { if (copyNow === pinnedNow) nonSpecIdentical++; else bad.push({ path: f.path, why: "copy differs from pinned" }); }
  }
  const specFilesChangedAsRecorded = SPECS.every((s) => fileSha(join(ws, s)) === rec.specs[s.split("/").pop()].copyAfterInsertSha256);
  res.C2 = { manifestFileCount: m.fileCount, manifestSha256MatchesRecordedFile: fileSha(mpath) === readFileSync(join(ws, "MANIFEST.sha256"), "utf8").trim(), manifestShaEqualsInsertRecord: fileSha(mpath) === rec.manifestSha256, nonSpecFilesIdenticalToPinned: nonSpecIdentical, nonSpecFilesTotal: m.fileCount - SPECS.length, specCopiesMatchInsertRecord: specFilesChangedAsRecorded, unresolvedRelativeImports: m.unresolvedRelativeImports.length, runtimePathsNotFiles: m.runtimePathsNotFiles.length, problems: bad };
  res.C2.pass = res.C2.manifestSha256MatchesRecordedFile && res.C2.manifestShaEqualsInsertRecord && nonSpecIdentical === m.fileCount - SPECS.length && bad.length === 0 && specFilesChangedAsRecorded;
}
// helpers for C3 to C6
function tests(sf) {
  const out = [];
  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n, path) => {
    if (ts.isCallExpression(n)) {
      const callee = n.expression.getText(sf).replace(/\.(only|skip|todo)$/, "");
      const t = n.arguments[0] && (ts.isStringLiteral(n.arguments[0]) || ts.isNoSubstitutionTemplateLiteral(n.arguments[0]) || ts.isTemplateExpression(n.arguments[0])) ? n.arguments[0].getText(sf) : null;
      if (callee === "describe") { ts.forEachChild(n, (c) => visit(c, [...path, t])); return; }
      if ((callee === "it" || callee === "test") && t !== null) out.push({ path: path.join(" > "), title: t, line: lineOf(n) });
    }
    ts.forEachChild(n, (c) => visit(c, path));
  };
  visit(sf, []);
  return out;
}
const parse = (p, text) => ts.createSourceFile(p, text, ts.ScriptTarget.Latest, true);
const lineCol = (sf, n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
mkdirSync(a["diff-dir"], { recursive: true });
res.C3.perSpec = {}; res.C4.perSpec = {}; res.C5.perSpec = {}; res.C6.perSpec = {};
for (const spec of SPECS) {
  const name = spec.split("/").pop();
  const pinnedBuf = readFileSync(join(clone, spec), "utf8"), copyBuf = readFileSync(join(ws, spec), "utf8");
  const R = rec.specs[name];
  // C3: remove the recorded ranges, expect the pinned bytes
  const ins = [...R.inserted].sort((x, y) => x.afterOriginalLine - y.afterOriginalLine);
  const copyLines = copyBuf.split("\n"); let off = 0; const ranges = [];
  for (const i of ins) { ranges.push({ block: i.block, start: i.afterOriginalLine + off, len: i.addedLineCount, text: i.addedText }); off += i.addedLineCount; }
  const textMatches = ranges.every((r) => copyLines.slice(r.start, r.start + r.len).join("\n") === r.text);
  const kept = copyLines.filter((_, idx) => !ranges.some((r) => idx >= r.start && idx < r.start + r.len));
  const restoredEqualsPinned = kept.join("\n") === pinnedBuf;
  const addedLines = ranges.reduce((s, r) => s + r.len, 0);
  const gd = spawnSync("git", ["diff", "--no-index", "--numstat", join(clone, spec), join(ws, spec)], { encoding: "utf8" });
  const numstat = (gd.stdout || "").trim().split("\t");
  const pinnedTests = tests(parse(spec, pinnedBuf)), copyTests = tests(parse(spec, copyBuf));
  const addedTestCount = copyTests.length - pinnedTests.length;
  const addedLinesHash = sha256(ranges.map((r) => r.text).join("\n"));
  res.C3.perSpec[name] = { addedRangesMatchRecord: textMatches, copyMinusAddedEqualsPinnedBytes: restoredEqualsPinned, gitNumstatAdded: Number(numstat[0]), gitNumstatDeleted: Number(numstat[1]), addedLineTotal: addedLines, addedTests: addedTestCount, expectedAddedTests: expectedCount[name], addedLinesSha256: addedLinesHash, pinnedHasCRLF: pinnedBuf.includes("\r"), pass: textMatches && restoredEqualsPinned && Number(numstat[1]) === 0 && Number(numstat[0]) === addedLines && addedTestCount === expectedCount[name] };
  // diffs for the owner (no context: only the added lines)
  const d0 = spawnSync("git", ["diff", "--no-index", "-U0", join(clone, spec), join(ws, spec)], { encoding: "utf8" });
  writeFileSync(join(a["diff-dir"], name + ".U0.diff"), d0.stdout);
  const d3 = spawnSync("git", ["diff", "--no-index", join(clone, spec), join(ws, spec)], { encoding: "utf8" });
  writeFileSync(join(a["diff-dir"], name + ".U3.diff"), d3.stdout);
  // C4: the added test is the last statement of its block's callback
  const sfc = parse(spec, copyBuf);
  const c4 = [];
  for (const b of prop.blocks.filter((x) => x.spec === name)) {
    const shift = ins.filter((i) => i.afterOriginalLine < b.blockStartLine).reduce((s, i) => s + i.addedLineCount, 0);
    const startInCopy = b.blockStartLine + shift;
    let found = null;
    const visit = (n) => { if (ts.isCallExpression(n) && n.expression.getText(sfc) === "describe" && lineCol(sfc, n) === startInCopy) found = n; ts.forEachChild(n, visit); };
    visit(sfc);
    let ok = false, why = "no describe at the mapped line";
    if (found) {
      const body = found.arguments[1].body; const last = body.statements[body.statements.length - 1];
      ok = !!last && ts.isExpressionStatement(last) && last.getText(sfc).replace(/\s+/g, " ") === b.code.trim().replace(/\s+/g, " ");
      why = ok ? "" : "last statement of the block is not the added test text";
    }
    c4.push({ block: b.number, describeStartInCopy: startInCopy, lastStatementIsTheAddedTest: ok, why });
  }
  res.C4.perSpec[name] = { blocks: c4, pass: c4.length === expectedCount[name] && c4.every((x) => x.lastStatementIsTheAddedTest) };
  // C5: test list equals pinned list plus added; uniqueness of added titles
  const key = (t) => t.path + " | " + t.title;
  const pinnedKeys = pinnedTests.map(key), copyKeys = copyTests.map(key);
  const copyMinusPinned = copyKeys.filter((k) => { const i = pinnedKeys.indexOf(k); if (i >= 0) { pinnedKeys[i] = null; return false; } return true; });
  const pinnedRemaining = pinnedKeys.filter((k) => k !== null);
  const addedTitles = copyMinusPinned.map((k) => k.split(" | ").pop());
  const titlesUniqueInFile = addedTitles.every((t) => copyTests.filter((x) => x.title === t).length === 1);
  res.C5.perSpec[name] = { pinnedTestCount: pinnedTests.length, copyTestCount: copyTests.length, addedByListComparison: copyMinusPinned.length, pinnedTestsMissingInCopy: pinnedRemaining.length, addedTitlesUniqueInFile: titlesUniqueInFile, pass: pinnedRemaining.length === 0 && copyMinusPinned.length === expectedCount[name] && titlesUniqueInFile };
  // C6: scan of the added text
  const FORBID = { mutation: /\bmutation\b/i, mutateCall: /\.mutate\s*\(/, anonymousUser: /asAnonymousUser/, loginHelper: /asUserWithCredentials|asSuperAdmin|\blogin\b|\blogout\b/i, importStatement: /^\s*import\b/m, graphqlDefinition: /\bgraphql\s*\(|\bgql\s*`/ };
  const c6 = [];
  const importedNames = new Set(); { const v = (n) => { if (ts.isImportSpecifier(n)) importedNames.add(n.name.getText(sfc)); ts.forEachChild(n, v); }; v(sfc); }
  for (const r of ranges) {
    const calls = []; const sfa = parse("added.ts", r.text);
    const v = (n) => { if (ts.isCallExpression(n)) calls.push(n.expression.getText(sfa)); ts.forEachChild(n, v); }; v(sfa);
    const docs = [...r.text.matchAll(/\.query\(\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
    const forbidden = Object.entries(FORBID).filter(([, rx]) => rx.test(r.text)).map(([k]) => k);
    const hasExpect = calls.some((c) => c.startsWith("expect"));
    const docInfo = docs.map((d) => {
      let def = null;
      for (const f of ["packages/core/e2e/graphql/shared-definitions.ts", "packages/core/e2e/graphql/shop-definitions.ts", "packages/core/e2e/graphql/fragments-admin.ts"]) {
        const t = readFileSync(join(ws, f), "utf8"); const m = t.match(new RegExp(`export const ${d} = graphql\\(\\s*\`?\\s*([A-Za-z]+)`));
        if (m) { def = { file: f, firstKeyword: m[1] }; break; }
      }
      return { document: d, importedInSpec: importedNames.has(d), definition: def, isQuery: def ? def.firstKeyword === "query" : false };
    });
    c6.push({ block: r.block, calls: [...new Set(calls)], forbiddenFound: forbidden, hasExpect, queryCallCount: docs.length, documents: docInfo, pass: forbidden.length === 0 && hasExpect && docs.length >= 1 && docInfo.every((d) => d.importedInSpec && d.isQuery) });
  }
  res.C6.perSpec[name] = { blocks: c6, pass: c6.every((x) => x.pass) };
}
for (const k of ["C3", "C4", "C5", "C6"]) res[k].pass = Object.values(res[k].perSpec).every((x) => x.pass);
res.allPass = ["C1", "C2", "C3", "C4", "C5", "C6"].every((k) => res[k].pass);
res.note = "C7 (preflight), C8 (hooks and side effects seen in a run) and C9 (three runs) are not done. The assertions and background sessions have not been tried.";
writeFileSync(a.out, JSON.stringify(res, null, 2) + "\n");
console.log(JSON.stringify({ C1: res.C1.pass, C2: res.C2.pass, C3: res.C3.pass, C4: res.C4.pass, C5: res.C5.pass, C6: res.C6.pass, allPass: res.allPass }));
