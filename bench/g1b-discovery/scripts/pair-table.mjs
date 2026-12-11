// EXPLORATORY adapter and tally (values only, no pass/fail, not gate evidence). Reads the report.json files written by `impactgraph analyze`
// for each change plus the frozen label CSV; writes a pair table (change, step, reported level) and counts. Does not import ImpactGraph.
// Usage: node pair-table.mjs --run <dir> --labels <csv> --labels-sha256 <hex> --changes <json> --out <dir> [--label-source <text>]
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => { if (v.startsWith("--")) acc.push([v.slice(2), arr[i + 1]]); return acc; }, []));
const raw = readFileSync(a.labels, "utf8");
if (createHash("sha256").update(raw).digest("hex") !== a["labels-sha256"]) throw new Error("labels do not match the frozen hash");
const parse = (t) => { const rows = []; let f = [], cur = "", q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ",") { f.push(cur); cur = ""; } else if (c === "\r" && t[i + 1] === "\n") { /* CRLF: the \n ends the row */ } else if (c === "\n") { f.push(cur); rows.push(f); f = []; cur = ""; } else cur += c; } return rows; };
const [head, ...body] = parse(raw); const labels = body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
const changes = JSON.parse(readFileSync(a.changes, "utf8"));
const stepName = (s) => s.toLowerCase().replace("-", "_"); // J1-S2a -> j1_s2a
const LV = ["confirmed", "strongly_supported", "potential", "unknown", "no-evidence"];
const pairs = [], missing = [];
for (const c of changes) {
  const p = join(a.run, c.change_id, "report.json");
  if (!existsSync(p)) { missing.push(c.change_id); continue; }
  const rep = JSON.parse(readFileSync(p, "utf8"));
  const bestPer = new Map();
  for (const j of rep.journeyImpacts) bestPer.set(j.step, j);
  for (const l of labels.filter((x) => x.change_id === c.change_id)) {
    const j = bestPer.get(stepName(l.step));
    pairs.push({ change_id: c.change_id, category: c.category, step: l.step, level: j ? j.level : "MISSING-ROW", distance: j?.distance ?? null, truncated: j?.truncated ?? null, weak: j?.weakEvidence ?? [], impact: l.impact, unsure: l.confidence === "unsure", cosmeticDetected: rep.summary.cosmeticChanges, changed: rep.summary.changedSymbols, unmapped: rep.unmappedChanges.length });
  }
}
const cnt = (f) => { const m = {}; for (const l of LV) m[l] = { impacted: 0, "not-impacted": 0 }; for (const p of pairs.filter(f)) (m[p.level] ??= { impacted: 0, "not-impacted": 0 })[p.impact]++; return m; };
const tally = (f) => {
  const ps = pairs.filter(f), I = ps.filter((p) => p.impact === "impacted"), det = (p) => p.level !== "no-evidence" && p.level !== "MISSING-ROW";
  const conf = ps.filter((p) => p.level === "confirmed"), strong = ps.filter((p) => p.level === "confirmed" || p.level === "strongly_supported");
  return { pairs: ps.length, impacted: I.length, notImpacted: ps.length - I.length, reportedAnyLevel: ps.filter(det).length, impactedReportedAnyLevel: I.filter(det).length, impactedMissed: I.filter((p) => !det(p)).length,
    reportedConfirmed: conf.length, confirmedAndImpacted: conf.filter((p) => p.impact === "impacted").length, reportedConfirmedOrStrong: strong.length, confirmedOrStrongAndImpacted: strong.filter((p) => p.impact === "impacted").length };
};
const byCat = {}; for (const c of new Set(changes.map((x) => x.category))) byCat[c] = tally((p) => p.category === c);
// Optional --label-source names who wrote the labels; the default keeps the text of run 1 so that run 1 reproduces byte for byte.
const labelSource = a["label-source"] || "CLAUDE-AUTHORED labels";
const result = { status: `EXPLORATORY, ${labelSource}, values only, not gate evidence, no verdict`, labelsSha256: a["labels-sha256"], changesMissingReport: missing, matrixAll: cnt(() => true), tallyAll: tally(() => true), tallyExcludingUnsureLabels: tally((p) => !p.unsure), byCategory: byCat, rowMissingCount: pairs.filter((p) => p.level === "MISSING-ROW").length };
mkdirSync(a.out, { recursive: true });
writeFileSync(join(a.out, "pair-table.csv"), "change_id,category,step,level,distance,truncated,weak,impact,unsure\n" + pairs.map((p) => [p.change_id, p.category, p.step, p.level, p.distance ?? "", p.truncated ?? "", p.weak.join("|"), p.impact, p.unsure].join(",")).join("\n") + "\n");
writeFileSync(join(a.out, "metrics.json"), JSON.stringify(result, null, 1) + "\n");
console.log(JSON.stringify({ pairs: pairs.length, missing }));
