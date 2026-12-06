# G1 validation report

**Status: NOT STARTED. No repository has been cloned, no benchmark has run, no numbers exist.**
**Recommendation: none yet. A GO, CONDITIONAL GO or NO-GO can only be written after the steps below.**

Implementation baseline: M3 at commit `4d73095` (114 tests, Windows only).

## 1. What is already fixed (not invented after seeing results)
The thresholds, definitions and sampling rules are those of IMPLEMENTATION_PLAN 4.1 (G1a) and 4.2
(G1b), unchanged. They are judgments made before any data and are still pending the owner's
ratification (DECISIONS P1). Amendments only through the threshold change policy (plan section 5),
before the first run.

G1a in one table (per repository, all must pass in both):

| ID | Metric | Pass |
|---|---|---|
| G1a-1 | R / N | at least 70% |
| G1a-2 | U(unresolved-symbol) / N | at most 5% |
| G1a-3 | (A + U) / N | at most 15% |
| G1a-4 | 100 seeded `calls` and `references` edges judged by a non-author | at least 98 correct, 0 fabricated |
| G1a-5 | 50 sampled H, A, U sites, reason code judged by a non-author | at least 90% accurate |

N = R + H + A + U over call and `new` sites in non-test, non-declaration source files; E (outside
the project) is reported as a count and excluded. G1b needs an application with journeys and V8
coverage ground truth (30 labeled changes) and is not attempted in this round.

## 2. Steps and their status

| Step | Status |
|---|---|
| Choose two repositories and record URL, commit, license, TypeScript version, tsconfig | Proposed in `bench/targets.md`; **awaiting owner approval** |
| Verify criteria on the pinned checkouts (file counts, tsconfig coverage, installable) | Not done |
| Counter harness: classify every call site as R, H, A, U(reason), E; seeded sample draw; blank review sheets with evidence excerpts | Not built (the extractor already counts call sites in `graph.json.stats.callSites`) |
| Run on both repositories, store raw `graph.json` and metrics | Not done |
| Independent review of the samples | **Needs named reviewers**; sheets will be prepared. Numbers filled in by the author are labeled author-labeled and do not count toward the gate |
| Journeys, labeled changes, expected impact recorded before running | Not done; needs a real application (none proposed) |
| Windows, Linux and macOS runs | Windows only (114 of 114). Linux and macOS require the owner to push the repository so the CI workflow runs; **not claimed** |

## 3. Reproducibility plan (to be filled in)
Each run records: tool commit, Node, npm and TypeScript versions, the repository commit, the exact
command, the `inputDigest` and `dependencyFingerprint` from the snapshot, and keeps the raw
`graph.json`. Seeds for the samples are fixed in `bench/targets.md` before the run.

## 4. Known limitations that will affect the readings
Module-level changes are noisy at potential; a member call on a receiver from a broken import is
labeled `any-typed-call`; object-literal and structural implementations, decorator DI and callbacks
invoked elsewhere are not linked; owner-symbol attribution is not method-level; the readonly
function-property check covers one class only. A low unresolved count is not coverage.

## 5. Results
None.
