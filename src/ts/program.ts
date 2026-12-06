import { existsSync } from "node:fs";
import { dirname, join, relative, isAbsolute } from "node:path";
import ts from "typescript";
import { AnalysisError } from "../errors.js";
import { toPosix } from "../util/text.js";
import { globToRegExp, matchesAny } from "./glob.js";

export const DEFAULT_TEST_PATTERNS = [
  "**/*.test.ts", "**/*.spec.ts", "**/*.test.tsx", "**/*.spec.tsx",
  "**/__tests__/**/*.ts", "**/__tests__/**/*.tsx",
];

export interface ProjectFile {
  /** Repo-relative POSIX path. */
  path: string;
  role: "source" | "test";
  sourceFile: ts.SourceFile;
}

export interface LoadedProject {
  root: string;
  tsconfig: string;
  typescriptVersion: string;
  program: ts.Program;
  checker: ts.TypeChecker;
  files: ProjectFile[];
}

export interface LoadOptions {
  /** Repository root. Paths in all outputs are relative to it. */
  root: string;
  /** tsconfig path relative to root. Exactly one tsconfig per analysis. */
  tsconfig?: string;
  testPatterns?: string[];
}

function fmt(d: ts.Diagnostic): string {
  return ts.flattenDiagnosticMessageText(d.messageText, "\n");
}

export function loadProject(opts: LoadOptions): LoadedProject {
  const root = opts.root;
  const tsconfigRel = opts.tsconfig ?? "tsconfig.json";
  const configPath = join(root, tsconfigRel);
  if (!existsSync(configPath)) {
    throw new AnalysisError("TSCONFIG", `tsconfig not found: ${tsconfigRel}`,
      "create one, or set `tsconfig:` in .impactgraph/config.yml (one tsconfig per analysis)");
  }
  // The TypeScript API asserts forward-slash paths when it attaches diagnostics (it throws on Windows otherwise).
  const tsPath = toPosix(configPath);
  let parsed: ts.ParsedCommandLine;
  try {
    const read = ts.readConfigFile(tsPath, ts.sys.readFile);
    if (read.error) throw new AnalysisError("TSCONFIG", `cannot read ${tsconfigRel}: ${fmt(read.error)}`);
    parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, toPosix(dirname(configPath)), undefined, tsPath);
  } catch (e) {
    if (e instanceof AnalysisError) throw e;
    throw new AnalysisError("TSCONFIG", `cannot parse ${tsconfigRel}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (parsed.errors.length > 0) {
    throw new AnalysisError("TSCONFIG", `invalid ${tsconfigRel}: ${parsed.errors.map(fmt).join("; ")}`);
  }
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  const testRes = (opts.testPatterns ?? DEFAULT_TEST_PATTERNS).map(globToRegExp);

  const files: ProjectFile[] = [];
  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile) continue;
    if (program.isSourceFileDefaultLibrary(sf) || program.isSourceFileFromExternalLibrary(sf)) continue;
    const rel = toPosix(relative(root, isAbsolute(sf.fileName) ? sf.fileName : join(root, sf.fileName)));
    if (rel.startsWith("..") || rel.split("/").includes("node_modules")) continue;
    files.push({ path: rel, role: matchesAny(rel, testRes) ? "test" : "source", sourceFile: sf });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { root, tsconfig: tsconfigRel, typescriptVersion: ts.version, program, checker: program.getTypeChecker(), files };
}
