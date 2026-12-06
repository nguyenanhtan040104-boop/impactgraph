# G1 validation report

**Status: IN PROGRESS. Both baselines measured. fp-ts FAILS G1a-1 and G1a-3; mikro-orm passes the three automatic metrics. Independent review has not happened.**
**Explicit results: fp-ts FAILS G1a-1 (54.66%) and G1a-3 (45.34%). mikro-orm passes ONLY the three automatic metrics (G1a-1, G1a-2, G1a-3); its G1a-4 and G1a-5 are unreviewed. A mikro-orm pass does not offset an fp-ts fail.**
**Recommendation: none. No GO, CONDITIONAL GO or NO-GO is issued until both baselines, the independent reviews and the three-OS CI exist.**

Implementation under test: M3 at commit `4d73095`. Harness and scope lock committed at `97a1aef` (before any run).
Cross-platform: Windows only. Linux and macOS are not claimed (CI not yet run; the owner pushes the repository).

## 1. Pre-registered thresholds (IMPLEMENTATION_PLAN 4.1, unchanged, not tuned)

| ID | Metric | Pass |
|---|---|---|
| G1a-1 | R / N | at least 70% |
| G1a-2 | U(unresolved-symbol) / N | at most 5% |
| G1a-3 | (A + U) / N | at most 15% |
| G1a-4 | 100 seeded `calls` and `references` edges, judged by a non-author | at least 98 correct, 0 fabricated |
| G1a-5 | 50 sampled H, A, U sites, judged by a non-author | at least 90% accurate |
| info | H / N above 30% | alert the owner |

N = R + H + A + U over call and `new` sites in non-test, non-declaration source files in scope. E (external declaration) and I (target inside the caller's own symbol) are counted and excluded.

## 2. Baseline run 1: fp-ts (measured; preserved unchanged)

| Item | Value |
|---|---|
| Repository | gcanti/fp-ts, MIT, commit `c0a6472121c67a2b083e62fcff13e7d022e39d8f` |
| Analyzer | impactgraph commit `97a1aefa7f2445fd0c57372bbba0ec293be428b7`, TypeScript 6.0.3, Node v22.20.0, win32 |
| Config | `bench/g1a.config.json` (sha256 `ad551e49821920b888d0402b0a2ae977fe16f0a3817460a1deed43a7338a82b1`), seeds 20261206 and 20261207 |
| Command | `node bench/scripts/g1a.mjs fp-ts` |
| Scope | root `tsconfig.json` unmodified; rates over `src/**`: 123 files in scope, 267 files in the program |
| Lockfile | `package-lock.json` sha256 `8d71954fa82bd3f98f105867da9c6d592254d4198ce9c7f569e7a871df8ca459` |
| Extract time | 9,187 ms |
| Call sites in scope (N) | 5,048 (plus E 650, I 15; 23,330 call sites outside scope) |

| Class | Count |
|---|---|
| R | 2,759 |
| H | 0 |
| A | 0 |
| U | 2,289 (dynamic-callee 2,280; any-typed-call 7; computed-member-call 2) |

| Metric | Value | Threshold | Status |
|---|---|---|---|
| G1a-1 R/N | 54.66% | at least 70% | **FAIL** |
| G1a-2 unresolved-symbol/N | 0% | at most 5% | pass |
| G1a-3 (A+U)/N | 45.34% | at most 15% | **FAIL** |
| G1a-4 precision (100 edges) | not reviewed | at least 98 correct, 0 fabricated | pending independent review |
| G1a-5 classification (50 sites) | not reviewed | at least 90% accurate | pending independent review |
| info H rate | 0% | alert above 30% | no alert |

G1a-1 and G1a-3 are explicit failures of the pre-registered thresholds on this baseline. Nothing here has been tuned, re-run or excused.

Preserved files (SHA-256, also in `bench/results/fp-ts/SHA256SUMS`, verified OK after the diagnosis):

| File | sha256 |
|---|---|
| graph.json | `9839fa366aaa954a8f49bf2da03c2e326cf9501dabaf7423c1bf7aea01322bdc` |
| run.json | `116357a17adf2fc4212c1fa92f56e6908b1f054db60c973a085751185e8b1d08` |
| metrics.json | `da768476f25aa7163ae8d684e674957d8dbe7e4847e4bcba9dd89e55972c60c2` |
| callsites.jsonl | `93990ea70e2a1bc7f99bb0fb09015d6d30e8e85cf179a7d268eef1876f7ca743` |
| sample-precision.csv | `b12e8efe6f72ab409df850df1856d16934281effa1e49c4438fbe1fe9c06f9db` |
| sample-classification.csv | `4a75f865da3070a20096621c2d6ff22f69e33e51762b3c32b6526e4e55c0929e` |
| g1a.mjs | `cd0cbb2c22b743cc79579afbf03a93759db6b8d08c1f162e068cfdc2a0f6b44c` |

The samples were drawn from this run and are not regenerated. The analyzer was not changed after this run.

## 3. Investigation of the 2,280 fp-ts `dynamic-callee` sites (findings, not baseline results)

Two external, read-only scripts, no analyzer call and no baseline file touched (baseline hashes re-verified, see section 8):
`bench/scripts/diagnose-dynamic-callee.mjs` (first pass, first declaration only) and `bench/scripts/diagnose-dynamic-callee-detail.mjs` (second pass: all declarations of the callee symbol, the extractor's own symbol resolution, alias chains, every call that starts at a position). Output: `diagnosis-dynamic-callee.json` and `diagnosis-dynamic-callee-detail.json` (hashes in `SHA256SUMS.diagnosis`). The second pass reconciles 2,279 of 2,280 sites with the analyzer's recorded decision; 1 is unreconciled (below).

**Correction to the first pass.** The first pass reported 42 `FunctionDeclaration` and 35 function-like `const` sites as dynamic. That was a diagnostic artifact: in a curried call such as `f(a)(b)` the outer and inner call start at the same position and the first pass inspected the inner one. The second pass finds no site whose callee symbol has only statically bound declarations. Those sites are curried or call-result callees (group D' below). No analyzer defect is implied by them.

| Group | Sites | % of N | Verdict |
|---|---|---|---|
| A. Parameter (677) or destructured binding (7) | 684 | 13.55% | **Expected limitation** (dynamic by nature: the caller supplies the function) |
| D. `const` whose initializer is a call result (`const SF = f(S)`) | 557 | 11.03% | **Expected limitation in principle** (value computed at runtime); unresolved question whether some are statically trackable (return-value analysis is outside the MVP) |
| B. Function-valued property signature in an `interface` | 458 | 9.07% | **Classification inconsistency, confirmed by source and code reading** (section 4); owner decision needed |
| C. `const` alias chain ending in ONE statically bound function (`export const isNonEmpty = NEA.isNonEmpty`) | 399 | 7.90% | **Analyzer limitation, confirmed on the examples read**: the target is statically one function and is not followed |
| D'. Callee is itself a call result (`splitAt(n)(as)`, `(cond ? a : b)(x)`) | 161 | 3.19% | **Expected limitation** (callee is a runtime value); includes the 2 conditional-expression callees |
| C'. `const` alias chain ending in a non-function declaration (`of(_.emptyRecord)` style `Do`/`ApT` constants, one `PropertySignature`) | 19 | 0.38% | Expected limitation, not examined further |
| E. `const` initialized with a conditional expression | 1 | 0.02% | Expected limitation |
| Z. Unreconciled: `src/function.ts:215` `f(a)(args[0])`; recorded 1 dynamic site, replay predicts 2 | 1 | | **Unresolved question** (probably the inner call is `any`-typed; not verified) |
| Total | 2,280 | 45.17% | |

Evidence for B and C (read in the pinned source, TypeChecker data from the second pass):
- B: all 458 callee declarations are a single `PropertySignature` directly in an `InterfaceDeclaration`; 0 are in abstract classes or type literals; all 458 are `readonly`; the checker reports a call signature for every one (458 of 458 callable). Representative: `src/Alt.ts:26` declares `readonly alt: <A>(fa, that) => HKT<F, A>`; `src/Alt.ts:104` and `src/Alternative.ts:132` call `F.alt(...)` where `F: Alt<F>`.
- C: `src/Array.ts:86` is `export const isNonEmpty: <A>(as: Array<A>) => as is NonEmptyArray<A> = NEA.isNonEmpty`; `src/NonEmptyArray.ts:64` defines it as one `const` arrow function; the calls at `src/Array.ts:264`, `:306`, `:353` therefore have exactly one static target but are reported as `dynamic-callee`. 399 sites end in a chain of `const` aliases whose final declarations are all statically bound by the analyzer's own rule.

What is not known: whether fixing B and C is safe in every case (see the separate proposal), how many of D are statically trackable, and the 365 mikro-orm `dynamic-callee` sites (not examined).

## 4. Interface method signatures versus function-valued interface properties

Semantics. In TypeScript `interface I { m(x: number): number }` and `interface I { readonly m: (x: number) => number }` give the checker one declaration (`MethodSignature` or `PropertySignature`) and say nothing about which implementation runs. For call-target resolution they are the same situation: a declared member of a contract, implementation chosen at runtime. The analyzer treats the first as class H and the second as `dynamic-callee`.

Evidence of inconsistency inside the analyzer itself (read, not run): `src/ts/edges.ts` `isDeclaredMember` already lists `PropertySignature` as a declared member that would be class H, but `staticallyBound` rejects a `PropertySignature` before that code is reached in call mode, so that branch is dead for calls. MVP_SPEC 3.5 states the current behavior explicitly (a "function-typed property or interface property signature" is `dynamic-callee`), so the behavior is as documented; what is in question is the rule, not an implementation slip.

Distinction to keep (the owner's conditions, adopted as the proposed rule): H only for a callee whose single declaration is a property with a callable type declared directly in an `interface` or an `abstract class`, with the exact declaration known to the TypeChecker, and with no claim about which implementation runs. Not H: mutable function-valued properties on ordinary classes and object literals, properties in anonymous type literals, parameters, variables. In fp-ts all 458 sites meet the conditions; mikro-orm has not been examined.

Not decided: no analyzer change has been made. The rule awaits owner approval and an entry in DECISIONS.md.

## 5. What fixing B and C would and would not do (arithmetic on the baseline, not a run)

| Scenario | R | H | A+U | R/N | (A+U)/N |
|---|---|---|---|---|---|
| Baseline | 2,759 | 0 | 2,289 | 54.66% | 45.34% |
| B moved to H | 2,759 | 458 | 1,831 | 54.66% | 36.27% |
| B to H and C to R | 3,158 | 458 | 1,432 | 62.56% | 28.37% |

The residual cannot be removed by these two fixes: parameters and bindings (684), call-result constants (557) and call-result callees (161) alone are 1,402 sites, 27.77% of N. So even if both fixes are right, fp-ts would still fail G1a-1 (62.56%, if H stays outside R) and G1a-3 (28.37%). Counting H as resolved would be a definition change, not a fix, and is not proposed. Whether G1a-3 at 15% is a realistic bar for a point-free, higher-order codebase is an owner question about the thresholds; it is raised, not answered, and nothing was tuned.

Risk to name: moving B to H raises the classification metrics without making the impact output better, because implementers are usually object literals (instances), which the analyzer does not link to the interface member. The metric would improve while impact recall on such code would not. That is a reason to review any change against G1b-style evidence, not only against G1a rates.

## 6. Baseline run 2: mikro-orm (operational record)

| Item | Value |
|---|---|
| Repository | mikro-orm/mikro-orm, MIT, commit `1c398124bf2211d2ad3e22a69c040f4081cba9a5` |
| Scope | root `tsconfig.json` unmodified (extends `tsconfig.build.json`, no `include`): 2,140 files in the program; rates over `packages/*/src/**` (21 packages) |
| Repository's own TypeScript | 7.0.2 (native port); analyzed with 6.0.3. Recorded risk |
| Attempt 1 | `node bench/scripts/g1a.mjs mikro-orm` with the default Node heap (about 2 GB): out of memory, no results written |
| Operational change | heap raised to 12,288 MB (`--max-old-space-size=12288`). No change to scope, tsconfig, analyzer logic or thresholds; scope not narrowed to avoid the failure |
| Attempt 2 command | `node --max-old-space-size=12288 --import ./bench/scripts/rss-report.mjs bench/scripts/g1a.mjs mikro-orm` |
| Node | v22.20.0 |
| Outcome | Completed, exit 0 |
| Extract time | 145,503 ms (about 2.4 min, from `run.json`) |
| Peak memory | **not measured**: the preload `bench/scripts/rss-report.mjs` has a bug (it read `process.argv[3]` instead of `[2]`, wrote to a missing directory and swallowed the error), so no `ops.json` exists. Known only: the default 2 GB heap ran out of memory and 12,288 MB sufficed. Not repeated to measure it |
| Analyzer | `run.json` records commit `7338c24` (the report commit); `git diff 97a1aef 7338c24 -- src test package.json` is empty, so analyzer code is identical to the fp-ts run |
| Config hash | `bench/g1a.config.json` sha256 `ad551e49821920b888d0402b0a2ae977fe16f0a3817460a1deed43a7338a82b1` (unchanged); `yarn.lock` sha256 `53343bc0ade3edec77e0cbfc443af9b8a0d91f19462a6327bf9fe71832a122f4` |
| graph.json sha256 | `8706f288a995adbe7f27f9203287a2395a69b7a76e2fdc5eff4f230162e07440` |

Scope as measured: 2,140 files in the program, 344 in scope (`packages/*/src/**`), 149,659 call sites outside scope, 0 semantic diagnostics in scope files. N = 11,670 (E 8,520 and I 366 excluded).

| Class | Count |
|---|---|
| R | 10,479 |
| H | 596 |
| A | 7 |
| U | 588 (any-typed-call 184, dynamic-callee 365, computed-member-call 27, dynamic-import 6, unresolved-symbol 5, eval-like 1) |

| Metric | Value | Threshold | Status |
|---|---|---|---|
| G1a-1 R/N | 89.79% | at least 70% | pass |
| G1a-2 unresolved-symbol/N | 0.04% | at most 5% | pass |
| G1a-3 (A+U)/N | 5.10% | at most 15% | pass |
| G1a-4 precision | not reviewed | | pending independent review |
| G1a-5 classification | not reviewed | | pending independent review |
| info H rate | 5.11% | alert above 30% | no alert |

Automatic metrics only. G1a needs both repositories to pass, and fp-ts fails G1a-1 and G1a-3. The 365 mikro-orm `dynamic-callee` sites were not diagnosed.

## 7. Steps and status

| Step | Status |
|---|---|
| Targets approved with scope lock | Done (owner, 2026-12-06) |
| Eligibility on pinned checkouts | Done; both meet the criteria (`bench/targets.md`) |
| Harness | Built and committed before the first run |
| fp-ts baseline | Done; G1a-1 and G1a-3 fail |
| mikro-orm baseline | Done; automatic metrics pass, peak memory not measured |
| Independent review of G1a-4 and G1a-5 (both repos) | **Not done; needs a non-author reviewer** (`bench/REVIEWER_INSTRUCTIONS.md`). Author labels are not allowed |
| G1b (journeys, 30 labeled changes, V8 coverage) | Deferred until an application repo is chosen |
| Windows, Linux, macOS | Windows only. Linux and macOS pending the owner's push |
| Interface-property and alias findings | Investigated; change proposal in `bench/PROPOSAL_dynamic-callee.md`; awaiting owner approval; nothing implemented |
| M4 | Not started |

## 8. Known limitations and integrity check
Module-level changes are noisy at potential; a member call on a receiver from a broken import is labeled `any-typed-call`; object-literal and structural implementations, decorator DI and callbacks invoked elsewhere are not linked; owner-symbol attribution is not method-level; the readonly function-property check covers one class only. A low unresolved count is not coverage. G1a gives no evidence about journey-level impact accuracy (that is G1b).

Integrity check (second round): all baseline files for fp-ts and mikro-orm match their recorded SHA-256. One bookkeeping discrepancy: the `diagnosis-dynamic-callee.json` line in `bench/results/fp-ts/SHA256SUMS` was written with a path relative to the repository root instead of to the results folder, so `sha256sum -c` run inside the folder cannot open it (the hash itself is correct when checked from the root). `SHA256SUMS` was left as committed; correct-path hashes of both diagnosis files are in `SHA256SUMS.diagnosis`.

## 9. Verdict
None. Evidence required first: independent review of both samples, three-OS CI, and an owner decision on the findings in section 3.
