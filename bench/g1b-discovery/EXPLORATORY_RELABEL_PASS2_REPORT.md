# G1b EXPLORATORY relabel pass 2: report (CLAUDE-AUTHORED, not independent)

**Status.** EXPLORATORY and CLAUDE-AUTHORED on every row. Not gate evidence. No pass, fail, GO, CONDITIONAL GO or NO-GO. No threshold, scope or seed was changed. The G1b lock stays DRAFT. The author of pass 2 is the same AI session family that wrote the analyzer and pass 1, so pass 2 is not an independent labeler and not a second reviewer in the sense of the scope lock. Agreement between the two passes says how stable one author's reading is. It says nothing about whether the labels are correct.

Record: DECISIONS row aw.

## 1. How pass 2 was made
- Same 30 changes and the same 19 journey steps (570 rows), blank sheet `EXPLORATORY-labels-blind.csv`.
- Blind: before pass 2 was finished I did not open pass 1, its filler script, any coverage or `reachable` data, or any ImpactGraph output. The analyzer was not run for pass 2.
- Source: the pinned Vendure checkout (read only). Call chains were followed by reading the code (global guard, resolvers, services, state machines, event bus, entity constructors, list query builder). No Vendure source text was copied into the repository (U10): this report holds symbol names, file paths and counts only.
- Output file (kept outside the repository, as for pass 1): `EXPLORATORY-labels-CLAUDE-AUTHORED-pass2.csv`, sha256 70261ae2f2ef755c1e0b6b6a777e5f542cf727432038da7ba26267792f826778.
- `labels.mjs validate` (structure only): 570 rows, 0 problems. No freeze, join or analyzer run was done.

## 2. Counts
| | pass 1 | pass 2 |
|---|---|---|
| impacted | 119 (80 marked unsure) | 46 (3 marked unsure) |
| not-impacted | 451 | 524 |

Both passes: impacted 45 rows. Agreement 495 of 570 (86.8 percent). Cohen kappa 0.486 (descriptive only, the two passes are not independent).

## 3. The 75 rows where the passes differ
Pass 1 impacted, pass 2 not-impacted: 74 rows. Pass 1 not-impacted, pass 2 impacted: 1 row.

| Change | Rows | Direction | Reason for the difference |
|---|---|---|---|
| C19 TypeTree, C20 TransactionMode, C21 HasCustomFields | 19 each (57) | pass 1 impacted, pass 2 not | Pass 2 applied one rule to all type changes: a type is erased at compile time, so no runtime effect. This rule is too coarse, see section 4. |
| C05 Administrator.constructor | 5 (J3 all steps) | pass 1 impacted | Pass 2: the entity is hydrated from database columns, a constructor change shows nothing to the user. |
| C06 PromotionTranslation.constructor | 4 (J4 all steps) | pass 1 impacted | Same reasoning as C05. |
| C17 GlobalSettings.constructor | 4 (J1-S1, J1-S4, J3-S2, J4-S2) | pass 1 impacted | Same reasoning as C05. |
| C07 OrderLineEvent.constructor | 4 (J1-S1, J3-S4, J4-S2, J4-S3) | pass 1 impacted | Pass 2: the event is published on these paths but core has no subscriber, so no user-visible effect. |
| C08 OrderStateMachine.getInitialState | 1 (J1-S1) | pass 2 impacted | Pass 2: the first add-to-cart creates the order through this call; pass 1 did not mark it. |

The other 495 rows agree, including all four cosmetic changes (always not-impacted), the four unrelated changes, C01, C02, C03, C09, C12, C13 and C29.

## 4. Known weakness of pass 2 (stated, not corrected)
After finishing pass 2 and comparing, I checked who consumes C19 and C20 at run time. `TypeTree` is built and consumed by `GraphqlValueTransformer`, which the id-codec plugin, the id interceptor and the asset interceptor call on every request. `TransactionMode` is read by the transaction interceptor for every transactional mutation. A shape change to these types changes what those consumers receive, so the blanket "erased type, not impacted" rule of pass 2 is wrong for at least C19 and C20. `HasCustomFields` (C21) is implemented by many entities and was not examined consumer by consumer.

Pass 2 was left exactly as authored, because the hash above is recorded and editing it after seeing pass 1 would break the blind. If the owner wants a corrected pass, it should be a separate pass 3 file with its own hash, with a per-type consumer check written first.

The constructor and event rows (C05, C06, C07, C17) are a judgement about whether a changed constructor is visible to the user; pass 1 and pass 2 chose differently. Neither choice is verified by running anything.

## 5. What this does and does not show
- The two passes agree on the clearly call-chain based changes (access check, request context, state machines, refund) and differ almost entirely where the guide leaves room: how to treat type shape changes and entity or event constructors.
- It does not show that either set of labels is right, and it does not show anything about impact accuracy of the analyzer. The analyzer was not run on pass 2, so no comparison of analyzer output with pass 2 exists.
- Unsure rows in pass 2: three (C29 at J4-S2, J4-S3, J4-S4), because whether an active promotion action exists there depends on data not fixed by the journey.
