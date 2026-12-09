import ts from "typescript";
import { relative, isAbsolute, join } from "node:path";
import { cmp, edgeId, sortEvidence, TOOL_VERSION, type Evidence, type Graph, type GraphEdge, type GraphNode, type Provenance } from "../graph/model.js";
import { toPosix } from "../util/text.js";
import type { LoadedProject } from "./program.js";
import type { ProjectIndex } from "./symbols.js";

const provenance = (method: string): Provenance => ({ provider: "test-detection", providerVersion: TOOL_VERSION, method });

export const testNodeId = (path: string): string => `test:${path}`;

const MOCK_OBJECTS = new Set(["jest", "vi"]);
const MOCK_METHODS = new Set(["mock", "doMock"]);

/** Project files that a test file replaces with a mock: `jest.mock("./x")`, `vi.mock("./x")`, `mock.module("./x")`. */
function mockedFiles(project: LoadedProject, sf: ts.SourceFile): string[] {
  const projectFiles = new Set(project.files.map((f) => f.path));
  const out = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)) {
      const obj = n.expression.expression.text;
      const name = n.expression.name.text;
      const isMock = (MOCK_OBJECTS.has(obj) && MOCK_METHODS.has(name)) || (obj === "mock" && name === "module");
      const arg = n.arguments[0];
      if (isMock && arg && ts.isStringLiteralLike(arg)) {
        const r = ts.resolveModuleName(arg.text, sf.fileName, project.program.getCompilerOptions(), ts.sys).resolvedModule;
        if (r) {
          const abs = r.resolvedFileName;
          const rel = toPosix(relative(project.root, isAbsolute(abs) ? abs : join(project.root, abs)));
          if (projectFiles.has(rel)) out.add(rel);
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return [...out].sort(cmp);
}

/**
 * Test detection (MVP_SPEC 3.2.3, 4.1, 5.1). A test is a project file matching the test patterns; its node id is
 * `test:<path>`. `tests` edges, stored test to symbol:
 *  - confirmed (or the call's own level) when the test file contains a resolved call to a non-test symbol;
 *  - potential, reason `import-only`, to the module and every symbol of an imported module the test file never calls into.
 * Returns a new graph; the input is unchanged.
 */
export function addTests(project: LoadedProject, index: ProjectIndex, graph: Graph): Graph {
  const testFiles = new Map(project.files.filter((f) => f.role === "test").map((f) => [f.path, f]));
  if (testFiles.size === 0) return graph;
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const edges = new Map(graph.edges.map((e) => [e.id, e]));

  for (const [path, pf] of testFiles) {
    const id = testNodeId(path);
    const node: GraphNode = { id, kind: "test", name: path, file: path, role: "test", provenance: provenance("test-file-pattern") };
    const mocks = mockedFiles(project, pf.sourceFile);
    if (mocks.length > 0) node.mocks = mocks;
    nodes.set(id, node);
  }

  const fileOf = (id: string): string | undefined => nodeById.get(id)?.file;
  const calledFiles = new Map<string, Set<string>>();
  const grouped = new Map<string, { test: string; to: string; edges: GraphEdge[] }>();
  for (const e of graph.edges) {
    if (e.type !== "calls") continue;
    const ff = fileOf(e.from);
    const tf = fileOf(e.to);
    if (ff === undefined || !testFiles.has(ff) || tf === undefined || testFiles.has(tf)) continue;
    const key = `${ff}\0${e.to}`;
    const g = grouped.get(key);
    if (g) g.edges.push(e); else grouped.set(key, { test: testNodeId(ff), to: e.to, edges: [e] });
    let s = calledFiles.get(ff);
    if (!s) { s = new Set(); calledFiles.set(ff, s); }
    s.add(tf);
  }
  const add = (from: string, to: string, confidence: GraphEdge["confidence"], reason: string, ev: Evidence[], method: string): void => {
    const evidence = sortEvidence(ev);
    const first = evidence[0]!;
    const id = edgeId("tests", from, to, first.file, first.range.start.line, first.range.start.col);
    edges.set(id, { id, type: "tests", from, to, confidence, reason, evidence, provenance: provenance(method) });
  };
  for (const g of [...grouped.values()].sort((a, b) => cmp(a.test + a.to, b.test + b.to))) {
    const first = [...g.edges].sort((a, b) => cmp(a.id, b.id))[0]!;
    add(g.test, g.to, first.confidence, first.confidence === "confirmed" ? "test-body-call" : first.reason,
      g.edges.flatMap((e) => e.evidence).map((e) => ({ ...e, kind: "test-body" as const })), "test-body-call");
  }

  for (const e of graph.edges) {
    if (e.type !== "imports") continue;
    const ff = fileOf(e.from);
    const target = e.to.startsWith("file:") ? e.to.slice(5) : undefined;
    if (ff === undefined || !testFiles.has(ff) || target === undefined || testFiles.has(target)) continue;
    if (calledFiles.get(ff)?.has(target)) continue;
    const fi = index.byFile.get(target);
    if (!fi) continue;
    for (const to of [fi.module.id, ...fi.symbols.map((s) => s.id)]) {
      add(testNodeId(ff), to, "potential", "import-only", e.evidence, "import-only");
    }
  }

  return {
    ...graph,
    nodes: [...nodes.values()].sort((a, b) => cmp(a.id, b.id)),
    edges: [...edges.values()].sort((a, b) => cmp(a.id, b.id)),
  };
}
