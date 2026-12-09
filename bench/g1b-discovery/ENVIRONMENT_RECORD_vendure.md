# G1b environment record, Vendure core (DRAFT, exploratory, not gate evidence)

Date: 2026-12-10. Authorized by the owner for the environment step only (environment step). No M4, no M5, no analyzer run, no ratification, no lock. All commands ran in a clone outside this repository (`<downloads>\g1b-env\vendure`); nothing in the pinned source was edited.

## State
- Clone: commit `13b5a596ca20c251c4e0005a091cc2d7354021e3`, shallow fetch of that single commit, `core.autocrlf=false`.
- Bun 1.4.4 (the version pinned by the repo's own `.github/actions/setup/action.yml`), installed locally in `g1b-env/tools`, not globally. Node 22.20.0.
- `bun install --frozen-lockfile`: exit 0, 2857 packages, 262 s. `bun.lock`, `bunfig.toml`, `package.json` hashes unchanged (`env-record/lock-hashes-before.txt`).
- Windows 10 (not Linux or macOS). Nothing here supports a cross-platform claim.

## Build order and the S5 consequence
- `@vendure/common` built (`lib/`), `@vendure/core` built (`dist/`), `@vendure/testing` built. Reason: the e2e specs import `@vendure/core` and the package `main` is `dist/index.js`; there is no alias to source (`e2e-common/vitest.config.mts`). The first spec attempt failed for exactly that reason (log kept outside the repo).
- **S5 check ran BEFORE the core build**, while `packages/core/dist` was absent. `dist` now exists in the clone. Any later check that needs the "no dist" state must delete it or use a second clone. Not decided here: the owner should confirm how S5 is to be applied once dist is needed for coverage (U-new).

## C1, S4, S5 (`check-c1.mjs`, record in `env-record/check-c1.json`)
- C1: all 19 entrypoints of R3 found, each exactly once.
- S5: `dist` absent at check time, 0 e2e/spec/dist files in the Program.
- S4: 5901 imports of the scope files seen, 0 unresolved (0 for `@vendure/common`).
- These are records, not a verdict; the Program was built from `packages/core/build/tsconfig.build.json`.

## e2e
- `shop-auth` spec, three runs without coverage: 50/50 passed each time, 23 to 32 s.
- Full e2e suite, no coverage, Windows, sql.js default: 131 spec files, 128 passed, 1 skipped, **2 failed**; 2600 tests passed, 10 failed, 25 skipped; 462 s (`env-record/full-e2e-log.txt`).
  - `cache-service-redis.e2e-spec.ts`: 9 of 18 failed (tag invalidation assertions, for example expected undefined, received a value). The spec's own availability check found a Redis at 127.0.0.1:6379, so it ran; whose Redis that is was not examined.
  - `custom-fields.e2e-spec.ts`: 1 of 122 failed (`validation > invalid datetime`, "Should have thrown").
  - Both failed again when run alone (9/18 and 1/122), so they are not caused by parallel files. No cause was determined. The journey specs (`shop-auth`, `shop-order`, `order`, `order-promotion`) are not affected.

## M-a dry run on `shop-auth` only (5 of 19 steps, journey J2), three coverage runs
- The hook (`coverage-hook.mjs`, copied unchanged, config copy `env-record/vitest.cov.config.mts`, kept outside the Vendure tree) produced one coverage file per phase: 102 meta entries per run for 50 tests; `NODE_V8_COVERAGE` survived the vitest pool.
- I3a: 30/30 exact in all three runs (dry-run seed 7, NOT a gate seed; the reserved gate seeds were not used).
- I3b: 0 unmapped in-scope functions in all three runs.
- I1 (one pair, J2-S1 vs J2-S2): pass. Each step's delta contains its own resolver method and not the other's; the boot entry contains neither.
- I4 (three runs, 50 tests): 11 tests have differing deltas, each by 1 to 3 functions (union minus intersection). The must-reach rule takes the intersection of three runs, so these are dropped, not hidden. Mapped steps affected: J2-S3 (1 function).
- I2 (state leak from an earlier test): NOT done; needs a designed pair of tests.
- Finding: the J2-S4b step map entry (`resetPassword works with valid token`) also executes `login` and `logout`, because the test body calls them. Step purity must be reviewed per test before must-reach selection.
- Setup bucket: 1194 functions in run 1.

## M-a dry run, J1/J3/J4 (exploratory; three runs per spec; step maps in `env-record/stepmap-J*.json`, loop in `run-cov.sh`)
- Specs: `shop-order` (J1 steps plus J4-S2, J4-S3), `order` (J3), `order-promotion` (J4-S1, J4-S4). All tests passed in all nine runs. The setup bucket is per spec, not per journey, so J4 is split across two specs.
- **I3a did not reach 30/30 in any of the nine runs**: J1 29, 27, 28; J3 28, 29, 29; J4 29, 27, 26 (runs 1, 2, 3). The not-exact samples seen in run 1 were arrow functions inside decorators (`__decorate.eager`, `__decorate.onDelete`, name-mismatch) and a getter (`common/nestjs-graphql-internals.ts:14`, no function node at the line). Not tuned, not re-drawn.
- I3b: J1 and J3 zero unmapped in-scope functions; J4 26 (12 anonymous needs-review, 8 tool-generated with no source counterpart, 6 src-written candidates).
- I4: tests with a differing delta across the three runs: J1 83 of 104, J3 76 of 95, J4 73 of 73, mostly 1 to 3 functions.
- Candidates per step after intersection of three runs and removal of the setup bucket (before any draw): J1-S1 0, J1-S2a 0, J1-S2b 2, J1-S3 33, J1-S4 56, J4-S2 6, J4-S3 23, J3-S1 24, J3-S2 63, J3-S3 53, J3-S4 16, J3-S5 33, J4-S1 38, J4-S4 23. J1-S1 and J1-S2a have none because everything their tests execute also runs in the setup bucket of the spec.
- Open for the owner: how to match decorator arrow functions in the mapping (the I3a rule is 30/30), and what to do with steps that have 0 candidates (another representative test, another setup-bucket definition, or not evaluable).

## After U23 and U24 (owner accepted my proposals 2026-12-10; scripts changed, conversions re-run on the same coverage, nothing re-executed on Vendure)
- `coverage-to-functions.mjs`: status `matched-decorator-position` (U23). I3a now 30/30 in 5 of the 9 runs (J1 r1; J3 r2, r3; J4 r1, r3). Remaining misses: `common/nestjs-graphql-internals.ts:14` and `:17` (TypeScript re-export getters, no source function), `BaseApiKeyStrategy@175` and `JobEntityResolver@11` (implicit class constructors). My earlier statement that the three misses were accessors was wrong; they are re-export getters.
- `must-reach.mjs --baseline-test` (U24): J1 and J3 candidate counts in lock U24. J4 (`order-promotion`) has no baseline test.
- Outputs of the re-run are outside the repository (`g1b-env/cov2`).

## After U23a and U24a (same day; conversions re-run again on the same coverage, outputs in `g1b-env/cov3`)
- I3a 30/30 in 9 of 9 runs, sample seed 7 unchanged. Statuses used besides `exact`: decorator position (U23), re-export getter and implicit constructor (U23a). Caution: U23a was written after the failures were seen and tested on the same sample; one seed only.
- Must-reach candidates with baselines (J1 and J3 from their own specs, J4-S1 and J4-S4 from the `shop-order` baseline): J1-S1 233, S2a 145, S2b 205, S3 258, S4 246, J4-S2 170, S3 215, J3-S1 476, S2 232, S3 235, S4 595, S5 174, J4-S1 206, J4-S4 187.
- Still open: I2, U15a, review of the e2e step maps and baseline choices, step purity (J2-S4b also calls login and logout), the two failing e2e specs.

## Not done
I2, U15a threshold, pools, draw, hop-distance, labeling, analyzer, M4/M5. The e2e step maps were chosen by me (one clean test per step) and not reviewed by anyone.

## Pools (`pools.mjs`, no seed involved; files kept outside the repository in `g1b-env/pools`, summary with hashes in `env-record/pools-summary.json`)
- Run on the first coverage run of J1, J3, J4 (converted with U23, U23a) and J2: 585 in-scope files, 3231 function-like declarations in scope, 779 reached functions, 0 missing entrypoints.
- Pool sizes: leaf 249, middle 221, implementation 574, cosmetic 779, types 78, unrelated 2337. Enough for the planned 8, 6, 4, 4, 4, 4 changes.
- "Reached" comes from one run of the single test chosen per step, so the leaf and middle pools depend on those test choices (mine, not reviewed). The unrelated pool is only a necessary condition; chains still have to be documented by the labeler.
- Nothing drawn. The draw needs the exploratory seed (U21), which the owner registers.

## Exploratory draw (2026-12-10; seeds registered before drawing, see lock U21 and DECISIONS aa)
- Must-reach: seed 20270101, 3 per step, 19 steps, 57 symbols. Changes: seed 20270102, 30 changes (leaf 8, middle 6, implementation 4, types 4, cosmetic 4, unrelated 4), 570 (change, step) rows in the blind label sheet. Candidate lists were converted again with the I3b rule for the unrelated pool (3 files, 20 candidates removed). Hashes of draws and sheets: `env-record/draw-hashes.json`; the files themselves are outside the repository in `g1b-env/draws` and `g1b-env/labeling`.
- Blind label sheet: `g1b-env/labeling/EXPLORATORY-labels-blind.csv`, no coverage column. The analyzer author does not fill it.
- Hop-distance (U22) for the 57 selected symbols: 47 found in the call-edge graph, 10 not found (no function head at the mapped line), 15 have a path over resolved direct calls (hops: 2 for 3 symbols, 3 for 5, 4 for 2, 5 for 4, 7 for 1), 42 have none. "No path" is not "unreachable": dispatch through the NestJS container, strategies and the event bus is not crossed. The first version of `hop-distance.mjs` missed constructors, getters and anonymous functions; it was fixed and the report regenerated.
- Pool and candidate sizes are in `env-record/predraw/`. Not done: I2, U15a (no cap set; owner decision), the owner's blind labeling, freeze, analyzer, M4, M5.

## I2 and step purity (exploratory, 2026-12-10; run on existing coverage plus one extra run, no analyzer)
- I2 by running a later test alone: `shop-auth` "verification succeeds with password and correct token" run with `-t` fails (`$token` of required type was not provided): it needs the token produced by an earlier test. Per lock 6.3 such a test cannot be checked this way. Coverage counters are reset by every `v8.takeCoverage()`, so the earlier test's executed functions do not carry into the later delta by construction; what remains open is work that finishes asynchronously after a test ends (the 1 to 3 function differences of I4 are consistent with that, not proof).
- **Step purity finding.** For every step, the presence of other steps' entrypoint functions in its delta (three runs, same result each time):
  - `J3-S1` contains J1-S2a, J1-S2b, J1-S3, J1-S4 and J2-S3 entrypoints; `J3-S4` contains J1-S1, J1-S2a, J1-S2b, J1-S3 and J2-S3. The chosen admin tests build their orders through the shop API inside the test body.
  - `J4-S3` contains J1-S1; `J4-S4` contains J4-S1; `J2-S4b` contains J2-S3 (login). The other 12 steps contain no foreign entrypoint.
  - Consequence: functions that really belong to another step become must-reach candidates for these five steps. This is a property of the step maps I chose (one test per step), not of the rules. Not corrected, not filtered; the owner decides (for example choosing other tests, or subtracting the deltas of the foreign steps). The draw already made used these candidates.

## Repeated draw after U25 (same seeds; the first draw and its label sheet are SUPERSEDED)
- Reason: the step-map correction changed the candidate lists and the "reached" set (my prefix matching had merged two tests for J4-S4; two steps got cleaner tests; J3-S1 and J4-S3 cross-subtracted). No test was re-run; the recorded per-test coverage was converted again (`g1b-env/cov5`). I3a is 30/30 in 12 of 12 runs (seed 7, one seed, rules written after seeing failures).
- Candidate counts: J1-S1 233, S2a 145, S2b 205, S3 258, S4 246, J4-S2 170, J4-S3 36 (was 215), J2-S1 83, S2 56, S3 58, S4a 39, S4b 208, J3-S1 42 (was 476), S2 232, S3 235, S4 266, S5 174, J4-S1 206, J4-S4 181. Pools: leaf 286, middle 204, implementation 574, cosmetic 791, types 74, unrelated 2309.
- Draw: seeds 20270101 (3 per step, 57 symbols) and 20270102 (30 changes, 570 sheet rows). 10 of the 30 changes are the same as in the first draw; 20 differ. Hashes in `env-record/draw-hashes-2.json`; the first draw is kept outside the repository in `g1b-env/superseded/` and its hashes stay in `env-record/draw-hashes.json`.
- The current blind label sheet is `g1b-env/labeling2/EXPLORATORY-labels-blind.csv`. A sheet filled from the first draw does not apply.
- Hop-distance: 46 of 57 symbols found, 16 with a path over resolved direct calls (1 to 7 hops), 41 none.

## Causes of the two failing e2e specs (found 2026-12-10, read-only checks plus one extra run; nothing in the Vendure tree or the machine was changed)
- `custom-fields` `validation > invalid datetime`: **time-zone dependent.** The test expects an error for the value `2019-01-01T05:25:00.000Z` against a minimum written without a zone (`2019-01-01T08:30`), which only holds when the machine zone is at or behind UTC. This machine is Asia/Saigon (UTC+7). Run with `TZ=UTC`, the spec passes: 122 of 122. So it is an environment property, not a Vendure defect found by this work.
- `cache-service-redis`: a Redis for Windows server (`redis-server.exe`, Redis **3.0.504**, running as a service on 127.0.0.1:6379) is present on this machine; the spec found it and ran. The plugin documentation in the pinned checkout says it requires Redis 3.2 or later (its tagged writes run a Lua script). That matches the 9 failing tag-invalidation tests but I did not prove the mechanism; I only ran `INFO server` on the service, no other command, and did not stop or change it.
- Neither spec is part of any journey. With `TZ=UTC` and a Redis of at least 3.2 (or the Redis tests skipped) the baseline would likely be 131 of 131, but that was not run.

## After U15a (must-reach draw repeated, same seed 20270101; the change draw and its label sheet are unchanged)
- `u` per step: 0 in 17 of 19 steps, maximum 0.59% (J4-S1, J4-S4; two `src-written-candidate` functions each); the 2% cap was not reached. Three files with a `src-written-candidate` unmapped function are excluded from must-reach (all journeys) and from the unrelated pool: `cache/cache-ttl-provider.ts`, `common/configurable-operation.ts`, `config/system/in-memory-cache-strategy.ts`.
- 12 steps lost 1 to 4 candidates (26 in total); hashes in `env-record/predraw3/`. The labeled-change pools did not change, so `labeling2/EXPLORATORY-labels-blind.csv` still applies.
- Must-reach draw: 57 symbols again, but only **27 of the 57 are the same** as in the previous draw. Removing even one candidate from a sorted list changes the shuffle of that step, so the selection moves although the seed did not. The earlier must-reach draw (`draws2`) is superseded by `draws3`; hashes in `env-record/draw-hashes-3.json`. Hop-distance v2: 46 found, 17 with a path.

## Baseline B and script self-test (2026-12-10; no analyzer, no Vendure change)
- `baseline-b.mjs` run on the 30 drawn changes and the 19 entrypoints: baseline B (static import closure, type-only imports included) reports **532 of 570 pairs**. 28 of 30 changes are reported on at least one step; all leaf, middle, implementation, types and cosmetic changes are reported on every one of the 19 steps, the 4 unrelated changes on 38 of 76 pairs. Static imports from the resolvers reach almost every file, so baseline B is close to "everything is affected"; G1b-6 compares against that. Output: `g1b-env/labeling2/EXPLORATORY-baseline-b.json` (outside the repository).
- New `scripts/selftest.mjs`: 20 checks on synthetic fixtures with answers computed by hand (G1b-1 to G1b-6 and G1b-D, evaluability, hash refusal, exploratory output without status, label validation and join, i4). All pass. Found and fixed a real defect with a dry join on the actual run files and synthetic all-`not-impacted` labels (kept in a temporary directory, not the owner's sheet): `labels.mjs join` looked steps up by journey prefix, so J4-S2 and J4-S3, whose coverage is in the J1 runs, were all `not-executed`. It now finds each step in whichever group of runs holds it (exactly one) and has a test for it. With the fix, 93 of 570 pairs are `executed`.
- Still not exercised on real analyzer output: `evaluate-g1b.mjs` (no adapter, no M4 or M5).
