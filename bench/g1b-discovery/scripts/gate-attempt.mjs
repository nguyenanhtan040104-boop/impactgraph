// Attempts of a gate run (lock 3.3b, owner choice R1, 2026-12-13; DECISIONS row ea). Usage:
//   node gate-attempt.mjs open   --runs-dir DIR --attempt N
//   node gate-attempt.mjs close  --attempt-dir DIR --status completed|stopped --reason-code CODE [--note TEXT]
//   node gate-attempt.mjs verify --attempt-dir DIR
// Rule R1: if coverage has to be collected again after packages/core/dist was deleted, the attempt in progress STOPS. A new attempt is opened in a new folder
// attempt-<N+1>, and ALL of its build, coverage and checks are made again; the stopped attempt stays as it is, with the hash of every file. Nothing is read from
// another attempt and nothing is mixed. The script never overwrites (writeNew) and never edits a file of an attempt. It runs no build, no test, no coverage.
//   open:   writes attempt-open.json first. For N above 1 the previous attempt must have attempt-closed.json with status stopped and reason code
//           r1-recollect-after-dist-deleted; any other reason does not allow a new attempt here (the owner decides that separately).
//   close:  writes attempt-closed.json once: status, reason code, note, and the sha256 and size of every other file in the folder (manifest) with manifestSha256.
//           completed needs environment-record.json in the folder, with every field of TEMPLATE_gate_environment_record.json filled (no "<fill" left),
//           inputsFromOtherAttempts equal to [], the registered seeds, the attempt number of the folder and, for N above 1, the lineage of attempt-open.json.
//   verify: recomputes the manifest of a closed attempt; exit 0 if equal, 2 if a file changed, is missing or was added after the close.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RESERVED_GATE_SEEDS, args, ordinalCompare, sha256, writeNew } from "./lib.mjs";
import { compareRecords, treeSha256 as treeHashOf } from "./src-tree-hash.mjs";

export const R1_REASON = "r1-recollect-after-dist-deleted";
// Fixed names of the records of an attempt that the reuse check reads (row ec). The runner that writes the install, build and coverage records is not written yet.
export const FILES = { srcBefore: "src-tree-before-coverage.json", cloneCheck: "clone-check.json", install: "install-record.json", build: "build-record.json", coverage: "coverage-record.json" };
export const PINNED_COMMIT = "13b5a596ca20c251c4e0005a091cc2d7354021e3"; // the pin of the lock (section 3.1)
const here = dirname(fileURLToPath(import.meta.url));
const TEMPLATE = join(here, "..", "TEMPLATE_gate_environment_record.json");

function listFiles(dir, skip) {
  const out = [];
  const walk = (d, prefix) => {
    for (const ent of readdirSync(d)) {
      const full = join(d, ent), rel = prefix === "" ? ent : `${prefix}/${ent}`, st = statSync(full);
      if (st.isDirectory()) walk(full, rel);
      else if (rel !== skip) out.push({ path: rel, sha256: sha256(readFileSync(full)), size: st.size });
    }
  };
  walk(dir, "");
  return out.sort((x, y) => ordinalCompare(x.path, y.path));
}
const manifestOf = (dir) => { const files = listFiles(dir, "attempt-closed.json"); return { files, manifestSha256: sha256(files.map((f) => `${f.path}\t${f.sha256}\t${f.size}\n`).join("")) }; };
const attemptNo = (dir) => { const m = /(?:^|[\\/])attempt-(\d+)$/.exec(resolve(dir)); if (!m) throw new Error(`the folder name must be attempt-<N>: ${dir}`); return Number(m[1]); };

function unfilled(v, path = "") {
  if (typeof v === "string") return v.startsWith("<fill") || v === "" ? [path] : [];
  if (v === null || v === undefined) return [path];
  if (Array.isArray(v) || typeof v !== "object") return [];
  return Object.entries(v).flatMap(([k, x]) => unfilled(x, path === "" ? k : `${path}.${k}`));
}
function shapeDiff(tpl, rec, path = "") {
  if (tpl && typeof tpl === "object" && !Array.isArray(tpl)) {
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) return [`${path || "(root)"} is not an object`];
    const out = [];
    for (const k of Object.keys(tpl)) out.push(...(k in rec ? shapeDiff(tpl[k], rec[k], path === "" ? k : `${path}.${k}`) : [`${path === "" ? k : `${path}.${k}`} is missing`]));
    for (const k of Object.keys(rec)) if (!(k in tpl)) out.push(`${path === "" ? k : `${path}.${k}`} is not in the template`);
    return out;
  }
  return [];
}
const readIn = (dir, name) => { const p = join(dir, name); if (!existsSync(p)) return null; const text = readFileSync(p, "utf8"); try { return { text, sha256: sha256(text), json: JSON.parse(text) }; } catch { return { text, sha256: sha256(text), json: null }; } };
const when = (s) => (typeof s === "string" && !Number.isNaN(Date.parse(s)) ? Date.parse(s) : NaN);
// Row ec: when a clone is reused (lock 3.3b point 5) the flags of the record are not taken as filled; they are compared with the records in the folders of the two attempts.
export function checkCloneReuse(dir, n, rec, open) {
  const problems = [], c = rec.cloneReuse, opened = when(open?.openedAt);
  const prevDir = join(dirname(resolve(dir)), `attempt-${n - 1}`), prevClosed = readIn(prevDir, "attempt-closed.json");
  if (!prevClosed?.json) return [`the previous attempt (attempt-${n - 1}) has no attempt-closed.json to read`];
  if (manifestOf(prevDir).manifestSha256 !== prevClosed.json.manifestSha256) problems.push(`attempt-${n - 1} no longer matches its manifest`);
  const inPrev = new Map(prevClosed.json.files.map((f) => [f.path, f]));
  const treeOf = (r, who) => { if (!r?.json || r.json.kind !== "src-tree-hash" || !Array.isArray(r.json.files)) { problems.push(`${who} ${FILES.srcBefore} is missing or is not a src-tree-hash record`); return null; } if (treeHashOf(r.json.files) !== r.json.treeSha256) { problems.push(`${who} ${FILES.srcBefore} does not match its own list of files`); return null; } return r.json; };
  // 1. the tree of src: the step 1 record of the previous attempt (in its manifest) against the step 1 record of this attempt
  const pEntry = inPrev.get(FILES.srcBefore), pRec = readIn(prevDir, FILES.srcBefore);
  if (!pEntry) problems.push(`attempt-${n - 1} has no ${FILES.srcBefore} in its manifest, so the tree cannot be compared`);
  else if (!pRec || pRec.sha256 !== pEntry.sha256) problems.push(`attempt-${n - 1}: ${FILES.srcBefore} does not have the hash of its manifest`);
  const prevTree = pEntry && pRec?.sha256 === pEntry.sha256 ? treeOf(pRec, `attempt-${n - 1}`) : null;
  const nRec = readIn(dir, FILES.srcBefore), newTree = treeOf(nRec, "this attempt");
  const sb = rec.srcTree?.beforeCoverage;
  if (nRec && (sb?.record !== FILES.srcBefore || sb?.recordSha256 !== nRec.sha256 || (newTree && sb?.treeSha256 !== newTree.treeSha256))) problems.push("srcTree.beforeCoverage does not match the file " + FILES.srcBefore);
  if (prevTree && newTree) {
    const cmp = compareRecords(prevTree, newTree);
    if (!cmp.equal) problems.push(`the tree of src differs from the previous attempt's (changed ${cmp.changed.length}, only in the previous ${cmp.onlyInA.length}, only in this one ${cmp.onlyInB.length}; first paths: ${[...cmp.changed, ...cmp.onlyInA, ...cmp.onlyInB].slice(0, 5).join(" ")})`);
    if (c.previousAttemptSrcTreeSha256 !== prevTree.treeSha256) problems.push("cloneReuse.previousAttemptSrcTreeSha256 is not the tree hash in the previous attempt's record");
    if (c.srcTreeEqualsPreviousAttempt === true && !cmp.equal) problems.push("cloneReuse.srcTreeEqualsPreviousAttempt says equal but the two records differ");
  }
  // 2. the pinned commit and the tracked files: the output of clone-check.mjs of this attempt
  const cc = readIn(dir, FILES.cloneCheck), ref = c.trackedFilesCheck;
  if (!cc?.json || cc.json.kind !== "clone-check") problems.push(`${FILES.cloneCheck} is missing or is not a clone-check record`);
  else {
    if (!ref || ref.file !== FILES.cloneCheck || ref.sha256 !== cc.sha256) problems.push(`cloneReuse.trackedFilesCheck does not name ${FILES.cloneCheck} with its sha256`);
    if (cc.json.head !== PINNED_COMMIT || rec.vendure?.commit !== cc.json.head) problems.push("the commit in clone-check.json is not the pinned one or differs from vendure.commit");
    if (!Array.isArray(cc.json.trackedStatus) || cc.json.trackedStatus.length !== 0) problems.push("clone-check.json lists changed tracked files");
    if (cc.json.trackedFilesUnchanged !== true || c.trackedFilesUnchanged !== true) problems.push("the tracked files are not unchanged in clone-check.json or in the record");
    if (!(when(cc.json.checkedAt) >= opened)) problems.push("clone-check.json was made before this attempt was opened");
  }
  // 3. install, build and coverage of this attempt: records in this attempt's folder, made after it was opened, not the bytes of the previous attempt, equal to the record's fields
  const step = (name, kind, extra) => {
    const r = readIn(dir, name);
    if (!r?.json || r.json.kind !== kind) { problems.push(`${name} is missing or is not a ${kind}`); return; }
    if (r.json.attempt !== n) problems.push(`${name} is of attempt ${JSON.stringify(r.json.attempt)}, not ${n}`);
    if (r.json.exitCode !== 0) problems.push(`${name}: exit code ${r.json.exitCode}, not 0`);
    if (!(when(r.json.startedAt) >= opened) || !(when(r.json.finishedAt) >= when(r.json.startedAt))) problems.push(`${name}: started before this attempt was opened, or finished before it started`);
    if (inPrev.get(name)?.sha256 === r.sha256) problems.push(`${name} has the same bytes as the one of attempt-${n - 1}; it is not a repeat`);
    extra(r.json);
  };
  step(FILES.install, "install-record", (j) => { if (j.command !== rec.install?.command || j.exitCode !== rec.install?.exitCode || j.packageCount !== rec.install?.packageCount) problems.push("install in the record differs from install-record.json"); });
  step(FILES.build, "build-record", (j) => { if (j.commands !== rec.build?.commands) problems.push("build.commands differs from build-record.json"); });
  step(FILES.coverage, "coverage-record", (j) => { if (!Array.isArray(j.outputs) || j.outputs.length === 0) problems.push("coverage-record.json lists no output"); else if (JSON.stringify(j.outputs) !== JSON.stringify(rec.coverageOutputHashes)) problems.push("coverageOutputHashes differs from coverage-record.json"); });
  for (const k of ["S5", "C1", "S4"]) { const o = rec.stopConditionChecks?.[k], f = o && typeof o.output === "string" ? readIn(dir, o.output) : null; if (!f || f.sha256 !== o.sha256) problems.push(`stopConditionChecks.${k}: the output file is missing from this attempt's folder or its sha256 differs`); }
  return problems;
}

export function checkEnvironmentRecord(rec, attempt, lineage) {
  const problems = [];
  const tpl = JSON.parse(readFileSync(TEMPLATE, "utf8"));
  problems.push(...shapeDiff(tpl, rec));
  problems.push(...unfilled(rec).filter((p) => !((p === "previousAttempt" || p === "cloneReuse") && attempt === 1 && rec[p] === null)).map((p) => `${p} is not filled`));
  if (rec.templateVersion !== tpl.templateVersion) problems.push("templateVersion differs");
  if (rec.attempt !== attempt) problems.push(`attempt is ${JSON.stringify(rec.attempt)}, the folder is attempt-${attempt}`);
  if (!Array.isArray(rec.inputsFromOtherAttempts) || rec.inputsFromOtherAttempts.length !== 0) problems.push("inputsFromOtherAttempts must be []");
  const seeds = { mustReach: "must-reach", changeDraw: "change-draw", reviewSample: "review-sample", i3a: "i3a", i3b: "i3b" };
  for (const [k, purpose] of Object.entries(seeds)) if (rec.seeds?.[k]?.value !== RESERVED_GATE_SEEDS[purpose]) problems.push(`seeds.${k}.value is not the registered ${RESERVED_GATE_SEEDS[purpose]}`);
  if (attempt === 1 && rec.previousAttempt !== null) problems.push("previousAttempt must be null for attempt 1");
  if (rec.vendure?.commit !== PINNED_COMMIT) problems.push(`vendure.commit is not the pinned ${PINNED_COMMIT}`);
  // Lock 3.3b point 5 (owner, 2026-12-13): the same clone may be used again for an R1 attempt only after the pinned commit, the tracked files and the tree hash of src were checked again and the whole install, build, coverage and checks were repeated; a difference or a missing check stops (the attempt is closed as stopped, nothing is mixed).
  if (attempt === 1) { if (rec.cloneReuse !== null) problems.push("cloneReuse must be null for attempt 1"); }
  else {
    const c = rec.cloneReuse;
    if (!c || typeof c !== "object" || Array.isArray(c)) problems.push("cloneReuse must be an object for attempt 2 and later");
    else {
      for (const k of ["reused", "pinnedCommitChecked", "trackedFilesUnchanged", "trackedFilesCheck", "previousAttemptSrcTreeSha256", "srcTreeEqualsPreviousAttempt", "installBuildCoverageChecksRepeated"]) if (!(k in c)) problems.push(`cloneReuse.${k} is missing`);
      if (typeof c.reused !== "boolean") problems.push("cloneReuse.reused must be true or false");
      if (c.reused === true) {
        if (c.pinnedCommitChecked !== PINNED_COMMIT) problems.push("cloneReuse.pinnedCommitChecked is not the pinned commit");
        if (!c.trackedFilesCheck || typeof c.trackedFilesCheck !== "object") problems.push("cloneReuse.trackedFilesCheck must be {file, sha256}");
        if (c.trackedFilesUnchanged !== true) problems.push("cloneReuse.trackedFilesUnchanged is not true");
        if (c.srcTreeEqualsPreviousAttempt !== true || c.previousAttemptSrcTreeSha256 !== rec.srcTree?.beforeCoverage?.treeSha256) problems.push("the tree hash of src before coverage is not the one of the previous attempt");
        if (c.installBuildCoverageChecksRepeated !== true) problems.push("cloneReuse.installBuildCoverageChecksRepeated is not true");
      }
    }
  }
  if (attempt > 1) {
    const p = rec.previousAttempt;
    if (!p || p.dir !== `attempt-${attempt - 1}` || p.closedSha256 !== lineage?.closedSha256 || p.reasonCode !== R1_REASON) problems.push("previousAttempt does not match the lineage written by open");
  }
  return problems;
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("gate-attempt.mjs")) {
  const a = args(), cmd = a._[0];
  try {
    if (cmd === "open") {
      if (typeof a["runs-dir"] !== "string" || !/^\d+$/.test(String(a.attempt)) || Number(a.attempt) < 1) throw new Error("need --runs-dir DIR and --attempt N (N is 1 or more)");
      const n = Number(a.attempt), dir = join(a["runs-dir"], `attempt-${n}`);
      if (existsSync(dir)) throw new Error(`${dir} already exists; an attempt folder is never reused`);
      let previous = null;
      if (n > 1) {
        const prev = join(a["runs-dir"], `attempt-${n - 1}`), closedPath = join(prev, "attempt-closed.json");
        if (!existsSync(closedPath)) throw new Error(`STOP: attempt-${n - 1} has no attempt-closed.json; it is not closed, so no new attempt is opened`);
        const closedText = readFileSync(closedPath, "utf8"), closed = JSON.parse(closedText);
        if (closed.status !== "stopped" || closed.reasonCode !== R1_REASON) throw new Error(`STOP: attempt-${n - 1} is ${closed.status} with reason "${closed.reasonCode}"; only "${R1_REASON}" opens a new attempt here, any other reason is for the owner to decide`);
        const v = manifestOf(prev);
        if (v.manifestSha256 !== closed.manifestSha256) throw new Error(`STOP: attempt-${n - 1} no longer matches its manifest; it was changed after it was closed`);
        previous = { dir: `attempt-${n - 1}`, closedSha256: sha256(closedText), manifestSha256: closed.manifestSha256, reasonCode: closed.reasonCode };
      }
      writeNew(join(dir, "attempt-open.json"), JSON.stringify({ kind: "gate-attempt-open", attempt: n, openedAt: new Date().toISOString(), rule: "R1: a new attempt redoes all build, coverage and checks; nothing is read from another attempt", previousAttempt: previous }, null, 2));
      console.log(JSON.stringify({ opened: dir, previous }));
    } else if (cmd === "close") {
      if (typeof a["attempt-dir"] !== "string" || !["completed", "stopped"].includes(a.status) || typeof a["reason-code"] !== "string") throw new Error("need --attempt-dir, --status completed|stopped and --reason-code");
      if (a["reason-code"].trim().length < 3) throw new Error("the reason code must say why the attempt is closed (at least 3 characters); an attempt is not closed without a clear reason");
      const dir = a["attempt-dir"], n = attemptNo(dir);
      if (!existsSync(join(dir, "attempt-open.json"))) throw new Error("the attempt was not opened with this script (no attempt-open.json)");
      if (existsSync(join(dir, "attempt-closed.json"))) throw new Error("the attempt is already closed");
      const open = JSON.parse(readFileSync(join(dir, "attempt-open.json"), "utf8"));
      if (open.attempt !== n) throw new Error("attempt-open.json names another attempt");
      if (a.status === "completed") {
        const envPath = join(dir, "environment-record.json");
        if (!existsSync(envPath)) throw new Error("STOP: a completed attempt needs environment-record.json in its folder");
        const envRec = JSON.parse(readFileSync(envPath, "utf8"));
        const problems = checkEnvironmentRecord(envRec, n, open.previousAttempt);
        if (problems.length === 0 && n > 1 && envRec.cloneReuse?.reused === true) problems.push(...checkCloneReuse(dir, n, envRec, open));
        if (problems.length) throw new Error("STOP: environment-record.json is not complete:\n  " + problems.join("\n  "));
      }
      const m = manifestOf(dir);
      writeNew(join(dir, "attempt-closed.json"), JSON.stringify({ kind: "gate-attempt-closed", attempt: n, closedAt: new Date().toISOString(), status: a.status, reasonCode: a["reason-code"], note: typeof a.note === "string" ? a.note : null, openSha256: sha256(readFileSync(join(dir, "attempt-open.json"), "utf8")), fileCount: m.files.length, manifestSha256: m.manifestSha256, files: m.files }, null, 2));
      console.log(JSON.stringify({ closed: dir, status: a.status, files: m.files.length, manifestSha256: m.manifestSha256 }));
    } else if (cmd === "verify") {
      if (typeof a["attempt-dir"] !== "string") throw new Error("need --attempt-dir");
      const closed = JSON.parse(readFileSync(join(a["attempt-dir"], "attempt-closed.json"), "utf8")), m = manifestOf(a["attempt-dir"]);
      const was = new Map(closed.files.map((f) => [f.path, f])), now = new Map(m.files.map((f) => [f.path, f]));
      const r = { equal: m.manifestSha256 === closed.manifestSha256, changed: [...was.keys()].filter((k) => now.has(k) && now.get(k).sha256 !== was.get(k).sha256), missing: [...was.keys()].filter((k) => !now.has(k)), added: [...now.keys()].filter((k) => !was.has(k)) };
      console.log(JSON.stringify(r));
      process.exit(r.equal ? 0 : 2);
    } else throw new Error("usage: open | close | verify");
  } catch (e) { console.error("Error: " + e.message); process.exit(1); }
}
