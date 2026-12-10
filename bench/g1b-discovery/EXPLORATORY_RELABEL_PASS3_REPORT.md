# G1b EXPLORATORY relabel pass 3: report (CLAUDE-AUTHORED, not independent, not blind)

**Status.** EXPLORATORY and CLAUDE-AUTHORED on every row. Not gate evidence. No pass, fail, GO, CONDITIONAL GO or NO-GO. No threshold, scope or seed was changed. The G1b lock stays DRAFT. Pass 3 is **not blind**: it was written after I had compared pass 2 with pass 1, so it is a correction of pass 2, not a third independent reading.

Record: DECISIONS row ax. Follows `EXPLORATORY_RELABEL_PASS2_REPORT.md`, section 4.

## 1. What pass 3 changes
Pass 3 starts from pass 2 and changes only the four type changes C19 to C22. All other 494 rows of C01 to C18 and C23 to C30 are identical to pass 2 (the constructor and event rows C05, C06, C07, C17 and C08 were not re-examined; they keep the pass 2 choice and still differ from pass 1).

For each type I first looked for its run-time consumers in the pinned Vendure checkout, then labeled from what was found. Nothing was run; no analyzer, coverage or `reachable` data was used. No Vendure source text is in the repository (U10): symbol names, file names and counts only.

| Change | Run-time consumers found | Pass 3 label |
|---|---|---|
| C19 `TypeTree` | `GraphqlValueTransformer` builds and traverses it. `IdInterceptor` (global interceptor) calls it for the arguments of every resolver call, so all 19 steps reach it. The asset interceptor plugin (default asset strategy defines `toAbsoluteUrl`) and the id-codec plugin (only with a non-default id strategy) use the output tree. | impacted at all 19 steps. 9 steps with an ID argument are confident (wrong or missing ID decoding); 10 steps without an ID argument are marked unsure because the visible effect is only a failure of the traversal itself. |
| C20 `TransactionMode` | Read by `TransactionInterceptor`, branch on `auto` in `TransactionWrapper`. All 19 journey resolvers carry `@Transaction()`. | impacted at all 19 steps, confident. |
| C21 `HasCustomFields` | Only property read at run time: `entity.customFields` in the custom-field validation subscriber (every entity insert or update) and in the relation custom-field update helper. | impacted at all 19 steps, all marked unsure: every step writes an entity, but with the default configuration the visible effect is at most a log warning. |
| C22 `ExtendedListQueryOptions` | Only `ListQueryBuilder.build` (list queries). | not-impacted at all 19 steps (unchanged label, reason now says the consumer was checked). |

## 2. Counts
| | pass 1 | pass 2 | pass 3 |
|---|---|---|---|
| impacted | 119 (80 unsure) | 46 (3 unsure) | 103 (32 unsure) |
| not-impacted | 451 | 524 | 467 |

- Pass 3 against pass 2: 57 rows differ, exactly the C19, C20, C21 rows (19 each).
- Pass 3 against pass 1: 552 of 570 agree (kappa 0.899, descriptive only). The 18 remaining differences are C05 (5), C06 (4), C07 (4), C17 (4) where pass 1 says impacted, and C08 (1) where pass 3 says impacted. These are the unresolved judgement about constructors and events, see the pass 2 report section 4.

## 3. Limits
- Not blind, not independent, same author as the analyzer and passes 1 and 2. The high agreement with pass 1 is partly a consequence of that.
- C21 labels rest on a weak effect (log warning). Another reader could reasonably call them not-impacted. They are marked unsure for that reason.
- The default asset storage strategy was assumed for the asset interceptor path; the C19 label does not depend on it because the argument path alone reaches all 19 steps.
- Nothing here says anything about the accuracy of the analyzer. The analyzer was not run on pass 3, and no freeze or join was done.
- Pass 3 file (outside the repository): `EXPLORATORY-labels-CLAUDE-AUTHORED-pass3.csv`, sha256 e382cd213c070b8d347033ac8b6ee0f449e141be7679ee858b0b889958651816. Structure validation: 570 rows, 0 problems.
