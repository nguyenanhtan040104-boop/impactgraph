#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AnalysisError } from "../errors.js";
import { repoRoot } from "../git/refs.js";
import { initProject } from "../journey/init.js";
import { validateJourneys } from "../journey/validate.js";

const pkgUrl = new URL("../../../package.json", import.meta.url);

export function version(): string {
  return (JSON.parse(readFileSync(fileURLToPath(pkgUrl), "utf8")) as { version: string }).version;
}

const USAGE = `impactgraph ${"{version}"}
usage:
  impactgraph --version
  impactgraph init [--dir <path>]
  impactgraph journey validate [<file>...]
(analyze, report and explain arrive in milestone M7)`;

function usageError(message: string): number {
  console.error(`error[USAGE] ${message}`);
  return 2;
}

function runInit(args: string[]): number {
  let dir = process.cwd();
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--dir") {
      const v = args[++i];
      if (v === undefined) return usageError("--dir needs a path");
      dir = resolve(v);
    } else return usageError(`unknown option "${args[i]}" for init`);
  }
  const r = initProject(dir);
  for (const f of r.created) console.log(`created ${f}`);
  for (const f of r.skipped) console.log(`skipped ${f} (already exists)`);
  return 0;
}

function runValidate(args: string[]): number {
  for (const a of args) if (a.startsWith("--")) return usageError(`unknown option "${a}" for journey validate`);
  const root = repoRoot(process.cwd());
  const r = validateJourneys(root, args, process.cwd());
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  return r.ok ? 0 : 2;
}

export function main(argv: string[]): number {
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
    return usageError(`unknown command "${first}". Not implemented yet: analyze, report, explain (milestone M7).`);
  } catch (e) {
    if (e instanceof AnalysisError) {
      console.error(`error[${e.code}] ${e.message}` + (e.hint ? `\n  hint: ${e.hint}` : ""));
      return e.exitCode;
    }
    throw e;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
