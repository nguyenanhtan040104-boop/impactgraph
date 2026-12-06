// Usage: node bench/scripts/eligibility.mjs <repoRoot> [tsconfig]
// Records G1a eligibility facts for a pinned checkout. Read-only; prints JSON.
import { execFileSync } from "node:child_process";
import { loadProject } from "../../dist/src/index.js";
import { resolve } from "node:path";

const root = resolve(process.argv[2]);
const tsconfig = process.argv[3] ?? "tsconfig.json";
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const tracked = git("ls-files").split("\n").filter(Boolean);
const ext = (p) => (p.match(/\.(d\.ts|tsx|ts|mts|cts|jsx|js|mjs|cjs)$/) ?? [, ""])[1];
const counts = {};
for (const p of tracked) { const e = ext(p); if (e) counts[e] = (counts[e] ?? 0) + 1; }
const ts = (counts.ts ?? 0) + (counts.tsx ?? 0) + (counts.mts ?? 0) + (counts.cts ?? 0);
const js = (counts.js ?? 0) + (counts.jsx ?? 0) + (counts.mjs ?? 0) + (counts.cjs ?? 0);
const t0 = Date.now();
const project = loadProject({ root, tsconfig });
const files = project.files;
const byRole = { source: 0, test: 0 };
const byTop = {};
for (const f of files) {
  byRole[f.role]++;
  if (f.role === "source") { const k = f.path.split("/").slice(0, f.path.startsWith("packages/") ? 2 : 1).join("/"); byTop[k] = (byTop[k] ?? 0) + 1; }
}
console.log(JSON.stringify({
  commit: git("rev-parse", "HEAD"), tsconfig, typescriptVersionUsed: project.typescriptVersion,
  trackedFiles: tracked.length, tsFilesTracked: ts, jsFilesTracked: js, tsShareOfTsPlusJs: +(ts / (ts + js)).toFixed(4),
  declarationFilesTracked: counts["d.ts"] ?? 0,
  programFiles: files.length, programNonTestSource: byRole.source, programTestByDefaultPatterns: byRole.test,
  nonTestByTopLevel: Object.fromEntries(Object.entries(byTop).sort()), loadMs: Date.now() - t0,
}, null, 2));
