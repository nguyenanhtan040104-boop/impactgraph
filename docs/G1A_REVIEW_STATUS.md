# G1a review status (2026-12-12)

This records the baseline sample review against the unchanged thresholds written in `IMPLEMENTATION_PLAN.md` section 4.1. It does not replace the original CSVs, the post-hoc P-A run, or the supplementary AI adjudication.

| Repository | G1a-1 R/N (minimum 70%) | G1a-2 unresolved-symbol/N (maximum 5%) | G1a-3 (A+U)/N (maximum 15%) | G1a-4 precision (minimum 98/100, zero fabricated) | G1a-5 classification (minimum 45/50 accurate) |
|---|---:|---:|---:|---:|---:|
| fp-ts | 54.66%, below threshold | 0%, below threshold | 45.34%, above threshold | 100/100 correct, 0 fabricated | 26/50 accurate, 23 inaccurate, 1 unsure; below threshold |
| mikro-orm | 89.79%, above threshold | 0.04%, below threshold | 5.10%, below threshold | 100/100 correct, 0 fabricated | 45/50 accurate, 3 inaccurate, 2 unsure; at threshold |

The 95% Wilson lower bound for 100 correct out of 100 is approximately 96.30% for each repository. `unsure` counts as not accurate. The fp-ts baseline fails three written threshold checks, so G1a as a whole does not satisfy the written all-repositories, all-metrics rule. The owner approved keeping the thresholds unchanged on 2026-12-12, after seeing the G1a and G1b exploratory results (DECISIONS row ce). This late approval does not retroactively satisfy the plan's requirement to ratify them before the first G1a measurement. The original results and thresholds remain visible.

The four review CSVs are in `bench/codex-labels-2026-12-11/g1a/`, with SHA-256 hashes in `DECISIONS.md` row bj. Two separate Codex chats handled G1a and G1b; the G1a chat later rechecked all 200 precision edges with TypeScript symbol resolution. These are AI labels. Blindness and model version cannot be independently established from the files, and the precision check used the same compiler family as the analyzer.

A second AI chat adjudicated all 50 fp-ts classification rows: 28 accurate, 21 inaccurate, 1 unsure, agreeing with the original Codex labels on 47/50. Its result is supplementary, does not replace the original 26/50, and is not human review (`DECISIONS.md` rows bu and bv). The two chats disagree on rows 9, 20 and 26. They did not resolve how the fixed `dynamic-callee` rule treats a `const` initialized by the result of a call. No new interpretation is applied to the baseline.

P-A was implemented and measured separately; its revised samples are not these baseline samples. P-B remains unapproved and requires its own pre-registered review and run. Neither change cures the baseline failure by changing the meaning of R or the 15% threshold. No G1b or G2 result follows from this G1a comparison.
