# Proposal: S5 with `core/dist`, and who writes the step maps (G1b, DRAFT, nothing decided)

Update 2026-12-12 (later the same day): S-B replaces S-A for the gate run (DECISIONS row ca; the step map is written by a person who has not seen the exploratory maps or results). Earlier update: the owner chose O2 for S5 and S-A for the step map (no fallback test rule; if a chosen test cannot run, stop and record). These choices are written into the lock for review as 3.3a and 5.2a (DECISIONS row bz); the lock stays DRAFT and nothing is performed. The text below is the proposal as it was before the choice and is kept unchanged.

Status: a proposal from the analyzer author for the owner. It changes no rule. The lock (`G1B_SCOPE_LOCK_vendure.md`) is unchanged and stays DRAFT. No gate draw, no analyzer run, no gate coverage. These are items 1 and 3 of the OPEN list in DECISIONS row bx (lock 13.2). Items 2, 4, 5, 6 and 7 of that list are not touched here.

## Part 1. S5 and `packages/core/dist`

### Facts (from the repository records and one new read-only check)

1. The e2e specs import `@vendure/core`, whose `main` is `dist/index.js`, and `e2e-common/vitest.config.mts` has no alias to source. So coverage cannot be collected without a built `dist`. The first spec attempt in the exploratory step failed for exactly this reason (ENVIRONMENT_RECORD_vendure.md, "Build order and the S5 consequence").
2. The lock says the harness asserts `dist` does not exist before analysis (2.3, S5), and 3.3 step 2 says build only `@vendure/common`. These two conflict with fact 1 for the coverage phase. They do not conflict if S5 is read as a condition on the moment the analyzer's Program is built; the lock does not say that, and I do not decide it.
3. `scripts/check-c1.mjs` implements S5 as two clauses: (a) the directory `packages/core/dist` does not exist, (b) the Program built from `packages/core/build/tsconfig.build.json` contains no e2e, spec or dist file of `packages/core`.
4. In the exploratory step, S5 was checked before the core build (dist absent): clause (a) true, clause (b) 0 files. After the build, `dist` exists in that clone.
5. New check, 2026-12-12, same script, same clone, same tsconfig, `dist` present: Program 715 files (715 before the build); clause (a) false as expected, clause (b) 0 e2e, spec or dist files; C1 all 19 entrypoints found once; S4 5,901 imports seen, 0 unresolved. The output file is in a scratch folder outside the repository. This is one clone, one tsconfig, Windows 10. It is exploratory and not gate evidence.
6. What fact 5 does not show: whether the analyzer's own file discovery could include `dist` files when `dist` exists. I did not run the analyzer and did not check its discovery rule against `dist`.

### Options (the owner chooses; none is applied)

| Option | What it means | Cost | Note |
|---|---|---|---|
| O1 two trees | Coverage is collected in a clone that has `dist`. The analyzer runs in a second clone of the same commit with no `dist`. S5 stays as written for the analyzer tree. | A second frozen install (the exploratory one took 262 s) and disk. | Needs a recorded check that `packages/core/src` is identical in both trees (tree hash). |
| O2 one tree, fixed order | Build, collect all gate coverage, then delete `packages/core/dist` (build output only), assert it is absent, then run the S5 check and the analyzer. S5 stays as written, evaluated when the analyzer's Program is built. | None. | Coverage cannot be re-collected after the delete without rebuilding. A tracked-file status check and the hash of `packages/core/src` are recorded before and after. |
| O3 change S5 | Drop clause (a), keep clause (b). | None. | Weakens a control that a gate run would rely on, and rests on fact 5, which covers one script and not the analyzer. I do not propose it. |

My recommendation: O2, because S5 protects the analyzer's input, the environment record already names "delete it" as the route, and it costs nothing. O1 is the stricter alternative if you prefer the analysis tree never to have held a build. In both, the S5 text would say when it is evaluated.

### If you choose O1 or O2, these places in the lock would need a wording change (not made)

2.3 (row on `dist`), 3.1 ("Core build" and "Needed before e2e" rows), 3.3 step 2 and the status paragraph, S5 in the stop-conditions table, and the first item of the OPEN row in 13.2.

## Part 2. Step maps (which tests stand for which steps)

### Facts

1. Lock 5.2: the journey owner writes the mapping from tests (by `describe` and `it` title) to steps before coverage is collected, and commits it with its hash. 5.3: many Vendure e2e files are stateful sequences, so a single test often cannot run alone.
2. The maps used so far (`env-record/stepmap-J1.json`, `-J3.json`, `-J4.json`, `-shopauth.json`) were chosen by me, one test per step, and not reviewed by anyone. They cover four specs (`shop-order`, `order`, `order-promotion`, `shop-auth`). Lock 5.1 proposes more driver specs than that (`payment-process`, `order-fulfillment`, and `promotion`, the last to be confirmed or removed by the journey owner). Which specs are drivers is part of what the journey owner writes.
3. Step purity in the exploratory run (three runs, same result): five of 19 steps contain another step's entrypoint in their delta (J3-S1, J3-S4, J4-S3, J4-S4, J2-S4b); the other 12 are clean. Without a baseline, J1-S1 and J1-S2a had no candidates. J4 has no baseline test of its own spec (it borrows the `shop-order` baseline).
4. The rules for baseline and cross-subtraction exist (lock 6.4a). They do not say which tests are chosen.
5. The owner has seen the candidate counts and the draws produced from my maps, and labeled changes in exploratory mode (8.4). Whether that affects who may write the gate maps is OPEN item 5 in 13.2.

### Options for who writes the gate maps (the owner chooses)

| Option | What it means | Note |
|---|---|---|
| S-A owner writes | The owner writes the mapping from test titles only, with a worksheet that lists the test titles of the candidate specs in file order and nothing else: no coverage, no candidate counts, no earlier maps, no analyzer output. | Follows 5.2 as written. The owner has already seen my maps and counts, so the independence argument is weaker than for a person who has not; this is the owner's call, not mine. |
| S-B someone else writes | A person who knows Vendure and has not seen the exploratory maps, counts or labels. | Strongest on independence; needs a person. |
| S-C keep my maps | The exploratory maps become the gate maps. | Contradicts 5.2 as written. I do not propose it. |

### Two points to fix before the mapping is written, proposed, not decided

- **No re-choosing after seeing coverage.** The writer supplies, per step, one primary test and at most one ordered fallback. The fallback is used only if the primary test fails in the 3.3 step 4 run (the exclusion of 5.2), never because of what the coverage of the primary contains. Otherwise purity results would feed back into the choice, which is a free parameter.
- **Eligibility of a test for a step** is judged by the existing rule (6.4a: an impure delta is cross-subtracted), not by a new filter.

### What I can prepare without deciding anything

A worksheet of test titles for the candidate specs, kept outside the repository (U10) and not committed. I have not made it.

## Not covered

The 2% cap on `u`, the seed for the 20-pair review sample, U18, and all thresholds (OPEN items 2, 4, 6, 7). No claim here that the analyzer is accurate; none that Vendure results are gate evidence.
