import { existsSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { AnalysisError } from "../errors.js";
import { loadProject } from "../ts/program.js";
import { buildIndex, type ProjectIndex } from "../ts/symbols.js";
import { relativeToRoot } from "../util/paths.js";
import type { JourneySpec } from "../graph/journeys.js";
import { loadConfig, type Config } from "./config.js";
import {
  discoverJourneyFiles, formatJourneyError, loadJourneyFiles, resolveEntrypoints,
  type JourneyError, type RawJourney,
} from "./load.js";

export interface JourneyLoad {
  specs: JourneySpec[];
  raw: RawJourney[];
  errors: JourneyError[];
  skipped: string[];
  files: string[];
}

/** Journeys of a project, checked and bound to symbol ids. `files` limits the set; default is every journey file. */
export function loadJourneys(root: string, index: ProjectIndex, files?: string[]): JourneyLoad {
  const list = files ?? discoverJourneyFiles(root);
  const { journeys, errors, skipped } = loadJourneyFiles(root, list);
  const { resolved, errors: rerrors } = resolveEntrypoints(journeys, index);
  const specs: JourneySpec[] = resolved.map(({ journey: j, entrypoints }) => ({
    id: j.id,
    ...(j.criticality !== undefined ? { criticality: j.criticality } : {}),
    ...(j.criticalityAt !== undefined ? { criticalityAt: j.criticalityAt } : {}),
    steps: j.steps.map((s) => ({ name: s.name, entrypoint: entrypoints.get(s.name)!, entrypointAt: s.entrypointAt, nameAt: s.nameAt })),
  }));
  const all = [...errors, ...rerrors].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : (a.line ?? 0) - (b.line ?? 0) || (a.col ?? 0) - (b.col ?? 0)));
  return { specs, raw: journeys, errors: all, skipped, files: list };
}

export interface ValidateResult { ok: boolean; lines: string[]; errors: JourneyError[]; config: Config }

/** `journey validate`: structure checks, then entrypoint resolution against the current working tree. */
export function validateJourneys(root: string, fileArgs: string[], cwd: string = root): ValidateResult {
  const config = loadConfig(root);
  for (const a of fileArgs) {
    const p = isAbsolute(a) ? a : resolve(cwd, a);
    if (!existsSync(p) || !statSync(p).isFile()) throw new AnalysisError("USAGE", `${a} is not a readable journey file`, "pass the path of a .yml journey file, or no argument to check every file under .impactgraph/journeys");
  }
  const files = fileArgs.length === 0 ? undefined : fileArgs.map((f) => relativeToRoot(root, isAbsolute(f) ? f : resolve(cwd, f)));
  const project = loadProject({ root, tsconfig: config.tsconfig, testPatterns: config.testPatterns });
  const index = buildIndex(project);
  const r = loadJourneys(root, index, files);
  const lines = [
    ...r.skipped.map((f) => `note: ${f} contains only comments and declares no journey`),
    ...r.errors.map(formatJourneyError),
  ];
  if (r.errors.length === 0) lines.push(`${r.raw.length} journey file${r.raw.length === 1 ? "" : "s"} valid`);
  return { ok: r.errors.length === 0, lines, errors: r.errors, config };
}
