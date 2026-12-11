import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AnalysisError } from "../errors.js";
import { canonicalJson, STRENGTH, type Graph, type Level } from "../graph/model.js";
import { validate, type Schema } from "../util/jsonschema.js";
import { relativeToRoot } from "../util/paths.js";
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
  const rel = relativeToRoot(root, outDir);
  const exclude = rel === "" || rel.startsWith("..") || isAbsolute(rel) ? [] : [rel];
  const { report, graph } = analyzeFull({ cwd: root, baseRef: cmd.baseRef, ...(cmd.head !== undefined ? { head: cmd.head } : {}), exclude });
  const files: Array<[string, string]> = [
    ["graph.json", canonicalJson({ ...graph, snapshot: report.snapshot })],
    ["report.json", canonicalJson(report)],
    ["report.html", renderHtml(report)],
  ];
  try {
    mkdirSync(outDir, { recursive: true });
    for (const [name, body] of files) writeFileSync(join(outDir, name), body);
  } catch (e) {
    throw new AnalysisError("USAGE", `cannot write the results to ${outDir}: ${(e as NodeJS.ErrnoException).code ?? String(e)}`, "choose another directory with --out");
  }
  return { report, graph, outDir };
}

const schemas = new Map<string, Schema>();
/** A schema shipped in the package (`schemas/` beside `dist/`). */
function schema(file: string): Schema {
  let s = schemas.get(file);
  if (s === undefined) {
    s = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../schemas/${file}`, import.meta.url)), "utf8")) as Schema;
    schemas.set(file, s);
  }
  return s;
}

/** Fail with a USAGE error when `value` does not match the shipped schema `file`; shows the first problems only. */
function requireSchema(file: string, what: string, path: string, value: unknown): void {
  const s = schema(file);
  const problems = validate(s, value, "$", s);
  if (problems.length === 0) return;
  const shown = problems.slice(0, 3).join("; ");
  const more = problems.length > 3 ? ` (and ${problems.length - 3} more)` : "";
  throw new AnalysisError("USAGE", `${path} does not match the ${what}: ${shown}${more}`, "was the file edited or written by another version? Run `impactgraph analyze --base <ref>` again");
}

export function readReport(path: string): ImpactReport {
  let text: string;
  try { text = readFileSync(path, "utf8"); } catch {
    throw new AnalysisError("USAGE", `cannot read ${path}`, "run `impactgraph analyze --base <ref>` first, or pass --from <report.json>");
  }
  let r: unknown;
  try { r = JSON.parse(text); } catch { throw new AnalysisError("USAGE", `${path} is not valid JSON`); }
  if (typeof r !== "object" || r === null || Array.isArray(r) || (r as { schemaVersion?: unknown }).schemaVersion !== "0.1") {
    throw new AnalysisError("USAGE", `${path} is not an ImpactGraph report of schema 0.1`);
  }
  requireSchema("report.schema.json", "report schema 0.1", path, r);
  return r as ImpactReport;
}

/**
 * The top level of a graph is checked against the shipped schema. Its node, edge and unresolved lists are only checked for
 * the fields `explain` reads (checking every item against the schema took about 7 seconds on a graph of 27,000 nodes, so
 * the complete schema check stays in the tests, which run it on real graphs).
 */
function requireGraphShape(path: string, g: unknown): void {
  const full = schema("graph.schema.json");
  const props = { ...(full["properties"] as Record<string, Schema>) };
  for (const k of ["nodes", "edges", "unresolved"]) props[k] = { type: "array" };
  const top: Schema = { ...full, properties: props };
  const problems = validate(top, g, "$", full);
  const o = (typeof g === "object" && g !== null ? g : {}) as { nodes?: unknown[]; edges?: unknown[] };
  const str = (x: unknown, k: string): boolean => typeof x === "object" && x !== null && typeof (x as Record<string, unknown>)[k] === "string";
  (Array.isArray(o.nodes) ? o.nodes : []).forEach((n, i) => { if (!str(n, "id")) problems.push(`$.nodes[${i}]: expected an object with a string id`); });
  (Array.isArray(o.edges) ? o.edges : []).forEach((e, i) => { if (!str(e, "id") || !str(e, "from") || !str(e, "to")) problems.push(`$.edges[${i}]: expected an object with string id, from and to`); });
  if (problems.length === 0) return;
  const more = problems.length > 3 ? ` (and ${problems.length - 3} more)` : "";
  throw new AnalysisError("USAGE", `${path} does not match the graph schema: ${problems.slice(0, 3).join("; ")}${more}`, "was the file edited or written by another version? Run `impactgraph analyze --base <ref>` again");
}

/** `graph.json` is named by the report and must be a plain file name: no directory part, so it cannot point elsewhere. */
export function readGraphBeside(reportPath: string, report: ImpactReport): Graph {
  const name: unknown = report.graph;
  if (typeof name !== "string" || name === "" || name === "." || name === ".." || /[\\/:\0]/.test(name) || isAbsolute(name)) {
    throw new AnalysisError("USAGE", `the report names its graph file as ${JSON.stringify(name)}, which is not a plain file name`, "graph.json must stay beside report.json and be named without a directory");
  }
  const p = join(dirname(reportPath), name);
  // A symbolic link could point anywhere, so the graph must be a regular file itself.
  try {
    if (lstatSync(p).isSymbolicLink()) throw new AnalysisError("USAGE", `${p} is a symbolic link`, "graph.json must be a regular file beside report.json");
  } catch (e) {
    if (e instanceof AnalysisError) throw e;
  }
  let g: unknown;
  try { g = JSON.parse(readFileSync(p, "utf8")); } catch {
    throw new AnalysisError("USAGE", `cannot read ${p}`, "graph.json must stay beside report.json");
  }
  requireGraphShape(p, g);
  return g as Graph;
}
