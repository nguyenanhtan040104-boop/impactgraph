# G1b EXPLORATORY run 2: report (labels by a Codex chat, values only)

**Status.** EXPLORATORY. The labels were written by a Codex chat (AI, model version not verified, DECISIONS row bl), not by the analyzer author. Not gate evidence: the scope lock is DRAFT, the labeler role has no separate second reviewer (row bk), `join` and the `reachable` column were not used, and no threshold was applied. No pass, fail, GO, CONDITIONAL GO or NO-GO. Nothing here says how accurate the analyzer is.

Records: DECISIONS rows bn (labels frozen, run design), bo (run executed and a reader fix), bp (comparison). Follows `EXPLORATORY_RUN1_REPORT.md`.

## 1. What was run
- Same procedure as run 1: the official CLI `impactgraph analyze --base HEAD`, once per change (30 runs), on the pinned Vendure clone (commit 13b5a596ca20c251c4e0005a091cc2d7354021e3, `packages/core/build/tsconfig.build.json`), journeys j1 to j4 with 19 steps, the same edit recipes, the same driver script (SHA-256 838ef7d6f8ec45d4a0a9ed54db35a9d883a636a3db3eab0f55a17ce827d0a78c) and the same changes file.
- Analyzer: the HEAD of this repository at run time (version 0.1.2 prepared, commit 18026d3).
- All 30 runs exited 0 (10 to 19 seconds each). The clone was restored after every run (HEAD 13b5a596, status: untracked `.impactgraph/` only), also after the last one.
- Raw outputs (contain Vendure excerpts, not in the repository, U10): `g1b-env/run2`, 121 files, `SHA256SUMS` SHA-256 4cb9c348c64fb3d54537a748dd9e2b36bd0f64cf6e03f828b9c1a29777095562.
- Committed: `results-exploratory-run2/pair-table.csv` and `metrics.json` (hashes in its README).
- One reader fix, stated: the Codex CSV has Windows line endings (CRLF), and `pair-table.mjs` did not drop the carriage return, so the last column was read as `confidence\r` and no `unsure` label was detected (0 instead of 69). The first table built that way was discarded and never saved. The script now ignores a `\r` that precedes `\n`. Check: with the fix, the run 1 inputs reproduce the committed run 1 `pair-table.csv` and `metrics.json` byte for byte.

## 2. Counts (570 pairs, 30 changes x 19 steps)
Reported level against the Codex label, impacted / not-impacted:

| Reported level | impacted | not-impacted |
|---|---|---|
| confirmed | 16 | 6 |
| strongly_supported | 30 | 0 |
| potential | 0 | 0 |
| unknown | 2 | 14 |
| no-evidence | 50 | 452 |

No row had weak evidence or truncation by maxDepth. Rows with a missing journey row: 0.

Labels: 98 impacted (69 of them `unsure`), 472 not-impacted. With the 69 `unsure` pairs set aside: 29 impacted, 472 not-impacted; 10 of the 29 impacted pairs reported at any level; 5 of 11 confirmed pairs labeled impacted.

All pairs: 48 of 98 impacted pairs reported at any level, 50 impacted pairs with no evidence, 16 of 22 confirmed pairs labeled impacted, 46 of 52 confirmed or strongly_supported pairs labeled impacted.

By category (impacted pairs reported at any level / impacted pairs / pairs reported at any level):

| Category | Pairs | Impacted | Impacted reported | Reported any level |
|---|---|---|---|---|
| leaf | 152 | 36 | 17 | 37 |
| middle | 114 | 5 | 5 | 5 |
| implementation | 76 | 0 | 0 | 0 |
| types | 76 | 57 | 26 | 26 |
| cosmetic | 76 | 0 | 0 | 0 |
| unrelated | 76 | 0 | 0 | 0 |

## 3. Comparison with run 1
- **Analyzer output.** All 570 (change, step) pairs have the same reported level and the same distance in run 1 and run 2. The analyzer changes between the two runs (error handling, schema checks, CI, package files) did not change what it reports on these 30 changes. This holds for these 570 pairs only.
- **Labels.** Run 1 used the Claude-authored labels (pass 1: 119 impacted, 80 unsure). Run 2 uses the Codex labels (98 impacted, 69 unsure). Because the reported levels are identical, every difference between the two tables comes from the labels. The 22 pairs reported confirmed are the same pairs; 16 are labeled impacted by both label sets, 6 not-impacted by both.
- **Pairs reported on a not-impacted label (20 in run 2):** 6 confirmed (C03 and C07 on J2-S2, J2-S3, J2-S4b) and 14 unknown (C03 x6 and C08 x8). Run 1 had 21 such pairs; the difference is C08 on J1-S1 (reported unknown), which the Codex labeler marked impacted and the run 1 labeler did not.
- **Impacted pairs with no evidence: 50** (run 1: 72). By change: C02 x19, C19 x19, C21 x12. In run 1 the other 22 were C01 x5, C05 x5, C06 x4, C17 x4 and C29 x4; the Codex labels do not mark those pairs impacted.
- **Where the two label sets disagree** (not resolved here): 23 of 570 pairs (547 agree). The run 1 labeler marked impacted and the Codex labeler not-impacted: C01 x5, C05 x5, C06 x4, C17 x4, C29 x4 (22 pairs). The Codex labeler marked impacted and the run 1 labeler not: C08 on J1-S1 (1 pair). Both label sets mark C02, C19, C20 and C21 impacted at all 19 steps (C20 is reported strongly_supported at all 19).

## 4. Limits
- Labels are by an AI chat, blind to analyzer output as stated by the coordinating session; this cannot be verified from the files.
- Labeler and analyzer-output comparison use no coverage and no `reachable` data; G1b-1 (must-reach), the dispatch-dependent annotation, baseline B and `evaluate-g1b.mjs` were not run.
- Edit recipes are mechanical (a no-op statement or member); they test whether a path is found from the changed symbol, not what the behavior change would be.
- The 23 unresolved reading questions of the G1a fp-ts sample (row bm) and the threshold questions are separate and open.
