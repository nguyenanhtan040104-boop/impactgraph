// Hop-distance REPORT (scope lock 6.4: reported separately, plays no part in selection or pass/fail). NOT RUN.
// METHOD ACCEPTED BY THE OWNER 2026-12-10 (U22): shortest path length, in resolved direct calls, from a step entrypoint to the
// function that contains the selected must-reach symbol, over the call edges that pools.mjs wrote to call-edges.json (calls the TypeScript
// checker resolved to an in-scope function-like declaration; dispatch through interfaces, abstract members, any-typed receivers and
// strategy or event-bus subscription is NOT crossed). null therefore means "no path over resolved direct calls", not "unreachable".
// Independent of ImpactGraph.
// Usage: node hop-distance.mjs --edges call-edges.json --selected sel-J1-S1.json,sel-J1-S2a.json,... --out hop-distance.json
// Each selected file is a draw.mjs output with purpose "must-reach" and label = step id (e.g. J1-S1).
import { args, readJson, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["edges", "selected", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const g = readJson(a.edges);
const byId = new Map(g.functions.map((f) => [f.id, f]));
const rows = [];
for (const p of String(a.selected).split(",")) {
  const d = readJson(p);
  if (d.purpose !== "must-reach") throw new Error(`${p}: purpose is ${d.purpose}, expected must-reach`);
  const step = d.label;
  if (!step || !g.entrypoints[step]) throw new Error(`${p}: label ${step} is not an entrypoint step`);
  // BFS from the step entrypoint(s)
  const dist = new Map(); const queue = [];
  for (const id of g.entrypoints[step]) { dist.set(id, 0); queue.push(id); }
  for (let i = 0; i < queue.length; i++) {
    const f = byId.get(queue[i]);
    for (const c of f.callees) if (!dist.has(c)) { dist.set(c, dist.get(queue[i]) + 1); queue.push(c); }
  }
  for (const s of d.selected) {
    const at = s.symbol.lastIndexOf("@");
    const name = s.symbol.slice(0, at).split(".").pop(); const line = Number(s.symbol.slice(at + 1));
    // Matching: by position first (the mapped line lies in the function's head), preferring an equal name; getter and setter prefixes are
    // dropped; a constructor matches the class name; with several position matches and no name match the symbol is reported as ambiguous.
    const bare = name.replace(/^(get|set|async|static) /, "");
    const atLine = g.functions.filter((f) => f.file === s.file && line >= f.start && line <= f.bodyStart);
    let hit = atLine.find((f) => f.name === bare) ?? (atLine.find((f) => f.name === "constructor" && bare !== "") ?? null);
    let matchedBy = hit ? "name-and-position" : null;
    if (!hit && atLine.length === 1) { hit = atLine[0]; matchedBy = "position-only"; }
    const ambiguous = !hit && atLine.length > 1;
    rows.push({ step, file: s.file, symbol: s.symbol, found: !!hit, matchedBy, ambiguous, hopsFromEntrypoint: hit && dist.has(hit.id) ? dist.get(hit.id) : null, unresolvedCallsInCallerChainNote: "calls through interfaces or dispatch are not crossed" });
  }
}
writeNew(a.out, JSON.stringify({ note: "Reported separately; not used for selection or pass/fail (U6). Method accepted by the owner as U22.", rows }, null, 2));
console.log(JSON.stringify({ rows: rows.length, withPath: rows.filter((r) => r.hopsFromEntrypoint !== null).length }));
