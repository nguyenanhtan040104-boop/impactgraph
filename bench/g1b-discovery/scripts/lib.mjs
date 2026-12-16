// Shared helpers for the G1b preparation scripts. No ImpactGraph import. Node built-ins only.
// NOT RUN, NOT TESTED beyond a syntax check. Written 2026-12-10 for the DRAFT scope lock (bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md).
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, dirname, resolve } from "node:path";

export const sha256 = (s) => createHash("sha256").update(s).digest("hex");
export const ordinalCompare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const normalizeLf = (s) => s.split("\r\n").join("\n");

// Gate seeds reserved by the owner (DECISIONS item u). Exploratory mode must NOT use them (scope lock 8.4, S13, U21).
// Registered 2026-12-12/13: 20261210 and 20261211 (owner decision U7); 20261212, 20261213 and 20261214 (DECISIONS row dt, lock 7.2).
// Updated 2026-12-16 (DECISIONS row es, lock 6.3a H1): 20261213 was used in stopped attempt-1 (row er) and is burned; 20261215 is registered for separately registered run-2 I3a.
export const BURNED_GATE_SEEDS = [20261213];
export const RESERVED_GATE_SEEDS = { "must-reach": 20261210, "change-draw": 20261211, "review-sample": 20261212, i3a: 20261215, i3b: 20261214 };
// Purposes that draw.mjs can draw (I3a and I3b are sampled inside the converter, with the same algorithm).
export const DRAW_PURPOSES = ["must-reach", "change-draw", "review-sample"];
export const REVIEW_SAMPLE_K = 20, I3A_K = 30, I3B_ALL_LIMIT = 200, I3B_SAMPLE_K = 100;

// I3a per root (lock 6.3b, DECISIONS row dq): pool 0 is not applicable (not a pass), 1 to 29 stops the run, 30 or more draws exactly 30 and needs 30 of 30.
export function i3aApplicability(poolSize) {
  if (!Number.isInteger(poolSize) || poolSize < 0) throw new Error("pool size must be a non-negative integer");
  return poolSize === 0 ? "not-applicable" : poolSize < I3A_K ? "insufficient-pool-stop" : "evaluate-30-of-30";
}

// I3b per root (lock 7.2, DECISIONS row dt). The sampling key is the stable identity of a function as V8 reports it: file (relative to the scope root), V8 start offset in the script
// (zero-padded to 10 digits so that the ordinal order is the numeric order) and the V8 function name. The cause of a function is a RESULT of classification and is never part of the key.
export function i3bFrame(functions) {
  const seen = new Map();
  for (const f of functions) {
    if (typeof f.file !== "string" || !Number.isInteger(f.startOffset) || f.startOffset < 0 || typeof f.name !== "string") throw new Error("i3b function needs file, startOffset and name");
    const symbol = `${String(f.startOffset).padStart(10, "0")}:${f.name}`;
    seen.set(`${f.file}|${symbol}`, { file: f.file, symbol });
  }
  return sortCandidates([...seen.values()]);
}
// At most 200 functions: all are classified. More than 200: exactly 100, drawn once with the registered seed; no new draw.
// I3b build (row dv): joins the sampled identities to their cause, reasons and review entries. entries: every unmapped in-scope function seen in any coverage entry, {file, startOffset, name, reason, cause}.
// The same identity seen again with another cause is a conflict and stops the run (no choice is made between the two). The frame and the draw never read the cause.
export const NO_REVIEW_CAUSE = "tool-generated-no-source-counterpart";
export function i3bBuild(entries, seed) {
  const byId = new Map(), conflicts = [];
  for (const e of entries) {
    if (typeof e.cause !== "string" || typeof e.reason !== "string") throw new Error("i3b entry needs cause and reason");
    const [fr] = i3bFrame([e]);
    const k = `${fr.file}|${fr.symbol}`, cur = byId.get(k);
    if (!cur) byId.set(k, { file: fr.file, symbol: fr.symbol, startOffset: e.startOffset, name: e.name, cause: e.cause, reasons: new Set([e.reason]) });
    else { if (cur.cause !== e.cause) conflicts.push({ file: fr.file, symbol: fr.symbol, causes: [cur.cause, e.cause] }); cur.reasons.add(e.reason); }
  }
  if (conflicts.length) throw Object.assign(new Error(`conflicting cause for the same V8 identity (${conflicts.length}): ` + conflicts.slice(0, 5).map((c) => `${c.file} ${c.symbol} ${c.causes.join(" / ")}`).join("; ")), { conflicts });
  const frame = i3bFrame([...byId.values()]);
  const sel = i3bSelect(frame, seed);
  const detail = (x) => { const v = byId.get(`${x.file}|${x.symbol}`); return { file: v.file, symbol: v.symbol, name: v.name, startOffset: v.startOffset, cause: v.cause, reasons: [...v.reasons].sort() }; };
  const all = frame.map(detail), selected = sel.selected.map(detail);
  const counts = (list) => list.reduce((m, x) => ((m[x.cause] = (m[x.cause] ?? 0) + 1), m), {});
  return { identityCount: frame.length, frame, classifyAll: sel.classifyAll, all, selected, frameCauseCounts: counts(all), selectedCauseCounts: counts(selected), needsHumanReview: selected.filter((x) => x.cause !== NO_REVIEW_CAUSE) };
}
export const legacyKeyCount = (entries) => new Set(entries.map((e) => `${e.file}:${e.name}:${e.cause}`)).size;
export function i3bSelect(frame, seed) {
  if (frame.length <= I3B_ALL_LIMIT) return { classifyAll: true, frameCount: frame.length, selected: frame };
  return { classifyAll: false, frameCount: frame.length, selected: partialShuffle(frame, I3B_SAMPLE_K, mulberry32(seed)) };
}

export const ALGORITHM_TEXT =
  "mulberry32(seed as unsigned 32-bit); candidates sorted by (file, symbol) with ordinal string comparison; " +
  "partial Fisher-Yates: for i in 0..k-1, j = i + floor(rand() * (n - i)), swap(i, j); take the first k.";

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function partialShuffle(list, k, rand) {
  const a = list.slice();
  const n = Math.min(k, a.length);
  for (let i = 0; i < n; i++) {
    const j = i + Math.floor(rand() * (a.length - i));
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a.slice(0, n);
}

export function sortCandidates(list) {
  return list.slice().sort((x, y) => ordinalCompare(x.file, y.file) || ordinalCompare(x.symbol, y.symbol));
}

export function args(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

export function readJson(p) { return JSON.parse(readFileSync(p, "utf8")); }

// Refuses to overwrite: results are never overwritten (scope lock 11).
export function writeNew(p, text) {
  if (existsSync(p)) throw new Error(`refusing to overwrite existing file: ${p}`);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text.endsWith("\n") ? text : text + "\n", { flag: "wx" });
}

// ---- source map VLQ decoding (no dependency) ----
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64IDX = new Map([...B64].map((c, i) => [c, i]));

function decodeVlqSegment(seg) {
  const out = [];
  let shift = 0, value = 0;
  for (const ch of seg) {
    const d = B64IDX.get(ch);
    if (d === undefined) throw new Error("bad base64 vlq char " + ch);
    const cont = d & 32;
    value += (d & 31) << shift;
    if (cont) { shift += 5; continue; }
    const neg = value & 1;
    value >>= 1;
    out.push(neg ? -value : value);
    shift = 0; value = 0;
  }
  return out;
}

// Returns an array indexed by generated line (0-based) of sorted segments [genCol, srcIdx, srcLine0, srcCol, nameIdx?].
export function decodeMappings(mappings) {
  const lines = [];
  let srcIdx = 0, srcLine = 0, srcCol = 0, nameIdx = 0;
  for (const lineStr of mappings.split(";")) {
    const segs = [];
    let genCol = 0;
    if (lineStr.length) {
      for (const s of lineStr.split(",")) {
        const v = decodeVlqSegment(s);
        genCol += v[0];
        if (v.length >= 4) {
          srcIdx += v[1]; srcLine += v[2]; srcCol += v[3];
          const seg = [genCol, srcIdx, srcLine, srcCol];
          if (v.length >= 5) { nameIdx += v[4]; seg.push(nameIdx); }
          segs.push(seg);
        }
      }
    }
    lines.push(segs);
  }
  return lines;
}

// Nearest segment at or before genCol on genLine; returns {srcIdx, line (1-based), col (0-based)} or null.
export function originalPosition(decoded, genLine0, genCol) {
  const segs = decoded[genLine0];
  if (!segs || !segs.length) return null;
  let best = null;
  for (const s of segs) { if (s[0] <= genCol) best = s; else break; }
  if (!best) return null;
  return { srcIdx: best[1], line: best[2] + 1, col: best[3] };
}

// ---- minimal CSV (RFC 4180 style): quotes with doubled quotes, CRLF or LF ----
export function parseCsv(text) {
  const rows = []; let row = [], field = "", q = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(field); field = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; }
    else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const header = rows.shift();
  return { header, rows: rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""]))) };
}
export function toCsv(header, rows) {
  const esc = (v) => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [header.join(","), ...rows.map((r) => header.map((h) => esc(r[h])).join(","))].join("\n") + "\n";
}

// ---- Mandatory stop between the gate dry run and the must-reach draw (lock 6.6, DECISIONS row dy) ----
// The cap on u (a number, or "no cap") is decided by the owner in ONE DECISIONS row, after the u report of the gate dry run is locked and before the must-reach
// candidates are built or drawn. This reads the row; it never writes it and never chooses a value. The row must contain, as plain text:
//   u-report-sha256: <sha256 of the u report file>      (so the row cannot predate the report)
//   u-decision: no cap        or        u-decision: cap <number>   (exactly one such mark in the row)
//   for a cap also  u-application: <how the cap applies to each root, to a root of pool 0 and to a null u, at least 20 characters>
export function readUDecision({ reportPath, decisionsPath, rowId }) {
  for (const [k, v] of Object.entries({ reportPath, decisionsPath, rowId })) if (typeof v !== "string" || v === "") throw new Error(`STOP (6.6): the u decision needs ${k}`);
  const reportText = readFileSync(reportPath, "utf8"), rep = JSON.parse(reportText);
  if (rep.kind !== "u-report" || rep.mode !== "gate") throw new Error("STOP (6.6): the file is not a gate-mode u report");
  if (sha256(JSON.stringify(rep.rows)) !== rep.rowsSha256) throw new Error("STOP (6.6): the u report does not match its own rows hash");
  const reportSha256 = sha256(reportText);
  const rowsOf = (text) => text.split(/\r?\n/).filter((l) => l.startsWith(`| ${rowId} | `));
  const workRows = rowsOf(readFileSync(decisionsPath, "utf8"));
  if (workRows.length === 0) throw new Error(`STOP (6.6): no row "${rowId}" in ${decisionsPath}; the owner decides the cap or no cap in a DECISIONS row first`);
  if (workRows.length > 1) throw new Error(`STOP (6.6): row id "${rowId}" appears ${workRows.length} times in ${decisionsPath}`);
  const row = workRows[0];
  // Row dz (DECISIONS row dz): the row must already be in the commit HEAD of the repository that holds the file, with exactly the text that is read here. A row that is only on disk,
  // only staged or edited after the commit does not unlock anything.
  const git = (...argv) => execFileSync("git", ["-C", dirname(resolve(decisionsPath)), ...argv], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  let rel, headText, headCommit;
  try { rel = git("ls-files", "--error-unmatch", "--full-name", "--", basename(decisionsPath)).trim(); }
  catch { throw new Error(`STOP (6.6): ${decisionsPath} is not a tracked file of a git repository; the decision row must be committed`); }
  try { headText = git("show", `HEAD:${rel}`); headCommit = git("rev-parse", "HEAD").trim(); }
  catch { throw new Error(`STOP (6.6): ${rel} is not in the commit HEAD; commit the decision row first`); }
  const headRows = rowsOf(headText);
  if (headRows.length === 0) throw new Error(`STOP (6.6): row "${rowId}" is not in the commit HEAD (${headCommit.slice(0, 12)}); a row that is only on disk or only staged does not count`);
  if (headRows.length !== 1 || headRows[0] !== row) throw new Error(`STOP (6.6): row "${rowId}" on disk is not the text in the commit HEAD (${headCommit.slice(0, 12)}); commit it first`);
  if (!row.includes(`u-report-sha256: ${reportSha256}`)) throw new Error(`STOP (6.6): row ${rowId} does not name this u report (u-report-sha256: ${reportSha256})`);
  const marks = [...row.matchAll(/u-decision: (no cap|cap (\d+(?:\.\d+)?))(?![\d.])/g)];
  if (marks.length !== 1 || (row.match(/u-decision:/g) ?? []).length !== 1) throw new Error(`STOP (6.6): row ${rowId} must contain exactly one "u-decision: no cap" or "u-decision: cap <number>"`);
  const cap = marks[0][1] === "no cap" ? null : Number(marks[0][2]);
  if (cap !== null && !(cap > 0 && cap <= 1)) throw new Error("STOP (6.6): a cap must be greater than 0 and at most 1");
  let application = null;
  if (cap !== null) {
    const m = /u-application: ([^|]+)/.exec(row);
    application = m ? m[1].trim() : "";
    if (application.length < 20) throw new Error(`STOP (6.6): a cap needs "u-application:" in row ${rowId} saying how it applies to each root, to a root of pool 0 and to a null u (6.3b point 3)`);
  }
  return { rowId, reportSha256, rowSha256: sha256(row), headCommit, cap, application };
}
