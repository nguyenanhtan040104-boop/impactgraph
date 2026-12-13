// U18 inventory helper (DECISIONS row eg). READ-ONLY on the clone and on the targets. Prints and writes only file paths and COUNTS, never a line or a title of Vendure text.
// usage: node overlap-scan.mjs <clone> <outJson> <target-list-file>   (target list: one path per line, Windows form such as C:/dir/file on this machine)
// What it counts per target file: (1) lines of 30 or more characters (whitespace collapsed) that also occur in a tracked text file of the clone (ts, tsx, js, json, md, ...;
// not licence files, lock files or changelogs); (2) test titles of 3 or more words and 15 or more characters taken from describe/it/test string literals of the spec files of the clone
// and found as exact text in the target. NOT counted: paraphrase, titles in template literals, titles shorter than that, lines shorter than 30 characters, files over 8 MiB, binary files.
// A match is a candidate for a human look, not a finding: ordinary phrases and one-line code idioms also match. Not covered by selftest.mjs.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { extname } from "node:path";

const [clone, outJson, listFile] = process.argv.slice(2);
const norm = (l) => l.replace(/\s+/g, " ").trim();
const files = execFileSync("git", ["-C", clone, "ls-files", "-z"], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter(Boolean);
const textExt = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".md", ".graphql", ".html", ".css", ".scss", ".yml", ".yaml", ".mts"]);
const skip = /(^|\/)(LICENSE\.md|license\/|package-lock\.json|bun\.lock|yarn\.lock|CHANGELOG)/;
const lineSet = new Set(), titleSet = new Set();
let corpusFiles = 0;
for (const f of files) {
  if (!textExt.has(extname(f)) || skip.test(f)) continue;
  let t; try { t = readFileSync(clone + "/" + f, "utf8"); } catch { continue; }
  corpusFiles++;
  for (const l of t.split("\n")) { const n = norm(l); if (n.length >= 30) lineSet.add(n); }
  if (/\.(e2e-)?spec\.ts$/.test(f)) {
    const re = /\b(?:describe|it|test)(?:\.\w+)*\(\s*(['"`])((?:\\.|(?!\1)[^\\])+)\1/g; let m;
    while ((m = re.exec(t))) { const s = m[2].trim(); if (s.length >= 12) titleSet.add(s); }
  }
}
const titles = [...titleSet];
// only titles of 3 or more words are indexed here (the identifier-like and two-word titles are counted in the tracked-file pass)
const shingle = new Map();
for (const ti of titles) { const w = ti.toLowerCase().replace(/[^a-z0-9_]+/g, " ").trim().split(" "); if (w.length < 3 || ti.length < 15) continue; const k = w.slice(0, 3).join(" "); if (!shingle.has(k)) shingle.set(k, []); shingle.get(k).push(ti); }
console.error(`corpus: ${corpusFiles} files, ${lineSet.size} distinct lines >=30 chars, ${titles.length} distinct titles >=12 chars`);

const targets = readFileSync(listFile, "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
const out = [];
for (const p of targets) {
  let st; try { st = statSync(p); } catch { out.push({ path: p, error: "unreadable" }); continue; }
  if (!st.isFile()) continue;
  if (st.size > 8 * 1024 * 1024) { out.push({ path: p, size: st.size, skipped: "over 8 MiB" }); continue; }
  const buf = readFileSync(p);
  if (buf.includes(0)) { out.push({ path: p, size: st.size, skipped: "binary" }); continue; }
  const t = buf.toString("utf8");
  let lines = 0, nonblank = 0;
  for (const l of t.split("\n")) { const n = norm(l); if (n.length >= 30) { nonblank++; if (lineSet.has(n)) lines++; } }
  let tm = 0; const got = [];
  const words = t.toLowerCase().replace(/[^a-z0-9_]+/g, " ").split(" "); const cand = new Set();
  for (let i = 0; i + 2 < words.length; i++) { const k = words[i] + " " + words[i + 1] + " " + words[i + 2]; const v = shingle.get(k); if (v) for (const ti of v) cand.add(ti); }
  for (const ti of cand) if (t.includes(ti)) { tm++; got.push(ti); }
  out.push({ path: p, size: st.size, longLines: nonblank, lineMatches: lines, titleMatches: tm, matchedCount: got.length });
}
writeFileSync(outJson, JSON.stringify(out, null, 1));
const hit = out.filter((r) => r.lineMatches > 0 || r.titleMatches > 0);
console.log(`scanned ${out.length}; with any match: ${hit.length}`);
for (const r of hit.sort((a, b) => b.lineMatches + b.titleMatches - a.lineMatches - a.titleMatches)) console.log(`${r.lineMatches}\t${r.titleMatches}\t${r.size}\t${r.path}`);
