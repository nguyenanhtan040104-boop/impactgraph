# G1b preparation scripts (Vendure), DRAFT

Status: written 2026-12-10, **not run, not tested**. Only `node --check` (syntax) was executed. They support the DRAFT scope lock `../G1B_SCOPE_LOCK_vendure.md`; the lock is not approved, thresholds are not ratified, and running anything on Vendure still needs the owner's explicit authorization of the environment step (S11, U12, M4 and M5).

Rules they follow: no ImpactGraph import (scope lock 6.5); they read the pinned Vendure checkout and never change it; they write new files only and refuse to overwrite; they produce reachability evidence and mechanical pools, never `impact` labels (7.4).

| Script | Role | Scope lock |
|---|---|---|
| `lib.mjs` | Shared: sha256, ordinal sort, mulberry32 and partial Fisher-Yates, source-map VLQ decoding, reserved gate seeds | 7.2 |
| `draw.mjs` | Seeded deterministic draw. Gate mode accepts only the reserved seed for its purpose (20261210 must-reach, 20261211 change draw). Exploratory mode refuses those seeds. Writes the candidate list hash and algorithm text with the selection. | 7.2, 8.4, S13 |
| `coverage-hook.mjs` | Vitest setup file for M-a: `v8.takeCoverage()` between tests; records which coverage files belong to which test or to the setup bucket ("gap"). | 6.3 |
| `coverage-to-functions.mjs` | Coverage files to per-step executed, source-mapped functions; the setup bucket; the unmapped share `u` per step and file group; I3a (30-function seeded sample, must all be `exact`) and I3b (causes of unmapped in-scope functions). | 6.3, 6.6 |
| `must-reach.mjs` | Candidates per step from three runs: in the step delta in all three runs, not in the setup bucket of any run. No distance filter (U6). Does not draw. | 6.3, 6.4 |
| `pools.mjs` | Mechanical pools: leaf, middle, implementation, types, cosmetic, unrelated, using its own simple call resolution through the TypeScript checker. Reports entrypoints not found in the Program. | 7.2 |

## Known limits, stated up front

- **Unverified assumptions about the runtime** (checked only by the dry run, checks I1 to I4, not authorized): that the vitest pool keeps `NODE_V8_COVERAGE` in the worker process; that Node writes `source-map-cache` for the swc-transformed modules and its `data` is the parsed map; the hook order between the setup file and the spec's own `beforeAll`/`beforeEach` (decides what lands in "gap" versus "test"); that `currentTestName` matches the keys in the step map.
- **`pools.mjs` call resolution is deliberately partial.** Calls to interface or abstract members, any-typed receivers and unresolved symbols are not edges; they are counted in `unresolvedCallCount`. "Leaf" therefore means "no resolved in-scope callee", not "no outgoing calls". The "unrelated" pool is a necessary condition only; the labeler must still document the absence of a chain (7.2). The framework dispatch listed in scope lock 9.2 is exactly what these pools cannot see.
- **Function matching** in `coverage-to-functions.mjs` uses the mapped line and the function name; V8 names for some constructs (decorated members, class fields) may not match, and those show as `name-mismatch` or `no-function-node-at-line`, which is what I3a is meant to expose.
- `typescript` is imported from this repository's dependencies (the compiler API version ImpactGraph uses), but this is the compiler, not ImpactGraph.

## Not written yet

- **Hop-distance report** (scope lock 6.4: reported separately, shortest static call distance from the entrypoint, computed independently of ImpactGraph). Needs a decision on method first (U22).
- **The `reachable` column joiner and label CSV generator** (7.4): needs the drawn change list and the labeling format.
- **A C1 checker** for the Program membership of every entrypoint: `pools.mjs` already reports entrypoints it cannot find, but a standalone check is not written.
- **The G1b metric evaluation script** (G1b-1 to G1b-6, G1b-D): depends on analyzer output, so it waits for M4 and M5 and the freeze of the labels.
- **The M-a check driver** for I1, I2 and I4 (comparisons of deltas between tests and across three runs): the data is produced by the scripts above; the comparison script is not written.

## Order of use once authorized (nothing here is authorized)

`coverage-hook.mjs` in a copy of the e2e vitest config outside the Vendure tree, three runs per journey, `coverage-to-functions.mjs` per run, `must-reach.mjs` per journey, `pools.mjs` over all journeys, then `draw.mjs` with the registered seeds, then labeling (independent labeler for a gate run; exploratory mode in 8.4 otherwise).
