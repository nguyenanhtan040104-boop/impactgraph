import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { AnalysisError } from "../errors.js";
import { KNOWN_ADAPTERS, type AdapterName } from "../adapters/types.js";
import { DEFAULT_TEST_PATTERNS } from "../ts/program.js";
import { DEFAULT_COMPLETENESS_LIMIT } from "../impact/completeness.js";

export const CONFIG_PATH = ".impactgraph/config.yml";

export interface Config {
  tsconfig: string;
  testPatterns: string[];
  maxDepth: number;
  completenessMaxSymbols: number;
  /** Opt-in built-in framework adapters (default empty; v0.2+). */
  adapters: AdapterName[];
}

/** `maxDepth` is a placeholder until the first benchmark (MVP_SPEC 6); 12 is the documented example value. */
export const DEFAULT_MAX_DEPTH = 12;

export function defaultConfig(): Config {
  return { tsconfig: "tsconfig.json", testPatterns: [...DEFAULT_TEST_PATTERNS], maxDepth: DEFAULT_MAX_DEPTH, completenessMaxSymbols: DEFAULT_COMPLETENESS_LIMIT, adapters: [] };
}

const bad = (msg: string, hint?: string): never => { throw new AnalysisError("CONFIG", `${CONFIG_PATH}: ${msg}`, hint); };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Read `.impactgraph/config.yml`. Absent file gives defaults. Unknown fields are errors, as in journey files. */
export function loadConfig(root: string): Config {
  const cfg = defaultConfig();
  const p = join(root, CONFIG_PATH);
  if (!existsSync(p)) return cfg;
  let raw: unknown;
  try { raw = parse(readFileSync(p, "utf8")); } catch (e) { return bad(`not valid YAML: ${e instanceof Error ? e.message.split("\n")[0] : String(e)}`); }
  if (raw === null || raw === undefined) return cfg;
  if (!isObj(raw)) return bad("must be a mapping");
  for (const k of Object.keys(raw)) if (!["version", "tsconfig", "tests", "analysis", "adapters"].includes(k)) bad(`unknown field "${k}"`, "allowed: version, tsconfig, tests, analysis, adapters");
  if (raw["version"] !== 1) bad("`version` must be 1");
  if (raw["tsconfig"] !== undefined) {
    if (typeof raw["tsconfig"] !== "string" || raw["tsconfig"] === "") bad("`tsconfig` must be a path");
    cfg.tsconfig = raw["tsconfig"] as string;
  }
  const tests = raw["tests"];
  if (tests !== undefined) {
    if (!isObj(tests)) bad("`tests` must be a mapping");
    const t = tests as Record<string, unknown>;
    for (const k of Object.keys(t)) if (k !== "include") bad(`unknown field "tests.${k}"`);
    if (t["include"] !== undefined) {
      if (!Array.isArray(t["include"]) || t["include"].some((x) => typeof x !== "string") || t["include"].length === 0) bad("`tests.include` must be a non-empty list of glob patterns");
      cfg.testPatterns = t["include"] as string[];
    }
  }
  const an = raw["analysis"];
  if (an !== undefined) {
    if (!isObj(an)) bad("`analysis` must be a mapping");
    const a = an as Record<string, unknown>;
    for (const k of Object.keys(a)) if (!["maxDepth", "completenessMaxSymbols"].includes(k)) bad(`unknown field "analysis.${k}"`, "allowed: maxDepth, completenessMaxSymbols");
    for (const [k, target] of [["maxDepth", "maxDepth"], ["completenessMaxSymbols", "completenessMaxSymbols"]] as const) {
      if (a[k] === undefined) continue;
      const v = a[k];
      if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1) bad(`\`analysis.${k}\` must be a positive integer`);
      cfg[target] = v as number;
    }
  }
  const adapters = raw["adapters"];
  if (adapters !== undefined) {
    if (!Array.isArray(adapters) || adapters.some((x) => typeof x !== "string")) bad("`adapters` must be a list of adapter names");
    const seen = new Set<AdapterName>();
    for (const name of adapters as string[]) {
      if (!(KNOWN_ADAPTERS as readonly string[]).includes(name)) bad(`unknown adapter "${name}"`, `allowed: ${KNOWN_ADAPTERS.join(", ")}`);
      seen.add(name as AdapterName);
    }
    cfg.adapters = [...seen];
  }
  return cfg;
}
