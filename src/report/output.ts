import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { AnalysisError } from "../errors.js";
import { canonicalJson, STRENGTH, type Graph, type Level } from "../graph/model.js";
import { toPosix } from "../util/text.js";
import { analyzeFull, type ImpactReport } from "./impact.js";
import { renderHtml } from "./render.js";

export const FAIL_LEVELS: Level[] = ["confirmed", "strongly_supported", "potential", "unknown"];
export const DEFAULT_OUT = ".impactgraph/out";

/** Journey impacts at or above `level` (stronger or equal). `no-evidence` never counts (MVP_SPEC 7). */
export function findingsAtOrAbove(report: ImpactReport, level: Level): number {
  return report.journeyImpacts.filter((i) => i.level !== "no-evidence" && STRENGTH[i.level] >= STRENGTH[level]).length;
}

export interface AnalyzeCommand { cwd: string; baseRef: string; head?: string; out?: string }

export interface AnalyzeOutcome { report: ImpactReport; graph: Graph; outDir: string }

/** Run the pipeline and write `graph.json`, `report.json` and `report.html` (POSIX, repo-relative, no timestamps). */
export function runAnalyze(root: string, cmd: AnalyzeCommand): AnalyzeOutcome {
  const outDir = resolve(cmd.cwd, cmd.out ?? join(root, DEFAULT_OUT));
  const rel = toPosix(relative(root, outDir));
  const exclude = rel === "" || rel.startsWith("..") || isAbsolute(rel) ? [] : [rel];
  const { report, graph } = analyzeFull({ cwd: root, baseRef: cmd.baseRef, ...(cmd.head !== undefined ? { head: cmd.head } : {}), exclude });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "graph.json"), canonicalJson({ ...graph, snapshot: report.snapshot }));
  writeFileSync(join(outDir, "report.json"), canonicalJson(report));
  writeFileSync(join(outDir, "report.html"), renderHtml(report));
  return { report, graph, outDir };
}

export function readReport(path: string): ImpactReport {
  let text: string;
  try { text = readFileSync(path, "utf8"); } catch {
    throw new AnalysisError("USAGE", `cannot read ${path}`, "run `impactgraph analyze --base <ref>` first, or pass --from <report.json>");
  }
  let r: ImpactReport;
  try { r = JSON.parse(text) as ImpactReport; } catch { throw new AnalysisError("USAGE", `${path} is not valid JSON`); }
  if (r.schemaVersion !== "0.1" || !Array.isArray(r.journeyImpacts)) {
    throw new AnalysisError("USAGE", `${path} is not an ImpactGraph report of schema 0.1`);
  }
  return r;
}

export function readGraphBeside(reportPath: string, report: ImpactReport): Graph {
  const p = join(dirname(reportPath), report.graph);
  try { return JSON.parse(readFileSync(p, "utf8")) as Graph; } catch {
    throw new AnalysisError("USAGE", `cannot read ${p}`, "graph.json must stay beside report.json");
  }
}


