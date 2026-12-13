// U10 / U18 helper (owner decision 2026-12-13, DECISIONS row em): before a push, check that NEW or CHANGED files of this repository do not add Vendure test titles.
// usage: node title-guard.mjs --clone <path of the pinned Vendure checkout> [--repo <this repository, default .>] [--base <git rev, default origin/main>]
// What it checks: files added or changed since --base (working tree against base, plus untracked files that are not ignored). A new file must hold no Vendure test title; a changed
// file must not hold a title that its base version did not hold. A "title" is a string of a describe, it or test call in the spec files of the checkout, with 3 or more words and
// 15 or more characters, found as exact text. It prints paths and COUNTS only, never a title. Exit 0: nothing found. Exit 2: at least one file adds a title (the push rule of
// row em says to replace titles by file and line first). Exit 1: error.
// WHAT IT IS NOT: a certificate. It finds literal titles only: no paraphrase, no shorter titles, no source lines, no files over 8 MiB or binary files (those are listed as skipped).
// It does not install a hook and does not change a file. A clean result does not say a file is licensed or permitted.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { args } from "./lib.mjs";

const MAX = 8 * 1024 * 1024;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9_]+/g, " ").trim();
const git = (repo, argv, opts = {}) => execFileSync("git", ["-C", repo, ...argv], { encoding: opts.buffer ? null : "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });

export function buildIndex(clone) {
  const specs = git(clone, ["ls-files", "-z"]).split("\0").filter((f) => /\.(e2e-)?spec\.ts$/.test(f));
  const titles = new Set();
  for (const f of specs) {
    let t; try { t = readFileSync(resolve(clone, f), "utf8"); } catch { continue; }
    const re = /\b(?:describe|it|test)(?:\.\w+)*\(\s*(['"`])((?:\\.|(?!\1)[^\\])+)\1/g; let m;
    while ((m = re.exec(t))) { const s = m[2].trim(); if (s.length >= 15 && s.split(/\s+/).length >= 3) titles.add(s); }
  }
  const shingle = new Map();
  for (const ti of titles) { const w = norm(ti).split(" "); if (w.length < 3) continue; const k = w.slice(0, 3).join(" "); if (!shingle.has(k)) shingle.set(k, []); shingle.get(k).push(ti); }
  return { count: titles.size, specFiles: specs.length, shingle };
}

export function titlesIn(text, index) {
  const words = norm(text).split(" "), cand = new Set(), found = new Set();
  for (let i = 0; i + 2 < words.length; i++) { const v = index.shingle.get(words[i] + " " + words[i + 1] + " " + words[i + 2]); if (v) for (const ti of v) cand.add(ti); }
  for (const ti of cand) if (text.includes(ti)) found.add(ti);
  return found;
}

const textOf = (buf) => (buf.length > MAX ? null : buf.includes(0) ? null : buf.toString("utf8"));

export function checkFiles({ clone, repo, base }) {
  const index = buildIndex(clone);
  if (index.count === 0) throw new Error(`no test titles were found in ${clone}; is it the Vendure checkout (spec files: ${index.specFiles})?`);
  try { git(repo, ["rev-parse", "--verify", base + "^{commit}"]); } catch { throw new Error(`the base ${base} does not exist in ${repo}`); }
  const changed = [];
  for (const line of git(repo, ["diff", "--name-status", "--no-renames", "-z", base]).split("\0").reduce((acc, x, i, a) => { if (i % 2 === 0 && x) acc.push(x + "\t" + a[i + 1]); return acc; }, [])) {
    const [st, p] = line.split("\t"); if (st === "A" || st === "M") changed.push({ path: p, status: st });
  }
  const seen = new Set(changed.map((c) => c.path));
  for (const p of git(repo, ["ls-files", "-z", "--others", "--exclude-standard"]).split("\0").filter(Boolean)) if (!seen.has(p)) changed.push({ path: p, status: "A" });
  const offenders = [], skipped = [];
  for (const c of changed) {
    let buf; try { buf = readFileSync(resolve(repo, c.path)); } catch { skipped.push({ path: c.path, why: "unreadable" }); continue; }
    const text = textOf(buf); if (text === null) { skipped.push({ path: c.path, why: buf.length > MAX ? "over 8 MiB" : "binary" }); continue; }
    let now = titlesIn(text, index);
    if (c.status === "M") {
      let before = new Set();
      try { const b = textOf(git(repo, ["show", `${base}:${c.path}`], { buffer: true })); if (b !== null) before = titlesIn(b, index); } catch { /* not in base: treated as new */ }
      now = new Set([...now].filter((t) => !before.has(t)));
    }
    if (now.size > 0) offenders.push({ path: c.path, status: c.status === "M" ? "changed" : "new", addedTitles: now.size });
  }
  return { base, filesChecked: changed.length, titlesIndexed: index.count, offenders, skipped };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("title-guard.mjs")) {
  const a = args();
  try {
    if (typeof a.clone !== "string") throw new Error("need --clone <path of the pinned Vendure checkout>");
    const r = checkFiles({ clone: resolve(a.clone), repo: resolve(typeof a.repo === "string" ? a.repo : "."), base: typeof a.base === "string" ? a.base : "origin/main" });
    console.log(JSON.stringify({ ...r, note: "literal Vendure test titles of 3 or more words only; not a certificate; skipped files were not looked at" }, null, 1));
    if (r.offenders.length) { console.error(`STOP: ${r.offenders.length} file(s) add Vendure test titles; replace them by file and line before a push (counts above, no text printed).`); process.exit(2); }
  } catch (e) { console.error("Error: " + e.message); process.exit(1); }
}
