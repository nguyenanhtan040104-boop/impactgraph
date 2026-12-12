// Reads the result of the hook-boundary probe (PROTOCOL_hook_boundary_and_borrow.md, Part A1). No ImpactGraph import. Writes a new file only.
// Usage: node hook-probe-read.mjs --coverage-dir DIR --meta meta.jsonl --out table.json
// For every entry of meta.jsonl (phase, name, files written by coverage-hook.mjs) it reads the raw V8 coverage JSON of each file, finds the
// script whose URL ends with probe-markers.mjs, and lists the marker functions (names M1..M9, MT0..MT2) whose call count is above zero.
// Output: for each marker, the list of "phase|name" labels in which it was called (the order of the labels is the order of the meta file).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { args, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["coverage-dir", "meta", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const entries = readFileSync(a.meta, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
const markerRe = /^(M[1-9]|MT[0-2])$/;
const rows = [];
const byMarker = {};
for (const e of entries) {
  const called = new Set();
  for (const f of e.files) {
    const doc = JSON.parse(readFileSync(join(a["coverage-dir"], f), "utf8"));
    for (const s of doc.result ?? []) {
      if (!String(s.url).replace(/\\/g, "/").endsWith("probe-markers.mjs")) continue;
      for (const fn of s.functions ?? []) {
        if (markerRe.test(fn.functionName) && (fn.ranges?.[0]?.count ?? 0) > 0) called.add(fn.functionName);
      }
    }
  }
  rows.push({ seq: e.seq, phase: e.phase, name: e.name, called: [...called].sort() });
  for (const m of called) (byMarker[m] ??= []).push(`${e.phase}|${e.name}`);
}
const order = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "MT0", "MT1", "MT2"];
const markers = Object.fromEntries(order.map((m) => [m, byMarker[m] ?? []]));
writeNew(a.out, JSON.stringify({ note: "Marker to phase labels, from raw V8 coverage; a marker with an empty list was not called in any recorded phase.", rows, markers }, null, 2));
console.log(JSON.stringify(markers));
