# G1 validation report

**Status: IN PROGRESS. Both baselines measured. fp-ts FAILS G1a-1 and G1a-3; mikro-orm passes the three automatic metrics. Independent review has not happened.**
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

## 3. Diagnosis of the 2,280 `dynamic-callee` sites (findings, NOT baseline results)

Method: `bench/scripts/diagnose-dynamic-callee.mjs`, external and read-only. It re-opens the pinned project, looks up each stored in-scope `dynamic-callee` site by file, line and column (0 unmatched of 2,280), and records the kind of the callee's first declaration. It does not touch the analyzer, graph or any baseline file. Output: `bench/results/fp-ts/diagnosis-dynamic-callee.json`. Caveat: only the first declaration is classified.

| Group (callee declaration) | Sites |
|---|---|
| Parameter (function type 278, untyped 261, type reference 180, indexed access 3) | 722 |
| `const`, initializer is a call expression (identifier callee 578, member callee 13) | 591 |
| Function-valued interface property (PropertySignature; function type 433, type reference 19, type literal 6) | 458 |
| `const`, initializer is a property access (identifier callee 310, member callee 17) | 327 |
| `const`, initializer is an identifier (identifier callee 69, member callee 24) | 93 |
| FunctionDeclaration (identifier callee 34, member callee 8) | 42 |
| `const`, initializer function-like (identifier callee 27, member callee 8) | 35 |
| BindingElement | 7 |
| No declaration (ConditionalExpression callee) | 4 |
| `const`, initializer is a conditional expression | 1 |
| Interface MethodSignature | 0 (such calls would be class H; there are no H sites at all) |

Two kinds of statement, kept apart:

**By design (the rule in MVP_SPEC 3.5 does what it says):** parameters (722) and BindingElements (7) are values chosen by the caller; an honest tool cannot bind them statically. This is the "dynamic by nature" case.

**Unconfirmed or partially verified classification inconsistencies (candidates, not confirmed bugs):**
1. Function-valued interface properties versus method signatures. Read in the pinned source: `src/Alt.ts:26` declares `readonly alt: <A>(fa, that) => HKT<F, A>` (a PropertySignature), and `src/Alt.ts:104` calls `F.alt(...)` where `F: Alt<F>` is a parameter. The rule sends this to `dynamic-callee`, while the same call written as an interface method signature would be class H. For dispatch these are the same situation (interface member, implementation chosen at runtime). Verified for this example; the 458 group total is by pattern, not by reading each site. Whether to treat it as H is a design decision for the owner, not a decision made here.
2. `const` bound to a non-function-like initializer. Read in the pinned source: `src/Array.ts:86` is `export const isNonEmpty: <A>(as) => as is NonEmptyArray<A> = NEA.isNonEmpty`, and `src/NonEmptyArray.ts:64` defines `isNonEmpty` as one const arrow function. The call at `src/Array.ts:264` is therefore statically one function through an alias, yet it is `dynamic-callee`. Verified for this example only. The 327 and 93 groups (property access and identifier initializers) may contain more aliases; they may also contain values that are genuinely dynamic. Not separated yet.
3. `const` with a call-expression initializer (591 sites, for example `const SF = f(S)`, `src/Alternative.ts:129`). The callee is a value produced by calling another function. Whether each is dynamic by nature (curried or higher-order results) or statically trackable was not checked per site. Not confirmed either way.
4. FunctionDeclaration (42) and function-like `const` (35) classified as dynamic: the rule says these are bound, so these sites should not appear. A likely explanation is that the callee at the stored position is a call result (curried call such as `f(a)(b)`) or an artifact of the diagnostic reading only the first declaration. Not verified. Not called a bug.

Not established: how many of the 2,280 are fixable, and whether fixing would pass G1a-1 or G1a-3. Fixing is not authorized yet. No analyzer change, no second run.

## 4. Baseline run 2: mikro-orm (operational record)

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

## 5. Steps and status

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
| M4 | Not started |

## 6. Known limitations that affect the readings
Module-level changes are noisy at potential; a member call on a receiver from a broken import is labeled `any-typed-call`; object-literal and structural implementations, decorator DI and callbacks invoked elsewhere are not linked; owner-symbol attribution is not method-level; the readonly function-property check covers one class only. A low unresolved count is not coverage. G1a gives no evidence about journey-level impact accuracy (that is G1b).

## 7. Verdict
None. Evidence required first: independent review of both samples, three-OS CI, and an owner decision on the findings in section 3.
