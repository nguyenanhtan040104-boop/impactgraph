# G1b Gate `run-2` Final Report — Vendure Core (2026-12-16)

> **HONEST TERMINAL STATUS:** **STOPPED AT S10 (4/20 disagreements > 2/20) — NOT A CLEAN GATE PASS.**
> Under the owner's blanket delegation of 2026-12-16, the full remaining pipeline (R Pass 2, `packages/core/dist` deletion + S5/C1/S4 verification, 80 official `impactgraph analyze` CLI runs, R Pass 3 dispatch check, and `evaluate-g1b.mjs --mode gate`) was completed on the **frozen, unedited labels** for complete diagnostic visibility. On the frozen labels, **G1b-1, G1b-2, and G1b-6 FAILED**, **G1b-3 was NOT-EVALUABLE**, and **G1b-4a, G1b-4b, G1b-4c, G1b-5, and G1b-D PASSED**. No GO or CONDITIONAL GO is claimed.

## Required Disclosures (Carried into Every Report)

1. **Amendment A1 (lock 8.5 rule 12):** "The labeler and the second reviewer were separate AI chats under amendment A1 (DECISIONS row bs), adopted after the exploratory results were seen. This does not satisfy the requirement of 8.1 that the labeler and the second reviewer be two different people, and it is not human review. The two chats may share a model family, so their independence is weaker than that of two people." Specifically, `G1b-L-gate` (`6ca1c873-9ae6-4e6c-ab5c-cb6d0e4c7f91`) and `G1b-R-gate` (`de57fa1f-ae6f-491c-a2e4-84dafd687b7e`) ran as two separate isolated subagent sessions in Antigravity on the same model family; isolation rested on instruction and opened-file records, not a technical barrier (row ep).
2. **U18 (DECISIONS row em):** "Chats L and R read the pinned Vendure checkout under the owner's risk-accepted policy (DECISIONS row em, lock U18). No person competent in licensing or law has reviewed this project's use of Vendure material; legal compliance is unverified; the review behind the policy was done by AI."
3. **AI Step Map (lock 5.2b, DECISIONS rows cg, ch, ed):** The 19-step map was chosen by an AI chat (`gpt-6.1-sol`) under an amendment adopted after exploratory results, with a narrow non-blind completeness check only (`ai-step-map/COMPLETENESS_REVIEW.md`), not by a human S-B writer or Vendure expert. Known limits travel with it (J1-S1 and J4-S2 share one test; J3-S3 covers shipping without delivery; J4-S3 removes a line without proving promotion recalculation).
4. **Thresholds (DECISIONS row ce):** G1a and G1b thresholds were confirmed unchanged prospectively after viewing exploratory results; they were not prospectively pre-registered before exploratory runs.
5. **Prior Stopped Run & Converter Amendment (DECISIONS rows er, es):** Gate `attempt-1` (in `g1b-env/gate-runs/attempt-1`) stopped honestly at I3a under H1 (`29/30` on 7/12 clone-root conversions under seed `20261213`, report `GATE_ATTEMPT1_I3A_STOP_REPORT.md`). Per lock 6.3a H1, `run-2` (`g1b-env/gate-runs-v2/attempt-1`) ran separately after registering three distinct converter statuses (`matched-qualified-v8-name`, `matched-anonymous-at-line`, `matched-enum-declaration`) and new I3a seed `20261215` (burning `20261213`).
6. **Owner Blanket Delegation (2026-12-16):** `run-2`, `u-decision: no cap` (row eu), post-S10 diagnostic continuation (row ex), and official analyzer execution (row ey) were executed under the owner's blanket delegation of 2026-12-16.
7. **Platform & Scope:** Executed on Windows (`Node v22.20.0`, `Bun 1.4.4`, Vendure commit `13b5a596ca20c251c4e0005a091cc2d7354021e3`, ImpactGraph commit `7e562ed2abf52b259dbc20e711aaa077bfd5b325`). No cross-platform claim is made.

---

## 1. Gate Execution Summary & Stop Conditions

| Stage | Rule / Script | Outcome | Record / Hash |
|---|---|---|---|
| `attempt-1` (prior run) | Lock 6.3a H1, seed `20261213` | **STOPPED (H1: 7/12 at 29/30)** | Row `er`, `GATE_ATTEMPT1_I3A_STOP_REPORT.md` |
| `run-2` Environment & Build | `clone-check`, `src-tree-hash`, C1–C6, Bun 1.4.4 install & build | **PASS** (981 `src` files, C1–C6 `allPass: true`) | Row `et` |
| `run-2` Coverage & I3a | 12/12 runs exit 0; 18 conversions; seed `20261215` / `20261214` | **PASS (12/12 evaluated 30/30, 6 pool-0 N/A)** | `i3a-across-roots.json` `cdff7f1a...` |
| `run-2` `u` Report & Cap | `u-report.mjs --mode gate` (84 rows: 57 clone `u=0`, 12 ws `u=1`, 15 ws `u=null`) | **Locked; `u-decision: no cap` (row `eu`, committed HEAD)** | `u-report.json` `c50c6e56...` |
| Must-Reach & Pools (S2, S7) | Seeds `20261210` (57 symbols) & `20261211` (30 changes); 71–437 cands/step | **PASS (0 missing entrypoints, 0 pool shortfalls)** | Row `ev` |
| L Blind Labeling (U3b opt 2) | `G1b-L-gate` (570 rows, no `reachable`); `labels.mjs validate` & `join` | **PASS (0 problems; 126 impacted, 444 not-impacted, 65 unsure; 48 executed)** | `labels-joined.csv` `d49a1d96...` (row `ew`) |
| R Pass 1 & S10 Agreement | `G1b-R-gate` Pass 1 (20 pairs, seed `20261212`); `lr-gate.mjs agreement` | **STOPPED AT S10 (4/20 disagreements > 2/20)** (2 `impact-differs` + 2 mutual `unsure`; raw impact agreement 18/20) | `agreement-check.json` `fd17fc1f...` (row `ex`) |
| R Pass 2 (post-S10) | `G1b-R-gate` Pass 2 (97 rows, 75 not-executed evidence items) | **0 validation problems** (94 agree, 0 disagree, 3 unsure; 79 chain verified, 1 not-verified, 17 N/A) | `r-pass2.csv` `5e4bfa85...` (row `ey`) |
| `dist` Delete & S5/C1/S4 | `gate-env-runner delete-dist` (2,254 files); `src-tree-hash` equal; `check-c1` | **PASS (C1 19/19, S5 `dist: false` / 0 polluted, S4 0/5,901 unresolved)** | `check-s5-c1-s4.json` `3a050526...` (row `ey`) |
| Official Analyzer (S9, S11) | `impactgraph analyze` CLI on 30 changes + 50 unique must-reach targets | **80/80 exit 0, 0 S9 stops, tree restored cleanly after every run** | `pair-report.json` `2de7b955...`, `must-reach-report.json` `b1dd7a41...` |
| R Pass 3 Dispatch Check | `G1b-R-gate` Pass 3 (76 reported pairs, catalog 9.2 only) | **0 validation problems** (13 dispatch-dependent, all `unknown`; 0 over-confident) | `r-pass3.csv` `8b8ee696...` |

---

## 2. Measured Metrics (`evaluate-g1b.mjs --mode gate`, Unedited Frozen Labels)

`metrics-gate.json` SHA-256: `07563af514e45ff6d0f15a46705afbde9fa5a2ad28e629e84d9881ad0a6c0744`  
Universe: `570` pairs (`126` impacted, `444` not-impacted; `4` cosmetic changes, `4` unrelated changes).  
Level distribution: `confirmed: 38`, `strongly_supported: 25`, `potential: 0`, `unknown: 13`, `no-evidence: 494`.

### 2.1 Reachability Metric (Separate from User Impact, Lock 6.2 & 7.4)

| Metric | Value | Numerator / Denominator | Threshold | Status | Notes |
|---|---:|---:|---|---|---|
| **G1b-1** (must-reach reachability recall) | **42.11%** | 24 / 57 | `>= 75%` | **FAIL** | 23 `confirmed`, 1 `strongly_supported`, 2 `unknown`, 31 `no-evidence`. Not a user-impact rate. `u = 0` on all clone-root steps (`u = 1` on workspace-root `order-promotion`, pool 0). |

- **Hop distance (U22, separate from selection):** Across all 57 must-reach symbols over direct resolved static calls (`pools.mjs` `call-edges.json`), `0` had a direct static path without crossing dispatch/DI and `57` had `null` (reflecting Vendure's NestJS DI/resolver/service indirection).
- **Executed-and-not-impacted pairs (lock 7.4):** `25` pairs were `reachable = executed` in all 3 coverage runs yet labeled `not-impacted` by L (`C02` 4, `C06` 11, `C07` 3, `C10` 2, `C14` 3, `C25` 1, `C26` 1); ImpactGraph reported `no-evidence` on all `25 / 25` of them.

### 2.2 User-Impact Metrics (Lock 10.2)

| Metric | Value | Numerator / Denominator | Threshold | Status |
|---|---:|---:|---|---|
| **G1b-2** (FN rate on impacted) | **56.35%** | 71 / 126 | `<= 5%` | **FAIL** |
| **G1b-3** (confirmed precision) | **60.53%** | 23 / 38 | `>= 95%` (evaluable iff `>= 30` pairs, `>= 3` journeys, `>= 10` distinct changes) | **NOT-EVALUABLE** (38 pairs, 4 journeys, **9 distinct changes**) |
| **G1b-4a** (cosmetic changes reported at any level) | **0.00%** | 0 / 4 | `= 0` | **PASS** |
| **G1b-4b** (unrelated changes at confirmed/strongly_supported) | **0.00%** | 0 / 4 | `= 0` | **PASS** |
| **G1b-4c** (unrelated changes at potential/unknown) | **0.00%** | 0 / 4 | `<= 25%` | **PASS** |
| **G1b-5** (impacted reported only as `unknown`) | **10.32%** | 13 / 126 | `<= 30%` | **PASS** |
| **G1b-6** (vs Baseline B) | IG prec **72.37%**, rec **43.65%** vs B prec **20.86%**, rec **84.92%** | IG: TP 55, FP 21, FN 71; B: TP 107, FP 406, FN 19 | `prec >= B + 15pp` AND `rec >= B - 2pp` | **FAIL** (precision **+51.51pp** PASS; recall **-41.27pp** FAIL) |
| **G1b-D** (dispatch over-confidence) | **0.00%** | 0 / 13 | `numerator = 0` (`den > 0`) | **PASS** (13 `strategies` pairs all reported `unknown`) |

---

## 3. False Positives and False Negatives Breakdown (Lock 10.4)

### 3.1 All 21 False Positives (100% Concentrated on J2-S2, J2-S3, J2-S4b)

Every single false positive (`21 / 21`: `15 confirmed`, `6 strongly_supported`) occurred on the exact same three J2 auth steps (`J2-S2`, `J2-S3`, `J2-S4b`) across 7 order/stock/promotion/history changes:

| Change | Category | File & Symbol | Reported Steps (Level) | Cause Class |
|---|---|---|---|---|
| `C04` | leaf | `entity/promotion/promotion.entity.ts` `Promotion.isOrderItemArg@277` | `J2-S2`, `J2-S3`, `J2-S4b` (`confirmed`) | True static limit (conditional `baseLogin -> OrderService.mergeOrders` path when guest order exists) |
| `C07` | leaf | `service/services/stock-level.service.ts` `StockLevelService.groupByVariantId@225` | `J2-S2`, `J2-S3`, `J2-S4b` (`confirmed`) | True static limit (same `mergeOrders` path) |
| `C10` | middle | `service/services/order.service.ts` `OrderService.assertQuantityIsPositive@2582` | `J2-S2`, `J2-S3`, `J2-S4b` (`confirmed`) | True static limit (same `mergeOrders` path) |
| `C11` | middle | `service/services/order.service.ts` `OrderService.completeCancelledTransition@2073` | `J2-S2`, `J2-S3`, `J2-S4b` (`confirmed`) | True static limit (same `mergeOrders` path) |
| `C14` | middle | `service/services/stock-level.service.ts` `StockLevelService.getStockLevelLoader@164` | `J2-S2`, `J2-S3`, `J2-S4b` (`confirmed`) | True static limit (same `mergeOrders` path) |
| `C19` | types | `connection/to-typeorm-find-options.ts` `TypeOrmFindOptions@14` | `J2-S2`, `J2-S3`, `J2-S4b` (`strongly_supported`) | True static limit / labeling uncertainty (note: `C19\|J2-S4b` was an S10 disagreement) |
| `C22` | types | `service/services/history.service.ts` `CreateOrderHistoryEntryArgs@136` | `J2-S2`, `J2-S3`, `J2-S4b` (`strongly_supported`) | True static limit (same `mergeOrders` path) |

### 3.2 All 71 False Negatives (9 Changes)

| Change | Category | File & Symbol | Missed Steps (`reachable`) | Primary Cause Class |
|---|---|---|---|---|
| `C13` | middle | `service/services/session.service.ts` `SessionService.findSessionByToken@335` | 19 steps (3 `executed`, 16 `not-executed`) | True static limit (NestJS `AuthGuard` runs outside resolver method call tree) |
| `C20` | types | `connection/transaction-subscriber.ts` `TransactionSubscriberEventType@18` | 17 steps (`n/a-type`) | True static limit (TypeORM `EntitySubscriberInterface` runtime hook) |
| `C03` | leaf | `entity/product-variant/product-variant-translation.entity.ts` `ProductVariantTranslation.constructor@17` | 11 steps (`not-executed`) | True static limit (TypeORM entity instantiation / hydration) |
| `C02` | leaf | `entity/order/order.entity.ts` `Order.total@246` | 10 steps (`executed`) | Extractor defect / true static limit (entity getter accessed via GraphQL/calculated property) |
| `C17` | implementation | `plugin/default-cache-plugin/sql-cache-strategy.ts` `SqlCacheStrategy.get@41` | 6 steps (`not-executed`) | True static limit (13/19 steps were caught as `unknown`; 6 missed via DI/cache wiring) |
| `C22` | types | `service/services/history.service.ts` `CreateOrderHistoryEntryArgs@136` | 5 steps (`n/a-type`) | True static limit (order state-machine / process hook dispatch) |
| `C07` | leaf | `service/services/stock-level.service.ts` `StockLevelService.groupByVariantId@225` | 1 step (`J1-S3`, `executed`) | True static limit (state-machine `onTransitionStart` hook) |
| `C14` | middle | `service/services/stock-level.service.ts` `StockLevelService.getStockLevelLoader@164` | 1 step (`J1-S3`, `executed`) | True static limit (state-machine `onTransitionStart` hook) |
| `C15` | implementation | `entity/product/product.entity.ts` `Product.constructor@31` | 1 step (`J1-S1`, `not-executed`) | True static limit (TypeORM entity instantiation) |

---

## 4. Key Takeaways (Findings Separate from Results)

1. **Precision & safety guarantees held strongly on real NestJS/GraphQL code:**
   - **Zero false positives on cosmetic (`0/4`) and unrelated (`0/4`) changes** (G1b-4a/4b/4c all PASS).
   - **Zero dispatch over-confidence (`G1b-D = 0/13` PASS)**: every reported dispatch-dependent pair (`SqlCacheStrategy.get` via strategy dispatch) was conservatively downgraded to `unknown`, never falsely elevated to `confirmed` or `strongly_supported`.
   - **Precision was +51.51 percentage points higher than static-import Baseline B** (`72.37%` vs `20.86%`), cutting false positives from `406` down to `21` (a 94.8% FP reduction).
2. **Recall on NestJS/TypeORM code is the main structural gap (`G1b-1 = 42.11%`, `G1b-2 = 56.35% FN`, `G1b-6 recall = 43.65%`):**
   - Most missed impacts come from framework-level runtime wiring outside direct resolver call graphs: NestJS `AuthGuard` (`C13`), TypeORM subscribers (`C20`), ORM entity hydration/getters (`C02`, `C03`, `C15`), and data-driven state-machine hooks (`C07`/`C14` on `J1-S3`).
3. **S10 labeling stop (4/20 disagreements) was driven by `unsure` on runtime/type edge cases:**
   - Raw `impact` agreement between isolated blind L and R was `18/20 (90%)`, with 2 genuine `impact` differences (`C03|J2-S3`, `C19|J2-S4b`) and 2 mutual `unsure` rows where both agreed `impacted` (`C13|J2-S3`, `C20|J2-S3`).

---

## 5. Closed Attempt Manifest

- Attempt folder (outside repository): `g1b-env/gate-runs-v2/attempt-1`
- `attempt-closed.json` SHA-256: `5c49e62e43cff264a7c826b617b5b749a7f09b3ce8139a86b049e67b2ec990a6`
- Status: `stopped` (`reasonCode: "s10-agreement-stop-post-diagnostic"`), `3,306` files, `manifestSha256`: `60221a0a563cefbd4a5121e979b41c4e8c0ce02103c80f70fe2d20db1eeac4c6`, verified `equal: true`.

## 7. Post-run findings (appended 2026-12-16, DECISIONS rows fc and fd; sections 1 to 6 above are unchanged)

An independent read-only check after the run (`POST_GATE_REVIEW_REPORT.md` sha256 `11e9ccaa6aecaabe4af9c73edd54275a59782508a558fb2d6d819d6a49cb216b`; done by a subagent started from the coordinating session, same model family, statement unverified) reproduced `pair-report.json`, `must-reach-report.json` and all nine metrics from the packaged inputs and reproduced the 4 of 20 S10 disagreements. It also reported the findings below. Under lock 8.2 step 7 and 8.5 rule 11 they are recorded as findings. **`run-2` was not repeated, no label, threshold, metric file or script was changed, and no number above was recomputed.**

1. **G1b-D limit.** `G1b-D = 0/13` is computed from the analyzer's reported evidence paths (`r-pass3.csv`). Lock 9.3 defines a dispatch-dependent triple by the labeler's chain **or** the analyzer's path. Four reported pairs (`C04|J1-S3`, `C05|J3-S2`, `C05|J3-S3`, `C19|J1-S3`) carry a state-machine or event-bus tag in L's chain and are marked `dispatchDependent: false`. On a literal reading of lock 9.3 the denominator would be 15 to 17 instead of 13, and the numerator on those four pairs has **not** been reviewed by R in pass 3. The value of G1b-D under that reading is therefore unknown.
2. **Script findings, not corrected.** (a) `lr-gate.mjs` `DISPATCH_RE` matches `event bus` and `state machine` with spaces and misses the hyphenated tags written by L on 11 rows; 8 of those 11 rows were not selected for R pass 2 by the dispatch rule. (b) `R_PASS2_HEADER` has no `dispatch-dependent` and `static chain verified` columns (the reviewer's reading of lock 8.5 rule 5). (c) `gate-adapter.mjs` does not merge L's chain into `dispatchDependent` and does not call `validateRPass3` inside `buildEvalInputs` (all 76 rows of `r-pass3.csv` were valid when checked). They are to be corrected before any new gate run, if there is one; they are not corrected now.
3. **Status.** Unchanged: **STOPPED AT S10 (4/20), NOT A CLEAN GATE PASS.** The owner's decision of 2026-12-16 (row fd) is to stop G1b at this status.
