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
- Full e2e suite (131 specs): NOT run yet.

## M-a dry run on `shop-auth` only (5 of 19 steps, journey J2), three coverage runs
- The hook (`coverage-hook.mjs`, copied unchanged, config copy `env-record/vitest.cov.config.mts`, kept outside the Vendure tree) produced one coverage file per phase: 102 meta entries per run for 50 tests; `NODE_V8_COVERAGE` survived the vitest pool.
- I3a: 30/30 exact in all three runs (dry-run seed 7, NOT a gate seed; the reserved gate seeds were not used).
- I3b: 0 unmapped in-scope functions in all three runs.
- I1 (one pair, J2-S1 vs J2-S2): pass. Each step's delta contains its own resolver method and not the other's; the boot entry contains neither.
- I4 (three runs, 50 tests): 11 tests have differing deltas, each by 1 to 3 functions (union minus intersection). The must-reach rule takes the intersection of three runs, so these are dropped, not hidden. Mapped steps affected: J2-S3 (1 function).
- I2 (state leak from an earlier test): NOT done; needs a designed pair of tests.
- Finding: the J2-S4b step map entry (`resetPassword works with valid token`) also executes `login` and `logout`, because the test body calls them. Step purity must be reviewed per test before must-reach selection.
- Setup bucket: 1194 functions in run 1.

## Not done
Remaining 14 steps' step maps, J1/J3/J4 coverage (their specs: shop-order, order, order-promotion, fulfillment), I2, U15a threshold, full e2e baseline, pools, draw, labeling, analyzer, M4/M5.
