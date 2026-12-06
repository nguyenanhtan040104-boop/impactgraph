#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const pkgUrl = new URL("../../../package.json", import.meta.url);

export function version(): string {
  return (JSON.parse(readFileSync(fileURLToPath(pkgUrl), "utf8")) as { version: string }).version;
}

export function main(argv: string[]): number {
  const first = argv[0];
  if (first === "--version" || first === "-v") {
    console.log(version());
    return 0;
  }
  if (first === undefined || first === "--help" || first === "-h") {
    console.log("impactgraph " + version() + "\nusage: impactgraph --version\n(commands arrive in later milestones: init, analyze, journey validate, report, explain)");
    return first === undefined ? 2 : 0;
  }
  console.error(`error[USAGE] unknown command "${first}". Commands are not implemented yet (milestone M7).`);
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = main(process.argv.slice(2));
}
