# Protocol: list and verify the causes of every I3a pool function that is not counted as resolved (owner choice H3, 2026-12-12)

Fixed before the run. The owner chose H3 of `PROPOSAL_baseline_copy_and_i3a.md` section 4.3 (DECISIONS row cs): read the old data, list every function of the I3a pool that 6.3a does not count as resolved, and verify the cause. The rule I3a (30 of 30) is **not** changed, no sample is drawn again, no gate run is made, no threshold is touched. The list is descriptive. Whether to keep H1 or to change the rule is decided by the owner afterwards, in a new row that states the time and that the decision was made after seeing this list (as row ce did for the thresholds). Nothing in this protocol selects a rule.

## 1. What is read

- The twelve recorded exploratory runs (four specs, three runs each): the raw V8 coverage folders and meta files, as hashed in `ai-baseline/RUN_INPUTS_hook_borrow.json` (`recordedRuns`).
- The four step-map files made from the AI map (`stepmaps/`, hashed in `ai-baseline/hook-borrow-results/LOCAL_OUTPUT_HASHES.json`) and the twelve stored conversions (`conv/`, same hash file). The stored conversions are used only to check consistency.
- The pinned Vendure source of `packages/core/src` at commit `13b5a596ca20c251c4e0005a091cc2d7354021e3`, read only (the clone has one untracked folder `.impactgraph/`, no modified source file).
- The script `scripts/i3a-unresolved-investigation.mjs`, which copies the classification code of `scripts/coverage-to-functions.mjs` and `scripts/lib.mjs`. Both are hashed in `i3a-investigation/RUN_INPUTS_i3a.json` before the run.

## 2. Method

1. For each run the script recomputes the mapped functions and their status with the copied code, builds the I3a pool as the converter does (functions of the steps of the step map plus the setup bucket), and draws the seed-7 sample of 30 with the same library functions.
2. **Consistency check against the stored conversion of the same run:** pool size, status counts, number of `exact` in the sample, and the keys of the unresolved functions in the sample must be equal. If any run differs, that run is marked "not consistent", its rows are not used for any statement, and the report says so. No fix is made after seeing it; a fix would be recorded as a failed lap with a new hash, like rows cm, cn, co.
3. For every function in the pool whose status is not `exact`, `matched-decorator-position`, `matched-reexport-getter` or `matched-implicit-constructor`, the script records: key (file, line, V8 name), status, the steps or the setup bucket in which it was executed, whether it is in the seed-7 sample, and AST facts at the mapped line (node kinds that start on the line, enclosing declarations, function-like nodes at the line with name and parent kind, whether an enum, namespace, decorator or class initializer covers the line). Only identifiers are stored, no source text.
4. A category is assigned by these rules, in this order, first match wins (the rules are fixed now and not changed after the result):

| Status | Rule | Category |
|---|---|---|
| no-function-node-at-line | an enum declaration starts at the mapped line and the V8 name is empty | typescript-enum-function |
| no-function-node-at-line | a namespace/module declaration starts at the mapped line and the V8 name is empty | typescript-namespace-function |
| no-function-node-at-line | a decorator covers the line and the V8 name starts with `__decorate`, `__param` or `__metadata` | typescript-decorator-helper |
| no-function-node-at-line | a class property or static block covers the line | class-initializer-or-static-block |
| name-mismatch | the V8 name has a dot and its last part equals the name of a function-like node at the line | qualified-v8-name |
| name-mismatch | every function-like node at the line has an empty name | anonymous-source-function |
| name-mismatch | the V8 name is empty and a named function-like node is at the line | v8-name-empty-source-named |
| any | none of the above | unclassified (raw facts kept, no cause assigned) |

   A category means "the facts match this mechanical rule". It does not say the function is or is not written in `src`. Functions in `unclassified` stay without a cause.

## 3. Report tables (fixed now)

- **R1 consistency**, per run: pool size (recomputed, stored), status counts equal yes or no, seed-7 sample result equal yes or no, consistent yes or no.
- **R2 per run:** number of unresolved-status functions by status, and whether the seed-7 sample contains one.
- **R3 distinct unresolved functions over the twelve runs:** key, status, category, number of runs it appears in, the specs, and where it was executed (setup bucket and/or step ids).
- **R4 categories:** distinct functions per category, and per-run minimum and maximum.
- **R5 unclassified:** every unclassified function with its raw facts.
- **R6 limits** (written whatever the result): one pinned source, twelve runs of one exploratory configuration, the AST facts are mechanical, the emitted JavaScript of the in-memory test transform is not available on disk so the generated code was not read, categories are not causes in the sense of authorship.

The complete output (with every fact) stays outside the repository; the repository gets the script, this protocol, the input hashes, and a report with the tables above (identifiers and counts only).

## 4. Rules for reading the result

- Nothing is chosen from the result by me. No rule text is written from it until the owner decides.
- A late rule written after this list carries the same caveat as U23a and row ce: it is written after seeing the failing cases and is tested on the same data.
- The I3a requirement, the sample seed 7 of the exploratory runs, and every threshold stay as they are. The 12 of 12 earlier result is not used.
- No gate coverage, no draw, no analyzer run, no push.
