# Hook boundary and borrowed-baseline dry run: report (exploratory, descriptive, not gate evidence)

Run on 2026-12-12 under `PROTOCOL_hook_boundary_and_borrow.md`, inputs locked in `ai-baseline/RUN_INPUTS_hook_borrow.json` (row cl) and three addenda (rows cm, cn, co). The owner set no acceptance threshold. **No baseline is approved by this report, no choice is recommended, U25 is not applied, nothing here is gate evidence.** Counts are numbers of in-scope source-mapped functions. Raw outputs (with full test names) stay outside the repository; here are the counts, identifiers and hashes.

## What ran, and what failed

- Probe A1: attempt 1 failed for a harness reason (the runner did not create the coverage directory; no result existed; void; row cm). Attempt 2 ran three times and all three Vitest runs passed (3 tests each).
- Conversion of the twelve recorded exploratory runs (four specs, three runs each) with the committed `coverage-to-functions.mjs --per-test`, step maps generated from the AI map, I3a seed 7. Analysis stage ran once.
- Cross-check against `must-reach.mjs`: failed twice for harness reasons before any output was written (rows cn, co), then ran. **38 candidate counts compared, 0 mismatches.** The boot-only configuration is computed by the analysis script only and is not cross-checked.
- Side finding, not part of the protocol: in this reconversion the I3a sample (seed 7, 30 functions) was 30 of 30 in eleven of twelve runs and 29 of 30 for `shop-order` run 2 (one function in `config/logger/vendure-logger.ts` at line 9: no function node at the line). The earlier recorded conversions passed 12 of 12; the sample differs because its pool depends on the step map (pool 1784 here, 1686 before). It does not enter any table below. It shows again that the 12 of 12 result was one sample of one seed.

## Part A1: where hook work lands (probe, three runs, identical)

| Marker (where it is called) | Phase label(s) in which it was recorded |
|---|---|
| M1 file-level `beforeAll` | gap, before the first test |
| M5 nested `beforeAll` | gap, before the first nested test |
| M2 file-level `beforeEach` | test, in every test (T0, T1, T2) |
| M6 nested `beforeEach` | test, in T1 and T2 |
| M3 file-level `afterEach` | test, in every test |
| M7 nested `afterEach` | test, in T1 and T2 |
| M4 file-level `afterAll` | gap (afterAll) |
| M8 late work started in `beforeAll` | test of T0 (the test that waits 100 ms) |
| M9 late work started in T1, test returns at once | not recorded in any phase in any of the three runs |
| MT0, MT1, MT2 test bodies | the test of each |

Hypotheses written before the run (protocol A1): M1 and M5 gap, M2 and M6 test, M3 and M7 test, M4 gap, M8 test of T0, M9 "later file, not stable". All held except M9, for which the outcome is "not recorded at all" (it ran after the last recorded phase or not before the process ended; the probe does not tell which).

What this establishes, for this hook and Vitest 3.2.4 with no Vendure server: a spec's own `beforeEach` and `afterEach` functions are part of the delta of **every** test of that spec; a spec's `beforeAll` work is in the setup bucket ("gap") and not in a test delta; unawaited work that finishes while a test runs is counted in that test. The probe covers one hook arrangement; it says nothing about hooks that await Vendure server calls beyond what A2 reads.

## Part A2: step entrypoints in the baseline tests (recorded runs, three each)

| Test | Entrypoints in the test delta | Gap just before the test | Entrypoints in the spec's setup bucket (all gaps) |
|---|---|---|---|
| `shop-order:205` | none in all 3 runs (delta 148 functions in each run) | 0 functions in all 3 runs | J1-S1, J1-S2a, J1-S2b, J2-S3 (sizes 1878, 1588, 1552) |
| `order:227` | none in all 3 runs (delta 167, 170, 167) | 0 functions in all 3 runs | J1-S1, J1-S2a, J1-S2b, J1-S3, J1-S4, J2-S3 (sizes 1962, 1683, 1683) |

The concern that the hooks of `order`, which log customers in and add items, could reach the baseline delta is **not seen** in these runs: those entrypoints are in the setup bucket and not in the delta of `order:227`. The same holds for `shop-order:205`. The borrowed baselines of `order-promotion` and `shop-auth` are the same `order:227` data.

## Part B

**B1, the four baseline sets** (delta = intersection over three runs; union over three runs in brackets; the candidate rule uses the union):

| Recipient | Baseline test | Borrowed | Delta size (union) | Entrypoints in it | Delta inside the recipient's boot entry |
|---|---|---|---|---|---|
| shop-order | `shop-order:205` | no | 148 (148) | none | 1 |
| order | `order:227` | no | 167 (170) | none | 0 |
| order-promotion | `order:227` | yes | 167 (170) | none | 0 |
| shop-auth | `order:227` | yes | 167 (170) | none | 0 |

**B2, donor `order:227` against each recipient** (donor union 170, intersection 167):

| Recipient | In recipient boot | In recipient's setup bucket (all gaps) | Run by some test of the recipient | Never run by the recipient's tests |
|---|---|---|---|---|
| order-promotion | 0 | 163 | 162 | 8 |
| shop-auth | 0 | 151 | 165 | 5 |

(Intersection: 159 of 167 run by some test of `order-promotion`, 162 of 167 by some test of `shop-auth`.) Most of what the donor test subtracts is also executed by the recipient's own tests; 8 and 5 functions respectively are subtracted although the recipient never runs them (no effect on candidates).

**B3, candidates per step in the recipients** (boot only; donor `order:227`; sensitivity donor `shop-order:205`; difference between the last two as symmetric difference):

| Step | Boot only | Donor order:227 | Donor shop-order:205 | Symmetric difference |
|---|---|---|---|---|
| J1-S1 (order-promotion) | 532 | 377 | 393 | 96 |
| J4-S1 (order-promotion) | 353 | 224 | 257 | 67 |
| J4-S2 (order-promotion) | 532 | 377 | 393 | 96 |
| J4-S4 (order-promotion) | 331 | 202 | 235 | 67 |
| J2-S1 (shop-auth) | 234 | 106 | 141 | 57 |
| J2-S2 (shop-auth) | 207 | 100 | 98 | 46 |
| J2-S3 (shop-auth) | 207 | 100 | 99 | 45 |
| J2-S4a (shop-auth) | 161 | 70 | 73 | 25 |
| J2-S4b (shop-auth) | 222 | 123 | 119 | 42 |

J1-S1 and J4-S2 share one test (row ch), so their rows are identical and are not two results.

**B4, own against borrowed, where both exist:**

| Spec and step | Own baseline | Candidates own | Borrowed from | Candidates borrowed | Symmetric difference |
|---|---|---|---|---|---|
| shop-order J1-S2a | `shop-order:205` | 188 | `order:227` | 171 | 43 |
| shop-order J1-S2b | `shop-order:205` | 256 | `order:227` | 220 | 78 |
| shop-order J1-S3 | `shop-order:205` | 311 | `order:227` | 276 | 77 |
| shop-order J1-S4 | `shop-order:205` | 307 | `order:227` | 274 | 79 |
| shop-order J4-S3 | `shop-order:205` | 270 | `order:227` | 236 | 66 |
| order J3-S1 | `order:227` | 470 | `shop-order:205` | 495 | 89 |
| order J3-S2 | `order:227` | 228 | `shop-order:205` | 249 | 55 |
| order J3-S3 | `order:227` | 234 | `shop-order:205` | 254 | 56 |
| order J3-S4 | `order:227` | 530 | `shop-order:205` | 560 | 88 |
| order J3-S5 | `order:227` | 173 | `shop-order:205` | 195 | 54 |

Files excluded as I3b files (global): 3, as in the exploratory records.

## What these numbers do not show

- They do not show which functions are infrastructure and which are step logic. A symmetric difference of 25 to 96 functions says the choice of baseline changes the candidate set by that many functions; it does not say which choice is right.
- Part B uses the recorded exploratory runs (three repetitions, setup of that time) and one AI map; it is one sample.
- **Not measured, only inferable from A1 and the copied spec files:** a recipient spec's own `beforeEach` and `afterEach` hooks run inside every test delta of that spec (A1). the copied files of `order-promotion` and `shop-auth` have 3 and 8 lines that mention these hooks, those of `order` and `shop-order` have none (a line count, not a count of hooks). A baseline test of the **same** spec would contain those hook functions and subtract them; a baseline borrowed from `order` cannot. How many functions this concerns was not measured here and is not claimed.
- The probe uses no Vendure server and one hook arrangement.

## Not done

No baseline approved or chosen; no acceptance threshold applied; no U25 subtraction; no gate coverage, draw, analyzer run or push. The lock stays DRAFT.
