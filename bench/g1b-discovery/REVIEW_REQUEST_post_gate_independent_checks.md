# Request for independent post-gate checks of run-2 (DRAFT, not sent; for the owner to hand to a reviewer)

Status 2026-12-16. Written by the coordinating Claude session at the owner's request to prepare the review that the other session offered (option 2 of its message). **No check has been done. This file decides nothing, gives no verdict, and authorizes no change to any locked file.**

## What is being checked and why
The gate `run-2` ended as "STOPPED AT S10 (4/20), NOT A CLEAN GATE PASS" (`GATE_RUN2_FINAL_REPORT.md`, rows ex to fa). Row fa showed that the evaluator gives the same numbers on the same inputs. It did not check the pieces that feed the evaluator. Three checks remain open, in this order:

1. **Adapter fidelity.** Do `pair-report.json` (`2de7b95554c7...`) and `must-reach-report.json` (`b1dd7a41ec62...`) in `g1b-env/gate-runs-v2/attempt-1/eval/` faithfully carry what the 30 change runs and 50 must-reach runs of the official analyzer reported (folders `analyzer-changes`, `analyzer-must-reach`), joined with the dispatch annotations of `r-pass3.csv`? Method: re-derive both files from those raw outputs by a separate small script written by the reviewer (not by running `gate-adapter.mjs`), and compare level by level, pair by pair. Also read `scripts/gate-adapter.mjs` against lock 9.2, 9.3 and section 10 (which pairs are counted, how the level is the highest among paths, how missing pairs count as `no-evidence`).
2. **Formulas.** Read `scripts/evaluate-g1b.mjs` against lock section 10 (formulas, denominators, evaluability rules), and recompute the nine metrics by hand or by an independent script from `labels-joined.csv` and the two reports. Report any difference, even a rounding one.
3. **The four S10 pairs** (`C03|J2-S3`, `C19|J2-S4b`, `C13|J2-S3`, `C20|J2-S3`; `lr-L`, `lr-R`, `agreement-check.json`). Read-only: does the record show a plausible reason for each disagreement (an extraction or format error versus a real judgement difference)? **No label is changed by this check.** Under lock 8.2 step 7 an error found later is reported as a finding "labeling error", and metrics are reported with and without the affected pair; thresholds are never reassessed because of it.

## Rules for the reviewer
- Read only. Do not edit, move or delete any file of `g1b-env/gate-runs-v2`, any label, any hash record or any threshold. Write results only as new files in an empty folder of your own; give each file's SHA-256.
- Do not run the analyzer, do not draw anything, do not push.
- Findings are reported, not applied. A finding changes nothing until the owner decides.
- **Independence.** `gate-adapter.mjs`, `lr-gate.mjs` and `gate-env-runner.mjs` were written by the other session (row eq), which also ran the gate. If that same session reviews its own adapter, say so in the statement: it is then a self-check, not an independent one. A fresh chat that has seen none of this repository's gate material is preferred for check 1 and check 2.
- Statement at the end: model and version as it gives them, the date, the files given, the files opened, and what it could not check. Recorded as stated and unverified.
- Do not copy Vendure source or test titles into any output (U10, row em); symbol names, file names, line numbers, levels and counts only.

## What the owner decides (not this file)
Whether to ask for these checks at all; who does them; whether a finding is acted on; whether to stop G1b here; whether to push (a separate, explicit instruction each time, with `title-guard.mjs` run first); and anything about changing the analyzer, which is outside this request and needs its own decision (S6, S9).
