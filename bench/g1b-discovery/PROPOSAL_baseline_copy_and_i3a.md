# Proposal: read-only baseline test in a copy (order-promotion, shop-auth) and the open I3a issue

Written 2026-12-12 after the owner's decisions on the hook-boundary dry run (DECISIONS rows cq, cr, cs). Nothing here chooses a test, starts coverage, draws a sample or approves anything. G1b stays DRAFT. Vendure test titles and source text are not copied here (U10); tests are named by spec file and start line.

## 1. Where the baselines stand after the owner's decision

| Spec | Baseline test | State |
|---|---|---|
| `shop-order` | line 205 | approved by the owner as the baseline for the gate run, with the conditions in section 2 |
| `order` | line 227 | approved by the owner as the baseline for the gate run, with the conditions in section 2 |
| `order-promotion` | none | the borrowed baseline (order:227) is **not approved**; the option in section 3 is prepared |
| `shop-auth` | none | the borrowed baseline (order:227) is **not approved**; the option in section 3 is prepared |

Steps without an approved baseline: J1-S1, J4-S1, J4-S2, J4-S4 (`order-promotion`) and J2-S1, J2-S2, J2-S3, J2-S4a, J2-S4b (`shop-auth`): 9 of the 19 steps. Coverage for these cannot start until the owner decides this (the owner's rule: no gate coverage before the baseline is approved).

## 2. Conditions on the two approved baselines (owner's words, summarized)

- The reason given: the test body does not call any of the 19 entrypoints, and in the dry run (A2) no entrypoint was in the delta of either test in three recorded runs.
- `shop-order` line 205 creates a session. This is written down so that it is read at the gate run, not forgotten.
- At the gate run I1 to I4 are checked again for these tests. The dry run is not gate evidence.

## 3. Option prepared: a read-only test added to a copy of the spec, outside the Vendure tree

This is the alternative that 6.4a point 2 already names ("The owner may instead require a read-only test added to a copy of the spec outside the Vendure tree"). The rule text for `shop-auth` is written first (lock 6.4c, row cq): U24a named only `order-promotion`.

### 3.1 Facts read from the spec copies (no test was run for this section)

- Hooks are scoped to the `describe` block that declares them. A test added at the outermost `describe` of a spec gets only the hooks of that outer level; a step test inside a nested `describe` also gets that block's own `beforeEach` and `afterEach`.
- `order-promotion`: its two `beforeEach` hooks (lines 511 and 880) sit in nested blocks. The step tests at line 267 (J4-S1) and 337 (J4-S4) are in the `coupon codes` block, which has a `beforeAll` and an `afterAll` but no `beforeEach`. The step test at line 515 (J1-S1 and J4-S2, the shared test of row ch) is in the block whose `beforeEach` (line 511) calls the shop client's logout helper (the helper sends a logout mutation to the server). So a logout call is part of the delta of the line-515 test; I did not run anything to see which in-scope functions it reaches.
- `shop-auth`: seven `beforeEach` hooks (lines 130, 444, 540, 613, 822, 913, 1040), each in its own block. The five step tests (lines 149, 278, 460, 499, 952) all sit in blocks that have one. By their text each hook only assigns a mock function to a variable; none calls the server. Whether they contribute any in-scope function to a delta was not measured.
- `shop-auth` has four separate server setups in one file (`createTestEnvironment` at lines 102, 804, 894, 1016). Four step tests (149, 278, 460, 499) are in the first setup and one (952) in the third. A single added test would belong to one setup.
- Both copies import from relative paths outside the e2e folder (`../../../e2e-common/...`, `../src/...`, `./graphql/...`; `order-promotion` also `./fixtures/...` and `./utils/...`). A copy that lives outside the Vendure tree does not resolve these paths unless something provides them.
- Rule U24 takes the boot entry and the baseline delta "in all three runs" of the **same** spec. If a test is added to a copy, the step tests of that spec must be run from the same copy in the same run, so the three runs of that spec must be collected again from the changed file. The twelve recorded exploratory runs were made on the unchanged files and cannot be reused for this.

### 3.2 Design points the owner has to decide (not decided here)

| Point | Options |
|---|---|
| P1. Where the added test sits | (a) at the outermost `describe` (only outer-level hooks, none of the nested `beforeEach`); (b) inside the same `describe` block as the step tests it serves, so the block's hooks run for it too (possible for several blocks of `shop-auth`: one added test per server setup) |
| P2. How the copy finds its imports | (a) a local test config with path aliases; (b) a mirror of the needed folders next to the copy; (c) the copy placed in the clone's e2e folder as a new untracked file (it is then inside the Vendure tree, which the owner's wording excludes) |
| P3. What counts as read-only | a list of allowed operations for the added test (for example only queries, no mutations, no login, no data creation), fixed before the test is written |
| P4. Who writes the test | the AI chat of 5.2b, the person of 5.2a, or me. I am the analyzer author, and the exploratory baselines chosen by the analyzer author were not reviewed (6.4a); writing this one myself would repeat that |
| P5. Review | a human reads the added test before it is used, or it is labelled an AI proposal like 6.4b |
| P6. Check that the copy changes nothing else | for example the copy minus the added test is byte-identical to the pinned spec, and the added test is compared against the P3 list |
| P7. What replaces the exploratory evidence | a new dry run of the copies (not a gate run), registered like the hook dry run: inputs hashed before, no acceptance rule chosen after seeing results |

No option here has been run.

## 4. Open issue, separate: I3a gave 29 of 30 once (row cs)

### 4.1 Facts

- Reconversion of the twelve recorded exploratory runs with the AI step map, I3a seed 7: 30 of 30 in eleven runs, 29 of 30 in `shop-order` run 2.
- The function that did not resolve: key `config/logger/vendure-logger.ts:9:` with an empty name, status `no-function-node-at-line`. The pinned source has an enum declaration that starts at line 9 (TypeScript AST), and the built file of the exploratory clone has an immediately-invoked function for that enum (`(function (LogLevel) {`). So it looks like a function that TypeScript generates for an enum, with no function in the source. This is the same kind of cause as U23 and U23a, but no rule covers it today (6.3a lists three statuses only). Reading the built file and the AST is how I saw it; no rule run confirmed it.
- This function was also covered in the earlier recorded runs (the key appears in them); it was not in the earlier 30-function samples.
- The pool of I3a is every mapped function of the run, from all steps and the setup bucket (`coverage-to-functions.mjs`, lines 207 to 212), so a different step map gives a different pool and the same seed then draws a different sample. Pool sizes: 1298 to 2090 in the twelve reconverted runs, 1650 to 1973 in the earlier three `shop-order` conversions.
- Functions in the pool with a status that 6.3a does **not** count as resolved (`name-mismatch` plus `no-function-node-at-line`), taken from the stored status counts:

| Run set | Unresolved-status functions per run | Pool per run |
|---|---|---|
| reconverted, 12 runs | 11 to 18 | 1298 to 2090 |
| earlier `cov5` conversions of `shop-order`, 3 runs | 14 to 16 | 1650 to 1973 |

  The stored run files keep these counts but not the status of each function, so I have not listed which functions they are or what causes them (only `vendure-logger.ts:9` is known).
- A simple calculation, assuming a uniform draw of 30 from the pool: the chance that the sample contains at least one unresolved-status function is 0.20 to 0.26 per run for the twelve reconverted runs (0.22 to 0.24 for the earlier three). If twelve draws were independent, twelve passes in a row would have a chance of about 5 percent. They are not independent (same seed, similar pools), so this is an order of magnitude, not an estimate of anything.
- Reading: the earlier 12 of 12 was a result of one draw per run. It is not evidence that the pool holds no unresolved function. It is not used.

### 4.2 What I3a requires today

30 of 30 sampled functions resolve (exact or one of the three statuses of 6.3a), and any failure stops the step (I3 row, 6.3a). With a 20 to 26 percent chance of a failing sample per run on the exploratory pools, the requirement as written is likely to stop a gate run for a reason that has nothing to do with the analysis.

### 4.3 Handling options (none chosen; the handling must be locked before any coverage for the gate or any draw)

| Option | Text | Cost and caveat |
|---|---|---|
| H1. Keep the rule, accept stops | 30 of 30 stays; a failing draw stops the run and is reported | Honest to the written rule; a gate run can stop for the reason above; no rule is written after seeing the failure |
| H2. Add a fourth status for TypeScript enum functions | like U23a: a function whose key points to an enum declaration counts as matched | Written after the failure was seen, tested on the same data; covers only this one function; the other 10 to 17 unresolved-status functions per pool remain unknown |
| H3. First find out the causes of all unresolved-status functions in the pool, then decide | a read-only script lists each one by file, line and status; the owner decides what the written rule should be with the list in hand | Delays the lock; the list is descriptive; any rule written after it carries the same late-rule caveat as U23a |
| H4. Change the sample rule (for example exclude unresolved-status functions from the pool and report them separately) | I3a samples only from functions that can resolve; the rest is reported as in I3b | Changes what I3a measures; not allowed to be tuned after results without the same disclosure as row ce |
| H5. Fix the sample draw instead (the seed and the pool definition fixed with the draw) | the gate seed and the pool are registered before; no re-draw on failure | Does not change the requirement; chance of failure is then fixed by the draw, not by the analysis |

The thresholds and the 15 percent threshold are not touched by any option. No option has been run.

## 5. Not done

No baseline test written, no copy created, no coverage, no draw, no analyzer run, no push. The lock stays DRAFT.
