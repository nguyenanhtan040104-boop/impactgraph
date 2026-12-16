#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AnalysisError } from "../errors.js";
import { repoRoot } from "../git/refs.js";
import { initProject } from "../journey/init.js";
import { startMcpStdioServer } from "../mcp/server.js";
import { validateJourneys } from "../journey/validate.js";
import { explain } from "../report/explain.js";
import { DEFAULT_OUT, FAIL_LEVELS, findingsAtOrAbove, readGraphBeside, readReport, runAnalyze } from "../report/output.js";
import { renderHtml, renderText } from "../report/render.js";
import type { Level } from "../graph/model.js";

const pkgUrl = new URL("../../../package.json", import.meta.url);

export function version(): string {
  return (JSON.parse(readFileSync(fileURLToPath(pkgUrl), "utf8")) as { version: string }).version;
}

function bugsUrl(): string {
  const bugs = (JSON.parse(readFileSync(fileURLToPath(pkgUrl), "utf8")) as { bugs?: { url?: string } }).bugs;
  return bugs?.url ?? "the project issue tracker";
}

const USAGE = `impactgraph ${"{version}"}
usage:
  impactgraph --version
  impactgraph init [--dir <path>] [--auto]
  impactgraph journey validate [<file>...]
  impactgraph analyze --base <ref> [--head WORKTREE|HEAD|<sha>] [--out <dir>]
                      [--format text|json|html]... [--fail-on confirmed|strongly_supported|potential|unknown]
  impactgraph report [--from <report.json>] [--format text|html] [--out <file>]
  impactgraph explain <id> [--from <report.json>]
  impactgraph mcp
exit codes: 0 ok, 1 findings at or above --fail-on, 2 usage/config/journey error, 3 analysis or snapshot error,
            4 unexpected error (add --debug to any command to print the stack trace)`;

function usageError(message: string): number {
  console.error(`error[USAGE] ${message}`);
  return 2;
}

function runInit(args: string[]): number {
  let dir = process.cwd();
  let auto = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--dir") {
      const v = args[++i];
      if (v === undefined) return usageError("--dir needs a path");
      dir = resolve(v);
    } else if (args[i] === "--auto") {
      auto = true;
    } else return usageError(`unknown option "${args[i]}" for init`);
  }
  const r = initProject(dir, { auto });
  for (const f of r.created) console.log(`created ${f}`);
  for (const f of r.skipped) console.log(`skipped ${f} (already exists)`);
  if (auto) {
    console.log(`discovered ${r.discoveredJourneys ?? 0} journey(s), ${r.discoveredSteps ?? 0} step(s)` + (r.detectedAdapters?.length ? `; adapters: ${r.detectedAdapters.join(", ")}` : ""));
  }
  return 0;
}

function runValidate(args: string[]): number {
  for (const a of args) if (a.startsWith("--")) return usageError(`unknown option "${a}" for journey validate`);
  const root = repoRoot(process.cwd());
  const r = validateJourneys(root, args, process.cwd());
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  return r.ok ? 0 : 2;
}

interface Opts { flags: Map<string, string[]>; positional: string[] }

/** Minimal parser: `--name value` options (repeatable), everything else positional. Unknown names are usage errors. */
function parseArgs(args: string[], allowed: string[]): Opts | string {
  const flags = new Map<string, string[]>();
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (!a.startsWith("--")) { positional.push(a); continue; }
    if (!allowed.includes(a)) return `unknown option "${a}"`;
    const v = args[++i];
    if (v === undefined || v.startsWith("--")) return `${a} needs a value`;
    flags.set(a, [...(flags.get(a) ?? []), v]);
  }
  return { flags, positional };
}

const one = (o: Opts, k: string): string | undefined => o.flags.get(k)?.at(-1);

function runAnalyzeCmd(args: string[]): number {
  const o = parseArgs(args, ["--base", "--head", "--out", "--format", "--fail-on"]);
  if (typeof o === "string") return usageError(o + " for analyze");
  if (o.positional.length > 0) return usageError(`unexpected argument "${o.positional[0]}" for analyze`);
  const base = one(o, "--base");
  if (base === undefined) return usageError("analyze needs --base <ref>");
  const formats = o.flags.get("--format") ?? ["text"];
  for (const f of formats) if (!["text", "json", "html"].includes(f)) return usageError(`--format must be text, json or html, got "${f}"`);
  const failOn = one(o, "--fail-on");
  if (failOn !== undefined && !FAIL_LEVELS.includes(failOn as Level)) return usageError(`--fail-on must be one of ${FAIL_LEVELS.join(", ")}, got "${failOn}"`);
  const root = repoRoot(process.cwd());
  const head = one(o, "--head");
  const out = one(o, "--out");
  const { report, outDir } = runAnalyze(root, { cwd: process.cwd(), baseRef: base, ...(head !== undefined ? { head } : {}), ...(out !== undefined ? { out } : {}) });
  for (const f of [...new Set(formats)]) {
    if (f === "text") process.stdout.write(renderText(report));
    else if (f === "json") process.stdout.write(readFileSync(resolve(outDir, "report.json"), "utf8"));
    else process.stdout.write(renderHtml(report));
  }
  if (failOn !== undefined) {
    const n = findingsAtOrAbove(report, failOn as Level);
    if (n > 0) {
      console.error(`${n} journey impact${n === 1 ? "" : "s"} at or above ${failOn}`);
      return 1;
    }
  }
  return 0;
}

function runReport(args: string[]): number {
  const o = parseArgs(args, ["--from", "--format", "--out"]);
  if (typeof o === "string") return usageError(o + " for report");
  if (o.positional.length > 0) return usageError(`unexpected argument "${o.positional[0]}" for report`);
  const format = one(o, "--format") ?? "text";
  if (format !== "text" && format !== "html") return usageError(`--format must be text or html, got "${format}"`);
  const report = readReport(resolve(one(o, "--from") ?? DEFAULT_OUT + "/report.json"));
  const body = format === "html" ? renderHtml(report) : renderText(report);
  const out = one(o, "--out");
  if (out === undefined) process.stdout.write(body);
  else {
    try { writeFileSync(resolve(out), body); } catch (e) {
      throw new AnalysisError("USAGE", `cannot write ${resolve(out)}: ${(e as NodeJS.ErrnoException).code ?? String(e)}`, "choose another file with --out");
    }
  }
  return 0;
}

function runExplain(args: string[]): number {
  const o = parseArgs(args, ["--from"]);
  if (typeof o === "string") return usageError(o + " for explain");
  if (o.positional.length !== 1) return usageError("explain needs exactly one id");
  const from = resolve(one(o, "--from") ?? DEFAULT_OUT + "/report.json");
  const report = readReport(from);
  process.stdout.write(explain(o.positional[0]!, report, readGraphBeside(from, report)));
  return 0;
}

export function main(allArgs: string[]): number {
  const debug = allArgs.includes("--debug");
  const argv = allArgs.filter((a) => a !== "--debug");
  const first = argv[0];
  try {
    if (first === "--version" || first === "-v") {
      console.log(version());
      return 0;
    }
    if (first === undefined || first === "--help" || first === "-h") {
      console.log(USAGE.replace("{version}", version()));
      return first === undefined ? 2 : 0;
    }
    if (first === "init") return runInit(argv.slice(1));
    if (first === "journey") {
      if (argv[1] === "validate") return runValidate(argv.slice(2));
      return usageError(`unknown journey command "${argv[1] ?? ""}"; expected "validate"`);
    }
    if (first === "analyze") return runAnalyzeCmd(argv.slice(1));
    if (first === "report") return runReport(argv.slice(1));
    if (first === "explain") return runExplain(argv.slice(1));
    if (first === "mcp") {
      if (argv.length > 1) return usageError(`unexpected argument "${argv[1]}" for mcp`);
      startMcpStdioServer();
      return 0;
    }
    return usageError(`unknown command "${first}"`);
  } catch (e) {
    if (e instanceof AnalysisError) {
      console.error(`error[${e.code}] ${e.message}` + (e.hint ? `\n  hint: ${e.hint}` : ""));
      return e.exitCode;
    }
    // Not an error ImpactGraph expected: report it in one line and exit 4, never as an uncaught exception (whose exit
    // code 1 would read as "findings" to a CI job). `--debug` adds the stack trace.
    const err = e instanceof Error ? e : new Error(String(e));
    console.error(`error[INTERNAL] unexpected error: ${err.message}\n  hint: if this looks like a bug in ImpactGraph, re-run with --debug and report it at ${bugsUrl()}`);
    if (debug && err.stack !== undefined) console.error(err.stack);
    return 4;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
