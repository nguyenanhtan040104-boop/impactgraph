# Protocol: hook boundary and borrowed-baseline deviation (exploratory dry run, DRAFT, fixed before running)

Status: written 2026-12-12 on the owner's instruction after the AI baseline proposal (DECISIONS rows ci, cj). This file fixes the method **before anything is run**. It is committed first; nothing in it has been run. It is an exploratory dry run: its results are not gate evidence, no baseline is approved by it, and the proposed baselines are not used for gate coverage or for a draw. The lock stays DRAFT. Running it needs the owner's explicit authorization (Part A1 runs Vitest in the exploratory clone; Parts A2 and B only read recorded exploratory coverage).

## Questions this answers

1. **Boundary.** `scripts/coverage-hook.mjs` takes coverage at `beforeAll` (phase "gap"), at each `beforeEach` (phase "gap") and at each `afterEach` (phase "test"), and at `afterAll` (phase "gap"). Whether a spec's *own* hooks and any work that finishes late land in "gap" or in "test" depends on hook order, and the script's own comment lists it as unverified. Which hook work lands in the delta of a baseline test?
2. **Borrowing.** For a spec that borrows its baseline from another spec (U24a: `order-promotion` and `shop-auth` from `order:227`), how different are the candidate sets from those obtained with other baselines, and how large is the set the donor removes?

## Rules for the whole protocol

- Nothing is chosen from the results. All tables below are reported in full, including any that look unfavorable, in the order written here. The protocol sets no acceptable deviation and chooses no baseline. Any consequence (approve, change the donor, require a read-only test added to a copy of the spec outside the Vendure tree as U24a allows, or leave a spec without a gate baseline) is the owner's decision after reading the report.
- The owner may, before the run and in writing, state an acceptance criterion for Part B (for example a maximum size of a difference). If none is written before the run, the report is descriptive only. A criterion written after the results are seen is not used.
- Outputs go to a new folder outside the repository (`g1b-env/hook-borrow-check/`, scripts refuse to overwrite). Only counts, identifiers (spec file names and test-start lines) and hashes are committed afterwards (U10).
- Inputs are hashed and the list is committed **before** the run (`RUN_INPUTS` record, below). A changed input voids the run.
- Not the analyzer: no ImpactGraph code, no analyzer output.

## Inputs to hash before the run

`scripts/coverage-hook.mjs`, `scripts/coverage-to-functions.mjs`, `scripts/must-reach.mjs`, `scripts/lib.mjs`; the Vitest config copy used for coverage (outside the Vendure tree, `records/vitest.cov.config.mts`); the Vitest version (3.2.4 from the clone) and Node version; the Vendure commit and the sha256 of the seven e2e spec files; `baseline-proposal.json` and the AI step map (hashes in rows cg and cj); the `--meta` files and the coverage directory listings of the recorded exploratory runs used by Parts A2 and B (a sha256 of the sorted listing of names, sizes and per-file sha256). The record is written to a new file and its hash entered in DECISIONS before the run.

## Part A. Hook boundary

### A1. Probe (new Vitest run, small, outside the Vendure tree)

A probe spec and a helper module of uniquely named marker functions are placed in a new folder outside the Vendure tree (`g1b-env/probe-hook/`). They are run with a copy of the coverage config and the unchanged `coverage-hook.mjs`, from the pinned clone's Vitest, **three times** (fresh coverage directory each time). No Vendure server is started.

Probe structure, fixed now. File level: `beforeAll` calls marker M1; `beforeEach` calls M2; `afterEach` calls M3; `afterAll` calls M4. A test T0 at file level calls marker MT0. A nested `describe` has its own `beforeAll` (M5), `beforeEach` (M6) and `afterEach` (M7) and two tests T1 (MT1) and T2 (MT2). Two late-work markers: the file-level `beforeAll` starts an unawaited promise that calls M8 after 20 ms, and T0 awaits 100 ms before returning (so M8 runs during T0); test T1 starts an unawaited promise that calls M9 after 20 ms and returns immediately. Hooks are registered in the order written above.

For every run, read the raw V8 coverage JSON of the helper module for each coverage file listed in `meta.jsonl`, and record for each marker the label(s) (phase and name) of the files in which its call count is above zero. Output: a table marker to phase and test name, per run, plus whether the three runs agree.

Written before running, as hypotheses read from the hook and Vitest 3.2.4 defaults (hooks registered by the setup file run first; after-hooks run in stack order), **not as evidence**: M1 and M5 in "gap" (before the first test); M2 and M6 in "test"; M3 and M7 in "test"; M4 in "gap"; M8 in "test" of T0; M9 in a later file, not stable. If the outcome differs from any of these, the outcome is reported as it is.

### A2. The same question on the recorded exploratory coverage (read-only)

For the four proposed baseline tests (`shop-order:205`, `order:227`, and the two borrows of `order:227`) and for the spec runs in which they were recorded (three runs each): using the committed `coverage-to-functions.mjs` with `--per-test` on the recorded coverage, list, per run, which of the 19 step entrypoint functions (symbols of lock section 4) appear (a) in the delta of the baseline test itself, (b) in the "gap" immediately before it, (c) anywhere in the spec's setup bucket. Report counts and the entrypoint names (symbols only). This is the direct check of the concern that the donor's `beforeAll`, which logs customers in and adds items through step entrypoints, could reach the baseline delta.

## Part B. Borrowed-baseline deviation (read-only on recorded exploratory coverage)

Definitions. A function is an in-scope source-mapped function as produced by `coverage-to-functions.mjs`. `Delta(S, X)`: functions with count above zero in the "test" phase of test X of spec S, intersected over the three recorded runs. `Boot(S)`: the boot entry of spec S as `must-reach.mjs` takes it. `Gap(S)`: the union of the setup-bucket functions of spec S over its runs. `Cand(step, baseline)`: candidates of a step as `must-reach.mjs` computes them (intersection of three runs of the step's test, minus Boot of the step's spec, minus the baseline set; U15a file exclusions as in the script), with the U25 cross-subtraction **not** applied (it is reported as not applied). Steps and tests are those of the AI step map (identifiers in `ai-step-map/step-map-identifiers.csv`; the full names stay outside the repository). Baselines are the four AI proposals only, plus the single alternative named in table B3.

- **B1. The four baseline sets.** For each proposal: `|Delta|`, how many of the 19 entrypoint functions it contains (criterion 1 of the baseline request), `|Delta ∩ Boot(S)|` for its recipient spec.
- **B2. Donor against recipient.** For recipients `order-promotion` and `shop-auth`, donor `order:227`: `|Delta(order, 227)|`; `|Delta ∩ Boot(R)|`; `|Delta ∩ Gap(R)|`; `|Delta ∩ union of all test deltas of R|` and `|Delta \ union|` (functions removed that R's own tests never run, which have no effect, against functions removed that R's tests do run).
- **B3. Candidates per step under different baselines.** For every AI-map step whose test is in a recipient spec (`order-promotion`: J1-S1, J4-S1, J4-S2, J4-S4; `shop-auth`: J2 steps): `|Cand|` with (a) boot only (no baseline), (b) donor `order:227`, (c) donor `shop-order:205` (reported as a sensitivity, not as a proposal), and `|Cand(b) Δ Cand(c)|`, the symmetric difference.
- **B4. Own against borrowed, where both exist.** For the steps of `shop-order` (J1-S2a to J1-S4, J4-S3): `Cand` with its own baseline `shop-order:205` against borrowed `order:227`; for the steps of `order` (J3): own `order:227` against borrowed `shop-order:205`; counts and symmetric differences. This is a calibration of borrowing between two specs that each have their own proposal; it covers two specs and says nothing about the others.
- J1-S1 and J4-S2 share one test (row ch): both are reported and are not counted as two independent results.

## What the report must state

The inputs and hashes; which parts ran; each table; the observed hook placement for every marker with the three runs; that the hypotheses of A1 were written before and whether each held; the limits (one probe design; Vitest 3.2.4; Node version; the probe does not start a Vendure server; Part B uses exploratory runs of three repetitions with the setup of that time; the AI map and baselines are an AI proposal not approved; the borrowed-baseline cost named in U24a is measured only as set sizes and differences, not as correctness of infrastructure removal, which no one can read from these counts).

## Not covered

No baseline is approved. No gate coverage, no draw, no analyzer run, no push. U25 cross-subtraction is not decided or applied. Thresholds are untouched. The probe does not show how the hook behaves with a real Vendure server beyond what A2 reads from the recorded runs.
