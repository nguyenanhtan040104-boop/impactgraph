import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LineCounter, parseDocument, isMap, isScalar, isSeq, type Node as YNode, type YAMLMap } from "yaml";
import type { DeclaredAt } from "../graph/journeys.js";
import { closestMatches, editDistance } from "../util/closest.js";
import type { ProjectIndex } from "../ts/symbols.js";

export type JourneyErrorCode = "J001" | "J002" | "J003" | "J004" | "J005" | "J006" | "J007" | "J008" | "J009";

export interface JourneyError {
  code: JourneyErrorCode;
  file: string;
  /** 1-based; absent only when nothing in the file can be pointed at. */
  line?: number;
  col?: number;
  message: string;
  hint?: string;
}

/** The `error[CODE] file:line: message` form of MVP_SPEC 7, with the hint on a following line. */
export function formatJourneyError(e: JourneyError): string {
  const at = e.line !== undefined ? `${e.file}:${e.line}` : e.file;
  return `error[${e.code}] ${at}: ${e.message}` + (e.hint ? `\n  hint: ${e.hint}` : "");
}

export interface RawStep {
  name: string;
  entrypoint: string;
  file?: string;
  nameAt: DeclaredAt;
  entrypointAt: DeclaredAt;
  fileAt?: DeclaredAt;
}

export interface RawJourney {
  /** Repo-relative POSIX path of the journey file. */
  path: string;
  id: string;
  description?: string;
  criticality?: string;
  criticalityAt?: DeclaredAt;
  steps: RawStep[];
}

export const JOURNEY_DIR = ".impactgraph/journeys";
export const NAME_RE = /^[a-z][a-z0-9_]*$/;
export const CRITICALITIES = ["high", "medium", "low"];
const TOP_FIELDS = ["version", "journey", "description", "criticality", "steps"];
const STEP_FIELDS = ["name", "entrypoint", "file"];

/** Journey files under `.impactgraph/journeys`, repo-relative, sorted. Missing directory means none. */
export function discoverJourneyFiles(root: string): string[] {
  const dir = join(root, JOURNEY_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && /\.(ya?ml|json)$/i.test(d.name))
    .map((d) => `${JOURNEY_DIR}/${d.name}`)
    .sort();
}

/**
 * Parse and check one journey file's own structure (J001 to J006). Entrypoint resolution is a separate step
 * (`resolveJourneys`), because it needs the symbol index. YAML and JSON go through the same parser; JSON is
 * valid YAML 1.2, so line and column reporting is identical.
 */
export function parseJourneyFile(path: string, text: string): { journey?: RawJourney; errors: JourneyError[]; skipped?: boolean } {
  const errors: JourneyError[] = [];
  const lc = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lc, prettyErrors: false, uniqueKeys: true });
  const err = (code: JourneyErrorCode, at: { line: number; col: number } | undefined, message: string, hint?: string): void => {
    errors.push({ code, file: path, ...(at ? { line: at.line, col: at.col } : {}), message, ...(hint ? { hint } : {}) });
  };
  const pos = (n: YNode | null | undefined): { line: number; col: number } | undefined => {
    const r = n?.range;
    return r ? lc.linePos(r[0]) : undefined;
  };
  const declared = (n: YNode): DeclaredAt => {
    const r = n.range!;
    const p = lc.linePos(r[0]);
    return { file: path, line: p.line, col: p.col, text: text.slice(r[0], r[1]) };
  };

  if (doc.errors.length > 0) {
    const e = doc.errors[0]!;
    const p = e.pos?.[0] !== undefined ? lc.linePos(e.pos[0]) : undefined;
    err("J001", p, `not valid YAML or JSON: ${e.message.split("\n")[0]}`, "fix the syntax at the reported position");
    return { errors };
  }
  const top = doc.contents;
  // A file with only comments (the generated example) declares nothing: it is skipped, not an error.
  if (top === null && text.trim() !== "") return { errors, skipped: true };
  if (!isMap(top)) {
    err("J004", pos(top as YNode | null) ?? { line: 1, col: 1 }, "the file must be a mapping with `version`, `journey` and `steps`");
    return { errors };
  }

  const keyText = (k: unknown): string => (isScalar(k) ? String(k.value) : "");
  const unknown = (m: YAMLMap, allowed: string[], where: string): void => {
    for (const pair of m.items) {
      const k = keyText(pair.key);
      if (!allowed.includes(k)) {
        const near = closestMatches(k, allowed, 1)[0];
        err("J003", pos(pair.key as YNode), `unknown field "${k}" in ${where}`, near ? `did you mean "${near}"?` : `allowed fields: ${allowed.join(", ")}`);
      }
    }
  };
  const get = (m: YAMLMap, key: string): { key: YNode; value: YNode | null } | undefined => {
    const pair = m.items.find((p) => keyText(p.key) === key);
    return pair ? { key: pair.key as YNode, value: pair.value as YNode | null } : undefined;
  };
  const strOf = (n: YNode | null | undefined): string | undefined => (isScalar(n) && typeof n.value === "string" ? n.value : undefined);

  unknown(top, TOP_FIELDS, "the journey file");

  const ver = get(top, "version");
  if (!ver || !isScalar(ver.value) || ver.value.value !== 1) {
    err("J002", ver ? pos(ver.value) ?? pos(ver.key) : { line: 1, col: 1 }, ver ? `unsupported version ${ver.value && isScalar(ver.value) ? JSON.stringify(ver.value.value) : "(not a number)"}` : "missing `version`", "use `version: 1`");
  }

  let id: string | undefined;
  const jn = get(top, "journey");
  const jname = strOf(jn?.value);
  if (!jn || jname === undefined || jname === "") {
    err("J004", jn ? pos(jn.value) ?? pos(jn.key) : { line: 1, col: 1 }, "missing or empty `journey`", "give the journey a name such as `journey: checkout`");
  } else if (!NAME_RE.test(jname)) {
    err("J006", pos(jn.value), `journey name "${jname}" does not match ^[a-z][a-z0-9_]*$`, "use lower-case letters, digits and underscores, starting with a letter");
  } else {
    id = jname;
  }

  const desc = get(top, "description");
  let description: string | undefined;
  if (desc) {
    description = strOf(desc.value);
    if (description === undefined) err("J004", pos(desc.value) ?? pos(desc.key), "`description` must be text");
  }

  let criticality: string | undefined;
  let criticalityAt: DeclaredAt | undefined;
  const cr = get(top, "criticality");
  if (cr) {
    const c = strOf(cr.value);
    if (c === undefined || !CRITICALITIES.includes(c)) {
      err("J006", pos(cr.value) ?? pos(cr.key), `invalid criticality ${cr.value && isScalar(cr.value) ? JSON.stringify(cr.value.value) : "(not text)"}`, `use one of: ${CRITICALITIES.join(", ")}, or leave it out`);
    } else {
      criticality = c;
      criticalityAt = declared(cr.value as YNode);
    }
  }

  const steps: RawStep[] = [];
  const st = get(top, "steps");
  if (!st || !isSeq(st.value) || st.value.items.length === 0) {
    err("J004", st ? pos(st.value) ?? pos(st.key) : { line: 1, col: 1 }, "missing or empty `steps`", "list at least one step with `name` and `entrypoint`");
  } else {
    const seen = new Map<string, number>();
    for (const item of st.value.items) {
      if (!isMap(item)) { err("J004", pos(item as YNode), "each step must be a mapping with `name` and `entrypoint`"); continue; }
      unknown(item, STEP_FIELDS, "a step");
      const n = get(item, "name");
      const e = get(item, "entrypoint");
      const f = get(item, "file");
      const nameStr = strOf(n?.value);
      const epStr = strOf(e?.value);
      let ok = true;
      if (!n || nameStr === undefined || nameStr === "") { err("J004", pos(item), "step is missing `name`"); ok = false; }
      if (!e || epStr === undefined || epStr === "") { err("J004", pos(item), "step is missing `entrypoint`"); ok = false; }
      let fileStr: string | undefined;
      if (f) {
        fileStr = strOf(f.value);
        if (fileStr === undefined || fileStr === "") { err("J004", pos(f.value) ?? pos(f.key), "`file` must be a non-empty path"); ok = false; }
      }
      if (!ok) continue;
      if (!NAME_RE.test(nameStr!)) {
        err("J006", pos(n!.value), `step name "${nameStr}" does not match ^[a-z][a-z0-9_]*$`, "use lower-case letters, digits and underscores, starting with a letter");
        continue;
      }
      const prev = seen.get(nameStr!);
      if (prev !== undefined) {
        err("J005", pos(n!.value), `duplicate step name "${nameStr}" (first used on line ${prev})`, "step names must be unique within a journey");
        continue;
      }
      seen.set(nameStr!, pos(n!.value)!.line);
      steps.push({
        name: nameStr!, entrypoint: epStr!, nameAt: declared(n!.value as YNode), entrypointAt: declared(e!.value as YNode),
        ...(fileStr !== undefined ? { file: fileStr, fileAt: declared(f!.value as YNode) } : {}),
      });
    }
  }

  if (errors.length > 0 || id === undefined) return { errors };
  return { journey: { path, id, ...(description !== undefined ? { description } : {}), ...(criticality !== undefined ? { criticality, criticalityAt: criticalityAt! } : {}), steps }, errors };
}

/** Parse every journey file; report duplicate journey names across files (J005). */
export function loadJourneyFiles(root: string, files: string[]): { journeys: RawJourney[]; errors: JourneyError[]; skipped: string[] } {
  const errors: JourneyError[] = [];
  const skipped: string[] = [];
  const journeys: RawJourney[] = [];
  const firstOf = new Map<string, string>();
  for (const f of files) {
    const text = readFileSync(join(root, f), "utf8");
    const r = parseJourneyFile(f, text);
    errors.push(...r.errors);
    if (r.skipped) skipped.push(f);
    if (!r.journey) continue;
    const prev = firstOf.get(r.journey.id);
    if (prev !== undefined) {
      const line = /^\s*journey\s*:/m.exec(text);
      const upTo = line ? text.slice(0, line.index).split("\n").length : 1;
      errors.push({ code: "J005", file: f, line: upTo, message: `duplicate journey name "${r.journey.id}" (already declared in ${prev})`, hint: "journey names must be unique across files" });
      continue;
    }
    firstOf.set(r.journey.id, f);
    journeys.push(r.journey);
  }
  return { journeys, errors, skipped };
}

/**
 * Resolve each step's entrypoint to a symbol id (J007, J008, J009). A step resolves only against symbols of the
 * analyzed project; modules are not entrypoints. `file`, when given, must name a project file that contains the symbol.
 */
export function resolveEntrypoints(
  journeys: RawJourney[], index: ProjectIndex,
): { resolved: { journey: RawJourney; entrypoints: Map<string, string> }[]; errors: JourneyError[] } {
  const errors: JourneyError[] = [];
  const byName = new Map<string, { id: string; file: string }[]>();
  for (const s of index.byId.values()) {
    if (s.kind === "module") continue;
    const l = byName.get(s.name);
    if (l) l.push({ id: s.id, file: s.file }); else byName.set(s.name, [{ id: s.id, file: s.file }]);
  }
  const resolved: { journey: RawJourney; entrypoints: Map<string, string> }[] = [];
  for (const j of journeys) {
    const entrypoints = new Map<string, string>();
    let bad = false;
    const fail = (e: JourneyError): void => { errors.push(e); bad = true; };
    for (const s of j.steps) {
      const at = (a: DeclaredAt) => ({ file: j.path, line: a.line, col: a.col });
      let cands = byName.get(s.entrypoint) ?? [];
      if (cands.length === 0) {
        const all = closestMatches(s.entrypoint, byName.keys(), 3);
        const best = all.length ? editDistance(s.entrypoint.toLowerCase(), all[0]!.toLowerCase()) : 0;
        const near = all.filter((n) => editDistance(s.entrypoint.toLowerCase(), n.toLowerCase()) <= best);
        fail({ code: "J007", ...at(s.entrypointAt), message: `entrypoint "${s.entrypoint}" not found.` + (near.length ? ` Did you mean ${near.map((n) => `"${n}"`).join(" or ")}?` : ""), hint: near.length ? undefined : "entrypoints are qualified names such as `Class.method` or a function name" });
        continue;
      }
      if (s.file !== undefined) {
        const fileKnown = index.byFile.has(s.file);
        if (!fileKnown) {
          const near = closestMatches(s.file, index.byFile.keys(), 1)[0];
          fail({ code: "J009", ...at(s.fileAt!), message: `file "${s.file}" is not part of the analyzed project`, hint: near ? `did you mean "${near}"?` : "paths are relative to the repository root" });
          continue;
        }
        const inFile = cands.filter((c) => c.file === s.file);
        if (inFile.length === 0) {
          const near = closestMatches(s.entrypoint, index.byFile.get(s.file)!.symbols.map((x) => x.name), 3);
          fail({ code: "J009", ...at(s.fileAt!), message: `file "${s.file}" contains no symbol "${s.entrypoint}"`, hint: near.length ? `symbols there with a similar name: ${near.join(", ")}` : "check the entrypoint name or the file" });
          continue;
        }
        cands = inFile;
      }
      if (cands.length === 0) {
        const near = closestMatches(s.entrypoint, byName.keys(), 3);
        fail({ code: "J007", ...at(s.entrypointAt), message: `entrypoint "${s.entrypoint}" not found.` + (near.length ? ` Did you mean ${near.map((n) => `"${n}"`).join(" or ")}?` : ""), hint: near.length ? undefined : "entrypoints are qualified names such as `Class.method` or a function name" });
        continue;
      }
      if (cands.length > 1) {
        fail({ code: "J008", ...at(s.entrypointAt), message: `entrypoint "${s.entrypoint}" matches ${cands.length} symbols (${cands.map((c) => c.file).sort().join(", ")})`, hint: s.file === undefined ? "add `file:` with one of those paths" : "`file:` does not disambiguate: the symbol is declared more than once in that file" });
        continue;
      }
      entrypoints.set(s.name, cands[0]!.id);
    }
    if (!bad) resolved.push({ journey: j, entrypoints });
  }
  return { resolved, errors };
}
