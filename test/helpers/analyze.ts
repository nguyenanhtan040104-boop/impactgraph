import type test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bindJourneys, buildFlow, buildIndex, extractGraph, loadProject, stepImpacts,
  type ExtractOptions, type Graph, type JourneySpec, type LoadedProject, type ProjectIndex, type StepImpact,
} from "../../src/index.js";

export const TSCONFIG = JSON.stringify({
  compilerOptions: { target: "ES2022", module: "NodeNext", moduleResolution: "NodeNext", lib: ["ES2022"], types: [], strict: true, noEmit: true, skipLibCheck: true },
  include: ["src/**/*.ts"],
}, null, 2);

/** Write files into a temporary project (with the standard tsconfig) and return its absolute root. */
export function materialize(t: test.TestContext, files: Record<string, string>): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "impactgraph-flow-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "tsconfig.json"), TSCONFIG);
  for (const [p, c] of Object.entries(files)) {
    const full = join(dir, p);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, c);
  }
  return dir;
}

export interface Analyzed { root: string; project: LoadedProject; index: ProjectIndex; graph: Graph }

/** Load and extract. Fixtures must type-check, so a typo cannot masquerade as an unresolved site. */
export function analyze(root: string, opts: ExtractOptions & { allowErrors?: boolean } = {}): Analyzed {
  const project = loadProject({ root });
  if (!opts.allowErrors) {
    const diags = [...project.program.getSyntacticDiagnostics(), ...project.program.getSemanticDiagnostics()]
      .filter((d) => d.file && !d.file.isDeclarationFile);
    assert.deepEqual(diags.map((d) => `${d.file?.fileName}: ${String(d.messageText)}`), [], "fixture must type-check");
  }
  const index = buildIndex(project);
  return { root, project, index, graph: extractGraph(project, index, opts) };
}

let atLine = 0;
export function journey(id: string, steps: Record<string, string>, criticality?: string): JourneySpec {
  const file = `.impactgraph/journeys/${id}.yml`;
  const mk = (text: string) => ({ file, line: ++atLine, col: 3, text });
  return {
    id, ...(criticality !== undefined ? { criticality } : {}),
    steps: Object.entries(steps).map(([name, entrypoint]) => ({ name, entrypoint, nameAt: mk(name), entrypointAt: mk(entrypoint) })),
  };
}

export function impacts(graph: Graph, journeys: JourneySpec[], changed: string[], maxDepth = 12): StepImpact[] {
  const bound = bindJourneys(graph, journeys);
  return stepImpacts(bound, buildFlow(bound), changed, maxDepth);
}

export const edgeType = (edgeId: string): string => edgeId.split(":")[1]!;
export const hopsOf = (i: StepImpact): string[] => (i.flow ?? []).map((f) => `${edgeType(f.edge)}:${f.direction}`);
