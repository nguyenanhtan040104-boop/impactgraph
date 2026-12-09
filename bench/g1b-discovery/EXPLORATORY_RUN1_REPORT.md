# G1b EXPLORATORY run 1: report (CLAUDE-AUTHORED labels, values only)

**Status.** EXPLORATORY and CLAUDE-AUTHORED on every line. Not gate evidence. No pass, fail, GO, CONDITIONAL GO or NO-GO. No threshold was applied or changed. The labels were written by the analyzer author (owner override, DECISIONS row ah) and are not independent; there is no second reviewer. A classification of impact accuracy cannot be drawn from this file.

Records: DECISIONS rows ah (override), ai (labels frozen), aj (run design), ak (run executed), al (reading of 21 pairs).

## 1. What was run
- Vendure core at commit 13b5a596ca20c251c4e0005a091cc2d7354021e3, Program from `packages/core/build/tsconfig.build.json`.
- Official CLI `impactgraph analyze --base HEAD`, unchanged, once per change (30 runs, all exit 0, 10 to 13 seconds each). Defaults: maxDepth 12.
- Journeys j1 to j4: 19 steps from `records/entry.json`, no criticality declared.
- One mechanical edit per change (recipes in `scripts/run-exploratory.mjs`, chosen by me; the lock gave none), applied in the pinned clone and reverted after each run; `git status` was checked before and after each run.
- Labels: `EXPLORATORY-labels-CLAUDE-AUTHORED.csv`, sha256 c940766b4f5837eda7398063d3b8a2605d03200d6bdcfff4dd1259fd2f2d4024.
- Output: `results-exploratory-run1/pair-table.csv` and `metrics.json` (ids and levels only; the raw outputs contain Vendure excerpts and are not in the repository, U10).

## 2. Counts (570 pairs)
Reported level against label, impacted / not-impacted:

| Reported level | impacted | not-impacted |
|---|---|---|
| confirmed | 16 | 6 |
| strongly_supported | 30 | 0 |
| potential | 0 | 0 |
| unknown | 1 | 15 |
| no-evidence | 72 | 430 |

No row had weak evidence or truncation by `maxDepth`.

By category (impacted pairs reported at any level / impacted pairs / pairs reported at any level):

| Category | Pairs | Impacted | Impacted reported | Reported any level |
|---|---|---|---|---|
| leaf | 152 | 49 | 16 | 37 |
| middle | 114 | 5 | 5 | 5 |
| implementation | 76 | 4 | 0 | 0 |
| types | 76 | 57 | 26 | 26 |
| cosmetic | 76 | 0 | 0 | 0 |
| unrelated | 76 | 4 | 0 | 0 |

With the 80 impacted pairs labeled `unsure` set aside: 39 impacted, 451 not-impacted; 15 of the 39 impacted pairs reported at any level; 11 of 17 confirmed pairs labeled impacted.

## 3. Pairs where the report and the label differ

### 3.1 Reported (any level) on a not-impacted label: 21 pairs
Listed with chains in the session and summarized in DECISIONS row al. Candidate reading by the labeler (not independent):
- 16 pairs: the path exists in the source and the label overlooked it or depends on the scenario (C03 and C07 on J2-S2, J2-S3, J2-S4b through session creation and `mergeOrders`; C08 on J1-S1, J1-S3, J4-S1 to J4-S4 and C03 on J4-S1 to J4-S4 through `getActiveOrder(..., true)` and order creation). Candidate class: labeling error.
- 5 pairs: C03 on J1-S2a, J1-S2b; C08 on J1-S2a, J1-S2b, J1-S4. The resolvers call `getActiveOrder` without the create flag; the analyzer path ignores the flag and carries a dynamic-dispatch hop at level unknown. Candidate class: true static limit.
- Without the 16: confirmed 16 / 0, unknown 1 / 5.

### 3.2 No-evidence on an impacted label: 72 pairs
| Change | Pairs | Why the label says impacted (my label basis, not checked against the analyzer graph) |
|---|---|---|
| C02 `internal_setRequestContext` | 19 (all steps) | Request context bound by the NestJS guard; dispatch by framework |
| C19 `TypeTree` | 19 (all steps) | Apollo plugin hook over every request |
| C21 `HasCustomFields` | 12 (the other 7 steps are reported strongly_supported) | TypeORM subscriber on every save |
| C01 `authorizedAsOwnerOnly` | 5 (J1-S1, J4-S1 to J4-S4) | Read only by the guard's strategy, not by the resolver; the 4 steps that read it in the resolver are reported strongly_supported |
| C05 `Administrator.constructor` | 5 (J3) | ORM hydration for history entries |
| C06 `PromotionTranslation.constructor` | 4 (J4) | ORM hydration with active promotions |
| C17 `GlobalSettings.constructor` | 4 | ORM hydration for stock checks |
| C29 `PromotionAction.constructor` | 4 (J4) | Configured action instances read at evaluation |

What the analyzer graph of each run shows (read from graph.json of run 1; names only, no source text; an observation, not a cause classification):

| Change | Incoming edges of the changed symbol in the graph | Consequence |
|---|---|---|
| C02 | calls from AuthGuard.canActivate and TransactionInterceptor.intercept only | No edge from any resolver to the guard or interceptor (framework-invoked) |
| C19 | references_type from GraphqlValueTransformer members only | No edge from a resolver to that class (Apollo plugin hook) |
| C05 | calls from AdministratorService.create, ensure-style bootstrap methods and ExternalAuthenticationService.createAdministratorAndUser | ORM hydration is not an edge |
| C06 | declaration edge only (no callers) | ORM hydration is not an edge |
| C17 | one call from GlobalSettingsService.initGlobalSettings | ORM hydration is not an edge |
| C29 | calls from the constructors of the three PromotionAction subclasses only | The instances are created in configuration code outside any function (reported by the analyzer as "top-level-module-code", never counted) |
| C21 | references_type from CustomFieldsValidationSubscriber and CustomFieldRelationService.getRelationPathsInInput | 7 steps reach the second one; the other 12 do not |
| C01 | 16 references (resolvers and others) | The 5 missed steps do not read it in the resolver; the guard path is framework-invoked (not traced edge by edge) |

Reading: for C02, C19, C05, C06, C17 and C29 the missing chain matches the documented non-counted dispatch kinds (framework routing, decorators, top-level module code) and ORM instantiation. Candidate class: true static limit, not an extractor defect, on the observation that the relevant edge does not exist in the graph. This is the labeler's reading, not independent, and the underlying impact labels are themselves `unsure` for all of them except C01 and C02. C21 and C01 were not examined further. Of these 72, 48 are labeled `unsure` (C05, C06, C17, C19, C21, C29); C01 (5) and C02 (19) are not.

### 3.3 Other observations
- All 76 cosmetic pairs are no-evidence; the analyzer recognized the edits as cosmetic.
- The 4 `unrelated` changes labeled impacted (C29, 4 pairs) are not reported at any level.
- The 30 strongly_supported pairs on impacted labels are C01 (4), C20 (19) and C21 (7).

## 4. Not done
- G1b-1 must-reach report, dispatch-dependent annotation, baseline B comparison and `evaluate-g1b.mjs` (needs reviewer annotations and a must-reach report that do not exist).
- Any second reviewer pass or agreement check (absent in exploratory mode).
- A second run in a new directory with corrected labels (not allowed to edit labels; S6).

## 5. Known weaknesses of this run
1. Labeler equals analyzer author; the labels already contain at least 16 pairs the author now reads as overlooked paths, so other label errors are likely.
2. 80 of 119 impacted labels are `unsure`, mostly constructor, type and framework-hook changes.
3. Edit recipes are mine and the edit is applied in the pinned clone (reverted each time), not in a scratch copy; the owner has not approved this separately.
4. A `void 0;` statement before `super(...)` is a compile error in derived constructors; the analyzer does not type-check, so the run is unaffected, but the recipe is not a realistic code change.
5. Only one run, one edit per change, one platform (Windows).
