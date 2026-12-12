# Protocol: read-only investigation of the workspace-root results of dry run attempt1

Written 2026-12-12, before the script is run. Owner request: investigate from the recorded data, trace the 26 unmapped functions step by step, check how merge and must-reach use `u`, say how far E4 can still be used when `u` is 1.0, explain 75 against 75 passed plus 1 skipped; write hypotheses and options separately; **no rule change, no new sample, no converter change, no baseline approval, no gate coverage, no push.** attempt1 and its hashes are not touched.

## Hypotheses fixed before the run (each is checked by a table, none is assumed true)

- **H-A** The 26 functions are executed in scripts whose V8 URL is a file under `baseline-workspace/packages/core/src` (loaded by the test runner through the spec's own relative imports of `../src/...`), not in the built package.
- **H-B** These scripts have no entry in Node's source-map cache in the recorded coverage, so the converter marks them `no-source-map-cache-entry` and cannot map them.
- **H-C** They are assigned to the workspace root and not to the clone root because the converter assigns an unmapped function by the **script path** (in scope or not), and for the clone-root conversion neither the script path nor any map target is under the clone's `src`, so it skips them.
- **H-D** Scripts of the built package (clone `dist`) have a source-map entry whose first source resolves into the clone's `src`; that is why all 2033, 1633 etc. mapped keys come from the clone root and the workspace root has none.
- **H-E** The same 26 functions and the same three source files appear in the exploratory in-place runs (there under the clone root), so the number is a property of how the specs load a few files, not new in the workspace.
- **H-F** `u` reaches `must-reach.mjs` only as the maximum of the two roots (merge) and is used there only for the `--u-cap` stop and the summary field; the runner passed no `--u-cap`; therefore the candidate sets do not depend on `u`.
- **H-G** The files with source-written unmapped functions are excluded from the candidates (I3b rule); in attempt1 that exclusion list comes from the workspace-root conversion through the merge; without that conversion the exclusion list would be empty, and the candidates would be larger.
- **H-H** 75 is the count of `it(...)` and `test(...)` calls (pinned 73 plus 2 added) and of `vitest list`; the 76th test of the run is a test declared as `it.skipIf(...)(...)`, which neither the C5 count rule nor `vitest list` counts, and which the run reports as skipped.

## What the script does (`scripts/ws-root-unmapped-investigation.mjs`, read-only, writes one new folder)

Reads from attempt1: `run-<spec>-r<i>/meta.jsonl`, the raw coverage files, `conv/*.json`, `mr/*/candidates-*.json`, `results.json`; from the environment: the exploratory conversions, the preflight `list.json`, the workspace spec copies, the C1 to C6 check file; from the scripts folder: the converter-adjacent scripts (read as text for table T5). Starts one process type only: `must-reach.mjs` on stored conversions (table T6).

Tables:
- **T1** per run: every script URL with executed functions, grouped by place (workspace src, clone src, clone dist, node_modules, workspace e2e, e2e-common, other), with and without source-map entry, and, for those with an entry, where the map's first source resolves. A contrast sample of three built scripts shows the chain URL, source map, source path.
- **T2** the functions executed in workspace-src scripts without a source-map entry, per spec: file, name, run, phase, start offsets, steps in the conversion; and a cross-check that the number equals the conversion's `unmappedInScopeCount` in each of the six runs (if not equal the table is marked not consistent).
- **T3** for each file: under workspace src yes or no, under clone src yes or no, the clone's copy exists and is byte-equal, and whether any script under the clone's `src` was executed in that spec's runs.
- **T4** unmapped set of attempt1's workspace-root conversion against the exploratory conversion of the same spec and run number.
- **T5** where `u` is read in the scripts (line numbers); whether the runner passes `--u-cap`; per step and run: the value handed to must-reach, the clone-root and workspace-root values, and a descriptive combined value D1 (unmapped functions of both roots over merged mapped keys plus unmapped); D1 is not a protocol quantity.
- **T6** `must-reach.mjs` on the stored clone-root conversions only, in two variants: V1 with the same I3b file list as attempt1, V2 with the I3b file list taken from the clone-root conversions only; candidate sets compared with attempt1's, key by key.
- **T7** test counts: preflight list per file, run results by status, whether the skipped test is in the list, the lines of the spec copies with `skipIf`, `skip`, `todo`, the C5 count rule line and its stored result.

## Reading rules

- Each hypothesis is reported as supported, not supported or not decided by the tables; a table that is not consistent is reported as not usable, not repaired.
- No acceptance threshold. `u` of 1.0 from an empty root is not used to judge a baseline or a candidate set in this investigation.
- Nothing is changed afterwards in this protocol or the script; a harness failure is recorded as a void lap with an addendum.
- Options for the owner are written in a separate document after the facts, not here.

## Not done

No run of any test, no coverage, no sample, no converter change, no baseline approval, no push.
