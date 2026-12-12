# Protocol: dry run of the five added baseline tests in the workspace copy (P7, C8, C9)

Written 2026-12-12 and fixed before any run. **Not run.** The owner asked for the protocol and its diff first and will then decide whether to allow the run. This is a dry run: it is not gate evidence, it uses no gate seed, it does not run the analyzer, it does not draw a sample. It does not approve any baseline. The lock stays DRAFT.

## 1. What is tested

The workspace copy of rows di and dj (`order-promotion` and `shop-auth` with five added read-only tests, text approved only for building the copy, row dc). Questions:

- **C9.** Do the same five added tests give the same outcome and a stable executed set in three runs of their spec?
- **C8.** Which hooks run for each added test, and is there a server-side effect that the coverage shows (a session being created, a logout)? Recorded as observation, never assumed absent.
- **P7.** What do the candidates of the nine steps look like with these baselines, and how do they differ from the exploratory data (boot only; baseline borrowed from `order` line 227 or from `shop-order` line 205)?
- **I3a under H1** on the new runs: 30 of 30 is the requirement; a sampled function that is not counted as resolved is reported as an I3a failure; no new draw to avoid it; the earlier 12 of 12 result is not used.

## 2. History kept, not reused

Void laps, kept outside the repository and in DECISIONS: the first workspace (incomplete file closure, row dd); the second workspace (its C7 failed, row dg, run folder `attempt1`); both only as history. The workspace used here is the third, built by the script of row dh, checked in rows di and dj. No result of a void lap is used.

## 3. Inputs, fixed and hashed before the run

`baseline-copy-dryrun/RUN_INPUTS_dryrun.json` holds the hashes of: this protocol; the run, merge and analysis scripts and the existing converter, must-reach, library and workspace-check scripts; the coverage hook; the workspace manifest, insert record, both spec copies and both tsconfig copies; the approved proposal (`test-proposal.json`); the earlier baseline proposal and the AI step map; the four step-map files; the twelve exploratory conversions and the exploratory candidate files and tables used for comparison; the entry-point check file; the versions. If an input differs when the run starts, stop and record the lap as void.

## 4. The run (the only stage that executes tests)

For each of the two specs, three runs, one after the other, with the same command:

- `vitest run` (3.2.4 of the clone), `PACKAGE=core`, the clone's base e2e config merged with a cache folder outside the workspace and the coverage hook as setup file (the same hook file as the exploratory runs), `NODE_V8_COVERAGE` and the meta file per run, root = the workspace, filter = the spec file, reporters: default and JSON.
- It executes every test body, hook and server start of the spec: 75 tests for `order-promotion`, 53 for `shop-auth`, three times each, 384 test executions in all. No coverage is taken for the gate; the runs write into the run folder and, as the tests do in place, a data folder inside the workspace (`packages/core/e2e/__data__`; created by the tests, not in the manifest).
- The first run of a spec starts without the data cache, as the exploratory first runs did; the exploratory first runs had larger executed sets than the later ones. The same difference may appear and is reported, not corrected.
- A failing run does not stop the next run; the exit code and the JSON result of every run are kept.

## 5. Conversion and why there are two roots

The specs load part of `src` through their own relative imports (the workspace copy) and the rest through the built package (mapped to the clone's `src`). In the pinned clone both land under one path, so one conversion gives one key per function. In the workspace they land under two roots. So each run is converted **twice** with the existing converter (scope root = the clone's `src`; scope root = the workspace's `src`, per-test output, I3a seed 7) and the two outputs are merged by key (`baseline-dryrun-merge.mjs`). The copied files are byte-identical, so the union by key equals what one conversion in place would give. I3a and the status counts are kept **per root**; no merged I3a is computed. Table E0 shows how many keys come from each root, so the reader can see how much this matters. The merge is a new tool of this protocol, used only here.

## 5a. Facts about the tools, checked before writing this and not yet by a run

- The step maps are the exploratory ones (exact full test names, matched once each). The five added tests are in no step, so their deltas appear only in the per-test lists and in table E2; they are not in any step and not in the I3a pool (the pool is all mapped functions of the steps and the gap). The converter's own check that every step-map name matches exactly one test still holds, because the added tests are additions.
- Merge smoke test (scratch folder, not repository data): merging an exploratory conversion with itself gives the same per-test lists and the same steps; merging two different runs is refused. This checks the merge logic only.
- Functions whose script and source are both outside a root are skipped by the converter for that root, so the unmapped share u of one root is not raised by code that belongs to the other root; E6 still reports u per root and per run, with the larger of the two only as the input of must-reach.
- The titles of the five added tests are read from the approved proposal by a single-quote pattern; all five use single quotes (checked).

## 6. Candidates per step

For each of the five blocks the existing `must-reach.mjs` runs on the three merged runs of its spec with the added test of the block as `--baseline-test` (exact full test name, found once in the run), global I3b exclusion over the merged runs of the two specs and the exploratory conversions of the other two specs. The candidates of a step are taken from the run of **its block**, by the fixed map:

| Block | Spec | Steps |
|---|---|---|
| 1 | order-promotion | J4-S1, J4-S4 |
| 2 | order-promotion | J1-S1, J4-S2 (shared test) |
| 3 | shop-auth | J2-S1, J2-S2 |
| 4 | shop-auth | J2-S4a, J2-S4b |
| 5 | shop-auth | J2-S3 |

The other steps' output of each run is not used. Rule U24 as written: boot entry plus the delta of the baseline test, three runs; the baseline delta is the union over the three runs, as must-reach does. U25 (cross-subtraction) is not applied.

## 7. Tables fixed now (reported in full, whatever the numbers are)

- **E0 roots.** Per run: tests found, meta entries, mapped keys under the clone root, under the workspace root, union.
- **E1 results.** Per run: exit code, number of tests by status, names of failed tests (local file only), and the status of each added test.
- **E2 added tests (C8, C9).** Per added test and run: delta size; entry points of the 19 present in the delta; the gap just before the test (size, phase, entry points); the functions of the session service in the delta, and which of them create a session (`createAnonymousSession`, `createNewAuthenticatedSession`) as against look one up; functions with `logout` in the name; across the three runs: intersection size, union size. The hooks that run for each test are those of the lock text (6.4d and the report of the writer, checked by the coverage above).
- **E3 calibration of the session indicator on known cases.** The same indicators for the exploratory in-place tests `shop-order` line 205 (the owner states it creates a session) and `order` line 227, three runs each. This shows whether the indicator can see a session at all; it is a check of the method, not a result about the new tests.
- **E4 candidates.** For each of the nine steps: candidates with the new block baseline; exploratory candidates with the baseline borrowed from `order` line 227; with the baseline borrowed from `shop-order` line 205; exploratory boot-only count; for the new against each borrowed set: in new only, in borrowed only, symmetric difference.
- **E5 step sets.** For each of the nine steps: size of the intersection and union over three runs, new against exploratory, and the symmetric difference of the two intersections (does adding a test or rebuilding the environment change what the step itself runs).
- **E6 I3a and I3b.** Per run and root, seed 7: pool size, resolved counts by status, the keys of sampled functions not counted as resolved, 30 of 30 yes or no, counts of unresolved-status functions in the pool; the maximum unmapped share per step.
- **E7 integrity.** Entry points: the 19 keys found. Hash of the workspace manifest and spec copies unchanged after the run; the repeat of C1 to C6 (the data folder is outside the manifest); the clone's tracked files unchanged.

## 8. Reading rules

- No acceptance threshold is set by the owner or by me. Nothing is chosen, ranked or approved from these tables; there is no "better" baseline. The owner decides each baseline after reading all tables, favourable and unfavourable.
- A failing added test, a flaky one, an entry point in a baseline delta, a session created, a different result between runs: all reported as found.
- Under H1, if a sampled function is not counted as resolved the I3a result of that run and root is "fail"; there is no new sample, and this does not stop the other tables.
- The comparison with exploratory data is descriptive. The exploratory runs were made in place with another set of tests and a warm or cold cache; differences are not attributed to a cause here.
- Nothing is changed in a test, the workspace or a script after a result is seen. If a script fails for a harness reason, the lap is recorded as void with a new addendum and new hashes, as in rows cm, cn, co.

## 9. What stays unknown after the run

- Whether the query creates a session **in the database**: the coverage shows only the functions executed.
- The effect of the block-2 logout hook is observed through the functions executed, not through server state.
- Whether another environment, a warm cache or a different order gives the same results.
- One source, one workspace, three runs. The five tests are an AI proposal approved only as text.

## 10. Not done

No run, no gate coverage, no draw, no analyzer run, no push. A permission to run is asked separately after the owner has seen this protocol and its addendum.

## 11. Addendum 1 (2026-12-12, after commit e143277; commit e143277 stays as history)

The owner held the run until two operating points were fixed. This addendum changes how the run is launched, not what is measured; sections 1 to 10 stand.

1. **All inputs are verified before anything is created.** `scripts/baseline-dryrun-inputs.mjs --verify` recomputes every value of the inputs file (the repository files of this protocol, scripts and lock; the coverage hook; the workspace manifest, insert record, both specs and both tsconfig copies; the base config; the three proposal files; the four step maps; the exploratory conversion, candidate and table data; the versions of node, vitest and typescript; the clone's commit and that no tracked file of the clone is modified) and compares each with the stored value, together with the inputs file's own sha256 given by the operator from DECISIONS row dl. Every stage does this first, writes the result to `<g1b-env>/baseline-dryrun/verify/<attempt>-<stage>-check<N>.json` (a new file each time), and stops with exit code 3 before creating the run folder or the stage folder if anything differs. The result file is kept either way.
2. **Four commands, one per stage, in order, never chained.** `run`, `convert`, `mustreach`, `analyze`, each as its own command line (the `|` that appeared in the first inputs file listed the four names, it is not a pipe). Each stage writes its own `stdout.txt`, `stderr.txt`, `exit-code.txt` and `stage-record.json` under `<run folder>/stages/<stage>/`. A stage starts only if the previous stage has a record with exit code 0 (otherwise exit code 4); a stage folder that exists is never reused. The stage exit code is the harness result; the vitest exit code of each of the six test runs is a result of the run (a failing test does not stop the stages) and is read from the table E1.
3. **The inputs file is now `baseline-copy-dryrun/RUN_INPUTS_dryrun_v2.json`**, written by the same script that verifies it (one code path). The first file stays in the repository as history; its protocol and runner hashes no longer match.
4. **Tested without running Vendure:** the verify mode on the real inputs gives all equal; a copy with one hash changed gives exit code 1; the runner on a folder where the inputs do not exist stops with exit code 3 and creates no run folder. **Not tested:** stages themselves (they run tests), the stage-record writer, the exit-code 4 path, the analysis on new data.
5. Unchanged: the dry run is not gate evidence and approves no baseline; no gate draw, no analyzer run, no push.

## 12. Addendum 2 (2026-12-12, after commit 00279dd; the inputs file v2 and its commit stay as history)

The owner held the run again: the verification of addendum 1 hashed the manifest and a few workspace files, but did not compare the real bytes of the 538 listed files with the manifest, so a changed copied file with an unchanged manifest would have passed until C1 to C6 in the last stage.

1. **Every file listed in the workspace manifest is compared before every stage.** `baseline-dryrun-inputs.mjs --verify` now reads the real bytes of each listed file and compares them with `copySha256`, compares `pinnedSha256` with the pinned clone's file at the same path, checks that the number of listed files equals the manifest's `fileCount` and that `MANIFEST.sha256` equals the hash of `MANIFEST.json`. The two spec copies are the only listed files not compared with `copySha256` (they were changed on purpose after the manifest was written; their bytes are hashed in the inputs file and their original is compared through the clone). A listed file that is missing or whose hash differs is a difference; its path is written in the verification record, in the item list and in `manifestCheck`.
2. **Files that are not in the manifest.** The only folder skipped is `packages/core/e2e/__data__/` (the tests' data folder, from `e2e-common/test-config.ts`; the cache of the run is outside the workspace). Phase `before` (stage `run`): any other file not in the manifest, apart from `MANIFEST.json`, `MANIFEST.sha256` and `INSERT_RECORD.json`, is a difference and stops the run. Phase `after` (the three later stages): such files are listed in the record under `extraListedNotFailing` and do not fail the check, because the tests ran; a missing or changed listed file still fails. Stated as a limit: a test could in principle create or change a file outside the data folder; a changed listed file is caught, a new file is listed in the record.
3. **The inputs file is now `baseline-copy-dryrun/RUN_INPUTS_dryrun_v3.json`** (its hash is written in DECISIONS row dm and is passed by the operator as `INPUTS_SHA`); the verifier, the runner and the protocol are hashed in it. Files v1 and v2 stay in the repository as history and are hashed as such.
4. **Test aid.** `DRYRUN_VERIFY_ONLY=1` makes the runner stop right after a passing verification, before it creates anything or runs a test. The negative tests of this addendum used it; results are in DECISIONS row dm.
5. Unchanged: the dry run is not gate evidence and approves no baseline; no gate draw, no analyzer run, no push.
