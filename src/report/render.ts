import type { BestPath } from "../impact/flow.js";
import type { RankedTest } from "../impact/tests.js";
import {
  LEVEL_LABEL, LEVEL_MEANING, completenessSentence, fileOfModule, truncationSentence, weakSentence,
  type ImpactReport, type JourneyImpact, type StepLevel,
} from "./impact.js";

const LEVEL_ORDER: StepLevel[] = ["confirmed", "strongly_supported", "potential", "unknown", "no-evidence"];
const EDGE_WORD: Record<string, string> = {
  calls: "call", references: "reference", references_type: "type reference", extends: "extends", implements_member: "implementation",
  imports: "import", tests: "test", entrypoint: "entrypoint", declares: "declaration", step_of: "step",
};

/** `sym:src/a.ts#A.b` to `src/a.ts#A.b`; `file:src/a.ts` to `src/a.ts (module level)`. */
export function changedName(id: string): string {
  if (id.startsWith("sym:")) return id.slice(4);
  if (id.startsWith("file:")) return `${id.slice(5)} (module level)`;
  return id;
}

const sha7 = (s: string): string => s.slice(0, 7);

/** One line per hop, in the form of MVP_SPEC 1.1: `changed <- dependent   call at file:line`. */
export function chainLines(r: ImpactReport, p: { flow: BestPath["flow"] }): string[] {
  const nm = (id: string): string => r.display.nodes[id] ?? id;
  return p.flow.map((f) => {
    const e = r.display.edges[f.edge];
    if (!e) return f.edge;
    const word = EDGE_WORD[e.type] ?? e.type;
    const arrow = f.direction === "against" ? `${nm(e.to)} <- ${nm(e.from)}` : `${nm(e.from)} -> ${nm(e.to)}`;
    const disp = f.dispatch ? `; ${f.dispatch.implementations} known implementation${f.dispatch.implementations === 1 ? "" : "s"}` : "";
    return `${arrow}   ${word}${e.at ? ` at ${e.at}` : ""} [${f.hop}, ${f.reason}${disp}]`;
  });
}

/** What a test reaches, one phrase per journey link; unknown links are shown and say they are not used. */
function reaches(t: RankedTest): string[] {
  return t.journeyLinks.map((l) => {
    const crit = l.criticalityEvidence ? `${l.criticality}, declared at ${l.criticalityEvidence.file}:${l.criticalityEvidence.line}` : l.criticality;
    return l.usedForRanking
      ? `reaches ${l.journey}/${l.step} (${crit}), impact ${l.impactLevel}${l.exercisesStep ? "; the test exercises this step" : ""}`
      : `${l.journey}/${l.step} (${crit}): unknown link: shown, not used for ranking`;
  });
}

function noEvidenceLine(c: JourneyImpact["completeness"]): string {
  const reasons = Object.entries(c.byReason).map(([k, v]) => `${k}${v > 1 ? ` x${v}` : ""}`).join(", ");
  return `no static path found; ${c.truncated ? "at least " : ""}${c.unresolvedSites} unresolved site${c.unresolvedSites === 1 ? "" : "s"} downstream${reasons ? ` (${reasons})` : ""}`;
}

function notAnalyzed(r: ImpactReport): string {
  const words = r.limitations.filter((l) => l !== "coverage-not-provided" && l !== "history-not-used").map((l) => l.replace(/-/g, " "));
  return `Not analyzed: coverage not provided; history not used; ${words.join("; ")}.`;
}

function headerLines(r: ImpactReport): string[] {
  const out = [`ImpactGraph ${r.meta.toolVersion}`];
  if (r.snapshot) {
    out.push(`base ${r.snapshot.baseRef} (merge-base ${sha7(r.snapshot.mergeBaseSha)})   head ${sha7(r.snapshot.headSha)} (${r.snapshot.kind === "commit" ? "commit" : "working tree"})`);
    if (r.snapshot.dirty) out.push("Analyzed uncommitted changes (working tree), not a commit.");
  }
  return out;
}

export function renderText(r: ImpactReport): string {
  const out: string[] = headerLines(r);
  const real = r.changes.filter((c) => !c.cosmetic).map((c) => changedName(c.symbol));
  const cosmetic = r.changes.filter((c) => c.cosmetic).map((c) => changedName(c.symbol));
  out.push("", `Changed: ${real.length ? real.join(", ") : "nothing that can change behavior"}`);
  if (cosmetic.length) out.push(`Cosmetic only (comments or blank lines, not searched): ${cosmetic.join(", ")}`);
  const s = r.summary;
  out.push(`Steps: ${LEVEL_ORDER.map((l) => `${s.stepSummary[l]} ${l}`).join(", ")}. Unresolved sites reachable from any step: ${s.unresolvedSitesTruncated ? "at least " : ""}${s.unresolvedSites}.`);

  out.push("", "JOURNEY IMPACT");
  if (r.journeyImpacts.length === 0) out.push("  no journeys declared");
  for (const row of r.journeyImpacts) {
    out.push(`  ${row.journey} / ${row.step}   ${LEVEL_LABEL[row.level]}   journey criticality: ${row.criticality}`);
    if (row.level === "no-evidence") out.push(`      ${noEvidenceLine(row.completeness)}`);
    else out.push(`      distance ${row.distance}, from ${changedName(row.changedSymbol!)}`);
    out.push(`      ${LEVEL_MEANING[row.level]}`);
    for (const w of row.weakEvidence) out.push(`      Weak evidence (${w}): ${weakSentence(w, fileOfModule(row.changedSymbol))}`);
    if (row.truncated) out.push(`      ${truncationSentence(row, r.analysis.maxDepth)}`);
    if (row.truncated && row.bestWithinLimit) {
      out.push(`      Strongest path within the limit: ${row.bestWithinLimit.level}, distance ${row.bestWithinLimit.distance}.`);
      for (const l of chainLines(r, row.bestWithinLimit)) out.push(`        ${l}`);
    }
    if (row.bestPath) for (const l of chainLines(r, row.bestPath)) out.push(`      ${l}`);
    out.push(`      Completeness: ${completenessSentence(row.completeness)}`);
  }

  out.push("", "TESTS TO RUN FIRST");
  if (r.tests.length === 0) out.push("  none: no test file reaches a changed symbol, or the project has no tests");
  for (const t of r.tests) {
    out.push(`  ${t.rank}  ${r.display.nodes[t.id] ?? t.id}   ${t.sortKey.level}, distance ${t.sortKey.distance}`);
    for (const w of t.weakEvidence) out.push(`      Weak evidence (${w}): ${weakSentence(w, null)}`);
    for (const l of chainLines(r, t.testPath)) out.push(`      ${l}`);
    for (const l of reaches(t)) out.push(`      ${l}`);
    if (t.journeyLinks.length === 0) out.push("      no journey link: no journey criticality is attached");
  }

  if (r.unmappedChanges.length > 0) {
    out.push("", "Changed files not mapped to TypeScript symbols:");
    for (const u of r.unmappedChanges) out.push(`  ${u.file} (${u.reason})`);
  }
  out.push("", notAnalyzed(r));
  return out.join("\n") + "\n";
}

// ---------------------------------------------------------------------------------------------------------
// HTML: one file, no scripts, no external URLs; every string that came from the repository is escaped.
// ---------------------------------------------------------------------------------------------------------

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]!);

const CSS = `:root{--bg:#f8fafc;--card:#ffffff;--fg:#0f172a;--muted:#475569;--border:#e2e8f0;--code-bg:#f1f5f9;--s-fg:#1e40af;--p-bg:#fef3c7;--p-fg:#92400e}
@media (prefers-color-scheme:dark){:root{--bg:#0b1120;--card:#111827;--fg:#f1f5f9;--muted:#94a3b8;--border:#1f2937;--code-bg:#1e293b;--s-fg:#93c5fd;--p-bg:#451a03;--p-fg:#fcd34d}}
*{box-sizing:border-box}
body{font:15px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:74rem;margin:0 auto;padding:2rem 1.25rem;color:var(--fg);background:var(--bg)}
header,section{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:1.25rem 1.5rem;margin-bottom:1.25rem}
h1{font-size:1.5rem;margin:0 0 .5rem;letter-spacing:-.02em}
h2{font-size:1.1rem;margin:0 0 .75rem;letter-spacing:-.01em}
p{margin:.4rem 0}
footer{color:var(--muted);font-size:.875rem;padding:.25rem .5rem}
table{border-collapse:separate;border-spacing:0;width:100%;border:1px solid var(--border);border-radius:8px;overflow:hidden;font-size:.925rem}
caption{text-align:left;color:var(--muted);font-size:.875rem;margin-bottom:.6rem}
th,td{border-bottom:1px solid var(--border);padding:.65rem .75rem;text-align:left;vertical-align:top}
thead th{background:var(--code-bg);font-weight:600;font-size:.82rem;text-transform:uppercase;letter-spacing:.03em;color:var(--muted)}
tbody tr:last-child th,tbody tr:last-child td{border-bottom:none}
.banner{border:2px solid var(--p-fg);background:var(--p-bg);color:var(--p-fg);border-radius:8px;padding:.6rem 1rem;font-weight:600;margin:.75rem 0}
.level{font-weight:700;white-space:nowrap;color:var(--s-fg)}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.86em;background:var(--code-bg);padding:.12rem .35rem;border-radius:4px;overflow-wrap:anywhere}
details{margin-top:.15rem}
summary{cursor:pointer;font-weight:500;color:var(--s-fg)}
details[open] summary{margin-bottom:.5rem}
ol,ul{padding-left:1.35rem;margin:.4rem 0}
li{margin:.3rem 0}`;

export function renderHtml(r: ImpactReport): string {
  const e = escapeHtml;
  const li = (lines: string[]): string => `<ol>${lines.map((l) => `<li><code>${e(l)}</code></li>`).join("")}</ol>`;

  const rows = r.journeyImpacts.map((row) => {
    const parts: string[] = [`<p>${e(LEVEL_MEANING[row.level])}</p>`];
    if (row.level === "no-evidence") parts.push(`<p>${e(noEvidenceLine(row.completeness))}</p>`);
    for (const w of row.weakEvidence) parts.push(`<p><strong>Weak evidence (${e(w)}).</strong> ${e(weakSentence(w, fileOfModule(row.changedSymbol)))}</p>`);
    if (row.truncated) parts.push(`<p><strong>Longer path.</strong> ${e(truncationSentence(row, r.analysis.maxDepth))}</p>`);
    if (row.truncated && row.bestWithinLimit) {
      parts.push(`<p>Strongest path within the limit: ${e(row.bestWithinLimit.level)}, distance ${row.bestWithinLimit.distance}.</p>${li(chainLines(r, row.bestWithinLimit))}`);
    }
    if (row.bestPath) parts.push(`<p>Path:</p>${li(chainLines(r, row.bestPath))}`);
    parts.push(`<p><strong>Completeness.</strong> ${e(completenessSentence(row.completeness))}</p>`);
    parts.push(`<p>Full chain: <code>impactgraph explain ${e(`step:${row.journey}/${row.step}`)}</code></p>`);
    return `<tr><th scope="row">${e(row.journey)} / ${e(row.step)}</th><td class="level">${e(LEVEL_LABEL[row.level])}</td>`
      + `<td>${e(row.criticality)}</td><td>${row.distance ?? "n/a"}</td><td>${row.changedSymbol ? e(changedName(row.changedSymbol)) : "none"}</td>`
      + `<td><details><summary>Evidence for ${e(row.journey)} / ${e(row.step)}</summary>${parts.join("")}</details></td></tr>`;
  });

  const tests = r.tests.map((t) => {
    const parts: string[] = [];
    for (const w of t.weakEvidence) parts.push(`<p><strong>Weak evidence (${e(w)}).</strong> ${e(weakSentence(w, null))}</p>`);
    parts.push(li(chainLines(r, t.testPath)));
    const rs = reaches(t);
    parts.push(rs.length ? `<ul>${rs.map((x) => `<li>${e(x)}</li>`).join("")}</ul>` : "<p>No journey link: no journey criticality is attached.</p>");
    return `<li><strong>${t.rank}. ${e(r.display.nodes[t.id] ?? t.id)}</strong>: ${e(t.sortKey.level)}, distance ${t.sortKey.distance}`
      + `<details><summary>Evidence for ${e(r.display.nodes[t.id] ?? t.id)}</summary>${parts.join("")}</details></li>`;
  });

  const banner = r.snapshot?.dirty ? `<p class="banner" role="status">Analyzed uncommitted changes (working tree), not a commit.</p>` : "";
  const snap = r.snapshot ? `<p>Base <code>${e(r.snapshot.baseRef)}</code> (merge-base <code>${e(sha7(r.snapshot.mergeBaseSha))}</code>), head <code>${e(sha7(r.snapshot.headSha))}</code> (${r.snapshot.kind === "commit" ? "commit" : "working tree"}).</p>` : "";
  const changed = r.changes.map((c) => `<li><code>${e(changedName(c.symbol))}</code>${c.cosmetic ? " (cosmetic: comments or blank lines only, not searched)" : ""}</li>`).join("");
  const unmapped = r.unmappedChanges.length
    ? `<section aria-labelledby="unmapped"><h2 id="unmapped">Changed files not mapped to TypeScript symbols</h2><ul>${r.unmappedChanges.map((u) => `<li>${e(u.file)} (${e(u.reason)})</li>`).join("")}</ul></section>` : "";
  const s = r.summary;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ImpactGraph impact report</title><style>${CSS}</style></head>
<body>
<header><h1>ImpactGraph ${e(r.meta.toolVersion)} impact report</h1>${banner}${snap}</header>
<main>
<section aria-labelledby="changed"><h2 id="changed">Changed</h2><ul>${changed || "<li>nothing that can change behavior</li>"}</ul>
<p>Steps: ${LEVEL_ORDER.map((l) => `${s.stepSummary[l]} ${e(l)}`).join(", ")}.</p></section>
<section aria-labelledby="impact"><h2 id="impact">Journey impact</h2>
<table><caption>Level of evidence for each declared journey step. A level is stated in words, not only by style.</caption>
<thead><tr><th scope="col">Journey / step</th><th scope="col">Level</th><th scope="col">Journey criticality</th><th scope="col">Distance</th><th scope="col">Changed</th><th scope="col">Evidence</th></tr></thead>
<tbody>${rows.join("\n")}</tbody></table></section>
<section aria-labelledby="tests"><h2 id="tests">Tests to run first</h2>${tests.length ? `<ol>${tests.join("")}</ol>` : "<p>None: no test file reaches a changed symbol, or the project has no tests.</p>"}</section>
${unmapped}
</main>
<footer><p>${e(notAnalyzed(r))}</p></footer>
</body></html>
`;
}
