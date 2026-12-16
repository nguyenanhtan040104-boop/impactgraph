// Seeded, deterministic draw (scope lock 7.2). Usage:
//   node draw.mjs --candidates cand.json --seed N --k K --mode gate|exploratory --purpose must-reach|change-draw|review-sample --out out.json [--label text]
// cand.json: array of {file, symbol, ...}. The candidate list hash and the algorithm text are written BEFORE the selection in the output,
// and the output file is never overwritten. In gate mode the seed must be the reserved one for the purpose; in exploratory mode it must
// NOT be a reserved gate seed (scope lock 8.4, U21, S13). NOT RUN: written for the DRAFT lock.
import { readFileSync } from "node:fs";
import { ALGORITHM_TEXT, BURNED_GATE_SEEDS, DRAW_PURPOSES, RESERVED_GATE_SEEDS, REVIEW_SAMPLE_K, args, readUDecision, mulberry32, partialShuffle, readJson, sha256, sortCandidates, writeNew } from "./lib.mjs";

const a = args();
for (const need of ["candidates", "seed", "k", "mode", "purpose", "out"]) if (a[need] === undefined) throw new Error(`missing --${need}`);
const seed = Number(a.seed), k = Number(a.k);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error("seed must be an unsigned 32-bit integer");
if (!Number.isSafeInteger(k) || k < 1) throw new Error("k must be a positive integer");
if (!["gate", "exploratory"].includes(a.mode)) throw new Error("mode must be gate or exploratory");
if (!DRAW_PURPOSES.includes(a.purpose)) throw new Error("purpose must be must-reach, change-draw or review-sample (I3a and I3b are sampled inside the converter)");
const reserved = [...Object.values(RESERVED_GATE_SEEDS), ...BURNED_GATE_SEEDS];
if (a.mode === "gate" && seed !== RESERVED_GATE_SEEDS[a.purpose]) throw new Error(`gate mode requires seed ${RESERVED_GATE_SEEDS[a.purpose]} for ${a.purpose}`);
if (a.mode === "exploratory" && reserved.includes(seed)) throw new Error("exploratory mode must not use a reserved gate seed");

// Mandatory stop (lock 6.6, DECISIONS row dy): the gate must-reach draw needs the owner's DECISIONS row on the cap of u, which names the locked u report, and a
// candidate summary written by must-reach.mjs in gate mode under that same row. A cap is refused here as in must-reach.mjs (its application to two roots is not scripted).
let uDecision = null;
if (a.purpose === "must-reach" && a.mode === "gate") {
  uDecision = readUDecision({ reportPath: a["u-report"], decisionsPath: a.decisions, rowId: a["u-decision-row"] });
  if (uDecision.cap !== null) throw new Error(`STOP (6.3b point 3): row ${uDecision.rowId} sets a cap; its application to the two roots is not scripted yet`);
  if (typeof a["must-reach-summary"] !== "string") throw new Error("STOP (6.6): the gate must-reach draw needs --must-reach-summary (written by must-reach.mjs in gate mode)");
  const ud = JSON.parse(readFileSync(a["must-reach-summary"], "utf8")).uDecision;
  if (!ud || ud.rowSha256 !== uDecision.rowSha256 || ud.reportSha256 !== uDecision.reportSha256) throw new Error("STOP (6.6): the candidate summary was not written under this u decision row and u report");
}
if (a.purpose === "review-sample" && a.mode === "gate" && k !== REVIEW_SAMPLE_K) throw new Error(`the review sample is exactly ${REVIEW_SAMPLE_K} pairs`);
const sorted = sortCandidates(readJson(a.candidates));
// Lock 7.2 (DECISIONS row dt): fewer than 20 pairs stops the review sample; it is never reduced and still called a 20-pair check.
if (a.purpose === "review-sample" && a.mode === "gate" && sorted.length < REVIEW_SAMPLE_K) throw new Error(`STOP: ${sorted.length} pairs, fewer than ${REVIEW_SAMPLE_K}; the sample is not sufficient`);
for (const c of sorted) if (typeof c.file !== "string" || typeof c.symbol !== "string") throw new Error("every candidate needs string file and symbol");
const candidatesSha256 = sha256(JSON.stringify(sorted));
const selected = partialShuffle(sorted, k, mulberry32(seed));
const result = {
  note: a.mode === "exploratory" ? "EXPLORATORY: not gate evidence (scope lock 8.4, S13)" : "GATE draw",
  mode: a.mode, purpose: a.purpose, label: a.label ?? null, seed, k,
  ...(uDecision ? { uDecision: { rowId: uDecision.rowId, rowSha256: uDecision.rowSha256, reportSha256: uDecision.reportSha256, cap: null, headCommit: uDecision.headCommit } } : {}),
  algorithm: ALGORITHM_TEXT, candidateCount: sorted.length, candidatesSha256,
  requestedMoreThanAvailable: k > sorted.length, // pools are never padded (S7)
  selected, selectedSha256: sha256(JSON.stringify(selected)),
};
writeNew(a.out, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ out: a.out, candidateCount: sorted.length, selected: selected.length, candidatesSha256 }));
