# Report: why the workspace root of dry run attempt1 has 26 unmapped functions, 0 mapped keys, and u = 1.0

Read-only; protocol `PROTOCOL_ws_root_unmapped_investigation.md` and script fixed in commit `7e85104` before the run; one run, no failed lap. Full output (outside the repository): `g1b-env/baseline-dryrun-investigation/ws-root-unmapped/investigation.json`, sha256 `39395629445b3666e044e1f07620cbe51007984b4b92b419b5994dbe9e8dba38`. attempt1 and its hashes were not touched. Nothing here approves a baseline or is gate evidence; no rule, converter or sample was changed.

## The chain for the 26 functions (hypotheses H-A to H-D, table T1 to T3)

1. **V8 URL.** In `order-promotion` (all three runs) 12 scripts under `baseline-workspace/packages/core/src` executed functions; in `shop-auth` none did. These are files that `order-promotion.e2e-spec.ts` reaches through its own relative imports (four `../src/...` imports) and what those files import in turn. Each of the 12 files has a byte-equal copy under the clone's `src`. In none of the six runs was any script under the **clone's** `src` executed.
2. **Source map.** All 12 scripts have **no** entry in the source-map cache of the recorded coverage (0 of 12 with entry in every run). So no source path can be derived for them; the converter's own label for this is `no-source-map-cache-entry`.
3. **Source path.** By contrast, the 522 to 539 scripts of the built package (`packages/core/dist/...`) all have an entry, and the first source of each map resolves into the **clone's** `src` (539 of 539, 522 of 522, 522 of 522 in `order-promotion`; 517, 497, 497 in `shop-auth`). The first three built scripts in the sample are shown in the output with URL, map source and resolved path. This is where all mapped keys come from (E0).
4. **Why the workspace root.** The converter decides an unmapped function by the **script path**: a function is "in scope" if its script file is under the scope root. The 12 scripts are under the workspace's `src`, so the conversion with the workspace as scope root counts their 26 functions as unmapped in-scope functions; for the conversion with the clone as scope root neither the script path nor any map target is under the clone's `src`, so those functions are skipped (clone-root unmapped 0, `i3b` empty). The workspace root has 0 mapped keys because nothing it owns has a source map; everything with a map points into the clone.
5. **Cross-check.** The raw count of such functions equals the conversion's `unmappedInScopeCount` (26) in all six runs (table T2). 26 functions: in-memory cache strategy (get, set, delete, invalidateTags, the class and an anonymous function), the cache TTL provider, the configurable-operation base, the promotion-action base classes, three promotion action files, the permission definition, constants, error, logger and i18n-error files. 20 of them appear only in the gap (module load), 6 appear in at least one test phase; 4 of those 6 (cache TTL provider `getTime`, in-memory cache strategy `get`, `set`, `delete`) are in the step lists (J1-S1, J4-S1, J4-S2, J4-S4), the other 2 ran in tests that belong to no step.

Status: **H-A supported, H-B supported, H-C supported, H-D supported** (T1 to T3, T2 cross-check consistent in all six runs).

## Same as before the workspace existed (H-E, table T4)

The unmapped set of the workspace-root conversion equals the exploratory in-place conversion of the same spec and run number: same function keys (0 only in one, 0 only in the other), same 26, same cause counts, same three source-written files, in all three `order-promotion` runs; both are 0 in `shop-auth`. **H-E supported.** The workspace did not create these functions; moving the copies moved them to another root. What is new is only that the other root has nothing mapped, so its share is 1.0.

Why `shop-auth` has none: its single `../src/...` import is used as a type (`as PasswordValidationError` at the lines found), the import is erased and no script is loaded (consistent with T1; not shown for every use).

## How u is used (H-F, table T5)

- The merge hands `must-reach.mjs` the **maximum** of the clone-root and workspace-root u per step. For `order-promotion` steps that is 1.0 (workspace root: 0 mapped, 2 or 4 unmapped); clone root 0; `shop-auth` 0 for both.
- In `must-reach.mjs` u is read in one place, the `--u-cap` stop (line 57), and copied to the summary. The runner passed **no** `--u-cap`. So u did not change any candidate set. **H-F supported.**
- A descriptive combined value (unmapped functions of both roots over merged mapped keys plus unmapped; not a protocol quantity, named D1) is 0.0055 to 0.0074 for the four `order-promotion` steps and 0 for `shop-auth`, the same size as the exploratory in-place value (0.005 to 0.007). The 1.0 is an artifact of an empty root and says nothing about how much of a step's execution is unmapped.

## How far E4 stands (H-G, table T6)

- Candidate sets recomputed by `must-reach.mjs` from the clone-root conversions alone, with the same I3b file list as attempt1 (V1): **identical to attempt1 in all 23 step lists** (five blocks); u and the workspace-root conversion play no part.
- The one dependence that does exist is the I3b file exclusion: three files with source-written unmapped functions (cache TTL provider, configurable-operation, in-memory cache strategy) are removed from the candidates. That list comes from the workspace-root conversion (and, for `shop-auth` steps, from it too, because the list is global). Taking the list from the clone-root conversions only (V2) removes the exclusion for `order-promotion` and gives up to 3 more candidates per step (e.g. 396 against 393) and 1 to 2 more in `shop-auth` steps. **H-G supported.** The exploratory data used the same global exclusion, so E4's comparison with it is like for like.
- So E4 is usable as the descriptive comparison it was, with this reading: candidate sets do not depend on u; they do depend on the I3b file list, whose source (unmapped functions, only in `order-promotion`) is real and identical to the exploratory in-place runs. E4 is not usable as evidence about u, and no statement in it uses u = 1.0.

## 75 against 75 passed plus 1 skipped (H-H, table T7)

- `order-promotion`: preflight list 75; C5 count 73 pinned plus 2 added = 75; run total 76 = 75 passed + 1 skipped; the coverage hook recorded 75 test entries (a skipped test has none).
- The 76th is declared with `it.skipIf(!process.env.DB || process.env.DB === 'sqljs')(...)` (line 2028 of the copy, line 2018 of the pinned spec). It is the only `skipIf`, `skip` or `todo` in either spec. The C5 rule counts a call only when its callee is exactly `it` or `test` (line 55 of the check script), and a `skipIf(...)(...)` call has a different callee, so it is not counted; `vitest list` also did not list it (not in the list; the reason inside vitest is not shown by these data). **H-H supported for the count rule and the observation; the reason `vitest list` omits it is observed, not explained.**
- `shop-auth`: 53, 53, 53: no difference. All 73 + 2 and 50 + 3 pinned tests are present; nothing is missing.
- So the 75 of the preflight was not wrong, it counted the tests that can run here; the skipped test is the spec's own, skipped on the in-memory database used here (the spec comment says that the row-locking it tests needs a real database).

## Not shown

Whether the same 12 files would be mapped by another route (the source is the file itself, but the transformed positions are not in the recorded data), whether a gate run in another environment loads the same files, and anything about the added tests beyond attempt1.
