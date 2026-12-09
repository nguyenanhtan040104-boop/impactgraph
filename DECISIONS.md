# DECISIONS

Status: revision 2. Records owner decisions, resolved review items and open risks.

## 1. Owner decisions (final)

| Decision | Value | Notes |
|---|---|---|
| Option | **A**: journey-centric MVP, with gates G1a, G1b and G2 mandatory | Concept unchanged; no scope expansion; no UI now |
| License | Apache-2.0 | Patent grant; compatible with the TypeScript dependency (Apache-2.0) |
| Name | ImpactGraph | Kept for the MVP; no rename effort now |
| Test runner | `node:test` | No test dependency |
| Minimum Node.js | 22 | Stated in README, `engines` and CI |
| Monorepo | One tsconfig per analysis | No automatic multi-project graph merging |

The three questions the MVP must answer, and where each is tested:

1. Is the code analysis accurate enough? G1a (resolution, unresolved by reason, edge precision).
2. Are journeys connected to code by evidence? AC-14 (every edge has evidence), G1b-1 to G1b-5.
3. Does a developer get more than from the Git diff? G1b-6 (baseline) and G2-2.

Guiding constraint from the owner: a small feature that makes a developer say "this solves
my problem", not a large codebase. The target output is MVP_SPEC section 1.1.

## 2. Review items resolved in revision 2

| # | Owner finding | Resolution | Where |
|---|---|---|---|
| 1 | Reverse traversal cannot reach interface callers from an implementation (AC-05 impossible) | Impact flow is defined per edge type. `implements_member` is traversed **along** its stored direction (implementation to declared member, hop level unknown), then `calls` against. Nothing flows from declaration to implementations or between siblings. Search is a deterministic widest-path search, not path enumeration. Table-driven AC-23 tests every direction; AC-05 and AC-05b test the worked example and the negative cases. | MVP_SPEC 3.2.1, 4.2, AC-05, AC-05b, AC-23; ARCHITECTURE 5.5 |
| 2 | G1 had no pre-set threshold | G1a and G1b define metrics, classes, sampling and numeric thresholds before any run, with pre-registration and a threshold change policy. | IMPLEMENTATION_PLAN 3 to 5 |
| 3 | Compiler-API success does not prove product value | G1b ground-truth experiment on a real application with runtime-coverage ground truth, labeled changes, FP and FN, and a file-level import baseline. | IMPLEMENTATION_PLAN 4.2 |
| 4 | `--head` working tree vs deterministic identity | Snapshot identity: files on disk, `kind` of `commit` or `worktree-dirty`, dirty counts, `inputDigest` over analyzed content with CRLF normalization, merge-base recorded, `--head` other than the checked-out commit rejected, dirty tree with `--head HEAD` rejected. | MVP_SPEC 3.7, AC-12, AC-22 |
| 5 | Test ranking vs journey relationship unclear | Chain Test, changed symbol, Step, Journey, each link evidenced. Unknown links are shown but not used. Criticality is only a declared value reached through a journey link (`unspecified` when not declared; no default of medium). `exercisesStep` added as an explicit, evidenced key. | MVP_SPEC 5, AC-24 |

## 3. Additional corrections found while revising

| # | Issue | Correction |
|---|---|---|
| a | A test whose path passes through any mocked module, not only the first edge, was not capped | Mock cap applies to the whole test path, computed per test (4.1, 5.1); AC-10b |
| b | Cosmetic detection ignored removed comment lines and pure-deletion hunks | Removed lines are judged on the base file with the scanner; pure deletions attach to the enclosing symbol; reformatting is not cosmetic (conservative) |
| c | Changes to non-TypeScript files (config, lockfile, SQL, JSON) could be dropped silently | `unmappedChanges` and `build-config-changed` (AC-21) |
| d | Overloads were given `~n` ids, splitting one symbol | Overloads collapse into the implementation symbol |
| e | Re-export and import specifiers could create bogus `references` edges | Specifiers are not references; aliases are followed to the original declaration |
| f | Interface changes do not propagate to implementations; object-literal implementations are not linked | Declared as static limitations instead of left implicit |
| g | G1 originally sat before journeys existed, so it could not measure journey correctness | Split into G1a (after M3, edges only) and G1b (after M5, journeys and impact) |
| i | **Error in my own revision-2 algorithm.** The single widest-path search ordered by (level, distance) can return a longer distance than necessary, because a weak hop later on a path makes the level of earlier nodes irrelevant. A brute-force check on 20,000 random small graphs found 61 mismatches in distance (levels were right). Replaced by two phases: best level, then shortest distance per level threshold. The same check finds 0 mismatches. | MVP_SPEC 4.2, ARCHITECTURE 5.5, AC-25 |
| j | `maxDepth` semantics were unspecified and could hide a stronger path beyond the limit | Policy B: reporting limit only, labels globally optimal, truncation always reported with level and distance, never shown as no-evidence; `bestWithinLimit` shows the strongest path inside the limit; `--fail-on` and summaries use the global level. Verified in the prototype against brute force (0 mismatches). AC-26. | MVP_SPEC 4.2.1 |
| k | Edge ids were not fully specified, so tie-breaks could depend on extraction order | Id = type, endpoints and a per-type primary source location; edges collected in a map, merged and sorted. Prototype: 5,000 random graphs x 4 shuffles, 0 mismatches including chosen paths. AC-27 repeats this on the real extractor with shuffled files, AST order and edge order. | MVP_SPEC 3.2.2, AC-27 |
| l | M3 review: what does `implements_member` mean when there is exactly one implementation? | Three situations (none, one, several) with one rule: the hop is `unknown` in all of them; the count is an annotation on the hop and in the warning for a changed declaration, never an input to the level. A closed-world assumption is not made. Tests `dispatch-none/single/multiple`. | MVP_SPEC 4.1.1, AC-29 |
| m | Weak-evidence reasons could be read as behavior changes | `module-level-change`, `import-only`, `mocked-module` are always potential, carry fixed explanation sentences, and the wording never says affected or changed. False-positive-prone fixtures are mandatory. | MVP_SPEC 4.5, AC-28 |
| n | "Completeness" was undefined: per traversal or unique, shared sites, truncation, and the reading "low count means well covered" | Unique site ids per step; journey is a union; report total is a union, never a sum; no depth bound, only a symbol-count safety limit that sets `truncated` and makes counts lower bounds; counts are printed with the reachable-symbol count and a fixed "not full analysis" sentence; no percentage. | MVP_SPEC 4.3.1, AC-30 |
| o | `maxDepth` default 12 looked like a tuned number | Declared a provisional display default, not tuned by benchmarks; global level and distance are independent of it. | MVP_SPEC 4.2.1 |
| p | **Spec conflict found while specifying M3 edges.** ARCHITECTURE 5.2 said an `implements` clause yields `references_type`, which would let an interface edit reach implementing classes and contradict AC-05b. Also the `di-resolution` pattern list in AC-06 had no ground truth. | `implements` clauses create no `references_type` edge (only `implements_member` per member). `di-resolution` is reserved and not emitted; AC-06 now lists `any-typed-call` and `computed-member-call`, which are what the checker can prove. Added `dynamic-callee`. **This edits AC-06 wording; flagged to the owner.** | MVP_SPEC 3.2.3, 3.5, AC-06 |
| q | M3 review (owner): literal `require()` was silently dropped; mutable function-valued properties were treated as statically bound; object-literal members were attributed to the owner without the report saying so. `di-resolution` stays reserved. | `require("./x")` resolves like an import (edge, or an explicit `unresolved-symbol` site). Only `readonly` function-initialized properties are call targets; mutable ones are `dynamic-callee` sites. Owner attribution has its own reason `owner-symbol-attribution`, an evidence note, and the limitation `object-literal-method-attribution`. Regression tests in `test/review-m3.test.ts`. | MVP_SPEC 3.5, 4.1; ARCHITECTURE 5.2 |
| r | M3 review round 2: `require` was recognized by name only, so a local function, parameter or variable named `require` was read as a module loader; `readonly` was treated as fixed although a constructor may assign it; `completenessOf` accepted limit 0 or negative. | Global `require` means no symbol or only ambient declarations; shadowed names are ordinary calls. A readonly function property assigned in its own class is a `dynamic-callee`; the remaining assumption is a documented limitation, not a claim of immutability. `limit` must be a positive safe integer (usage error otherwise). | MVP_SPEC 3.5, 4.3.1, 8; ARCHITECTURE 5.2 |
| s | G1a first run (owner decision, P-A approved, P-B on hold): on fp-ts 458 calls through function-valued interface properties (`readonly alt: (...) => ...`) were `dynamic-callee`, while the same call through a method signature is class H. Both are a declared member whose implementation is chosen at runtime. | A call is class H when the callee symbol has exactly one declaration, that declaration is a `PropertySignature` directly in an `interface`, it is not optional, and the checker gives its type a call signature. Same edge as a method signature (`calls`, confirmed, `resolved-single-declaration`, note "declared member of an interface or abstract class"). Not generalized: object-literal members, type-literal members, class properties (abstract included), optional properties, merged or union-typed members with more than one declaration stay `dynamic-callee`. H is not an implementation: implementers that are object literals remain unlinked (limitation `object-literal-method-attribution` family), so a change to such an implementer does not reach callers. Thresholds, definitions of R/H/A/U and the denominator are unchanged; H is not counted as R. Evaluated only by a separately labelled run (`g1a-r2`); the original baselines stay the historical record. Tests: `test/g1a-interface-property.test.ts`. | MVP_SPEC 3.5; IMPLEMENTATION_PLAN 4.1 |
| t | **P-B pre-registered, NOT approved for implementation** (owner, 2026-12-06): 399 fp-ts call sites (84 alias declarations) reach a project function through a stable `const` alias and are `dynamic-callee`. | Pre-registered proposal in `bench/PROPOSAL_P-B.md`: call edge to the alias symbol (never jumping to the end of the chain), `strongly_supported`, reason `resolved-const-alias`, existing alias to target `references` edges kept; excludes casts, re-export hops, `let`/`var`, mutable receivers, methods, getters, classes, external targets, conditionals and chains over 3 links. Alias-bound is neither R nor H; gate metrics keep alias-bound sites inside U, a supplementary view shows them apart; no threshold or definition change. Owner decision Q1 (2026-12-06): wider reading, 83 aliases and 395 call sites are the scope (project function = function declaration or `const` bound to a function expression), strict reading (11 aliases, 50 sites) reported as a sub-view; no re-export hops, chain limit 3, edge to the alias symbol, `strongly_supported`. Q2 to Q4 stay as proposed (overload sets allowed, plain import bindings allowed, class `B` and counter `aliasBound`). Implementation still not approved; it waits for the independent review of the audit. Read-only evidence: audit of all 84 declarations and an in-memory simulation (335 of 350 target-to-caller pairs gain an explainable path). | MVP_SPEC 3.5, 3.6; IMPLEMENTATION_PLAN 4.1, 5 |
| u | **G1b scope lock for Vendure core, owner decisions U1 to U16 (2026-12-06), document is still a DRAFT.** Review of `bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md` (draft commits 167c6b5, dab6a11). | (1) Reachability and user impact are separate: V8 coverage proves execution only; a pair is impacted only when an independent labeler documents the observable effect (`impact_basis`, and `chain` when not executed or dispatch is involved). IMPLEMENTATION_PLAN 4.2 definition amended to match (it previously made execution sufficient). (2) G1b-1 is a reachability recall, not a user-impact rate. (3) G1b-4c unit is the unrelated change: changes with at least one pair at `potential` or `unknown`, over the number of unrelated changes (at most 25%, that is at most 1 of 4); a change counts once. `unknown` counts as reported for G1b-4a and G1b-6; baseline B follows static imports only. (4) G1b-3 evaluable only with at least 30 unique confirmed pairs, 3 journeys, 10 changes. (5) G1b-D added, threshold 0, unit is the unique (change, journey, step) pair. (6) Minimum two-hop must-reach filter rejected; hop distance reported separately. (7) Seeds 20261210 (must-reach) and 20261211 (change draw). (8) Bun with frozen lockfile in a full pinned clone outside this repository; no Vendure source or excerpts committed. (9) Wait for M4 and M5; no bench-only analyzer driver (coverage collection may use existing tests or a minimal coverage-only helper that does not invoke ImpactGraph). (10) Per-step coverage by M-a with checks I1 to I4; journey-level fallback only by a separate pre-measurement amendment. (11) Review sample: at most 2 of 20 disagreements, `unsure` counts; labeler and second reviewer are different people. No numeric threshold changed. Nothing executed; no environment run authorized. (12) Source-map acceptance (U15, 2026-12-07): option C with D; I3a 30 of 30 exact, I3b causes of every unmapped in-scope covered function, no numeric cap on the unmapped share until the dry run and then registered before the must-reach draw (U15a). U20 approved by the owner on 2026-12-07 (the three documents are one consistent set); thresholds are not marked ratified and the scope lock remains a DRAFT. | IMPLEMENTATION_PLAN 4.2; bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md |
| v | **G1b roles (U3a) and journey validation (U14a): proposals recorded, both OPEN, nothing approved** (2026-12-07). | U3a: the scope lock 8.3 proposes qualification conditions, access, a conflict matrix and an attestation for the journey owner, the independent labeler and the second reviewer; no person is named and no attestation exists. Open: U3b (labeler sees `reachable` or blind first pass), U3c (does the owner count as analyzer author). U14a: all 16 steps of J1 to J4 are `SRC` (symbol and line found in the pinned source) and none is expert-confirmed; J1-S2 resolver names are now read from source (`setOrderShippingAddress`, `setOrderShippingMethod`, `eligibleShippingMethods`), the boundary of the step is a question for the expert; 13 question entries (Q1.1 to QX) are listed; C1 (Program membership of the resolvers, reached only through a dynamic `import()` in `bootstrap.ts`) is unchecked. Update 2026-12-09: no one is identified for journey owner, labeler, second reviewer or Vendure expert. U3c (AI and reviewer-assistant part) recorded: the owner-side reviewer assistant is a non-independent project assistant with no ground-truth role; AI sessions that wrote analyzer code are analyzer authors and hold no ground-truth role; the owner part of U3c stays open. U3a and U14a remain OPEN; U17 to U19 are not started until staffing and expert confirmation are resolved. Update 2026-12-09 (later): the owner declared they will act as journey owner and Vendure expert; qualification sentence and attestation are blank and written only by the owner (`bench/g1b-discovery/JOURNEY_OWNER_ANSWERS.md`); the labeler and second reviewer remain unidentified; a 14-day staffing time-box was proposed by the reviewer and is not adopted. Update 2026-12-09 (answer sheet): the owner returned the journey answer sheet (J1-S2 split, J2-S3 login, J2-S4 split, J4-S4 removeCouponCode added; 19 steps). Recorded as SUBMITTED, NOT ACCEPTED: the qualification sentence does not mention Vendure experience and the sheet says drafted for review, so authorship must be confirmed by the owner; two statements are not supported by the source (cancel and refund both use UpdateOrder; the main coupon driver is order-promotion.e2e-spec.ts). The J tables are not rewritten until acceptance. Owner reply 2026-12-09: confirms authorship of the answers; the Vendure-experience sentence was then provided and confirmed true by the owner (local, non-production run to study order, payment and fulfilment; no production work); whether it meets the 8.3 condition is the project owner's decision, with an independent check recommended, so qualification stays stated but not accepted. Owner decision 2026-12-09: the owner accepts their own Vendure experience as sufficient for the journey owner role (no independent check) and the journey answers; step list R3 (19 steps) is adopted in the scope lock; caveats recorded (self-acceptance, two claims unsupported by source, C1 unchecked). U14a remains open only for C1 and an optional independent check; U3a remains OPEN because the labeler and second reviewer are unidentified (S3). Nothing is marked approved or locked; thresholds are not ratified. | bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md sections 4 and 8.3 |
| w | **G1b exploratory mode (owner decision 2026-12-09): the owner labels; results are not gate evidence.** The owner declined to recruit an independent labeler and second reviewer for now. | Scope lock 8.4: a separate mode whose results are labeled EXPLORATORY and cannot decide G1b-1 to G1b-6 or G1b-D, ratify or change thresholds, support any accuracy claim or GO/NO-GO, or start M4 or later gates (stop condition S13). It still needs the official pipeline after M4 and M5 and an explicit owner authorization of the environment step, frozen labels before the analyzer runs, and no change to thresholds, scope, formulas or rules. Contamination is stated in advance: after labeling and seeing Vendure output the owner attestation no longer holds for a gate, and the exploratory seeds and draw are burned for the gate. Gate seeds 20261210 and 20261211 stay reserved; exploratory seeds are chosen by the owner (U21). The gate path (independent labeler and second reviewer, S3) stays open and is not satisfied by exploratory mode. Nothing executed. | bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md 8.4, S13 |
| x | **G1b hop-distance method U22 accepted (owner, 2026-12-10).** | Hop distance is the shortest number of resolved direct calls from the step entrypoint to the function containing the selected must-reach symbol, over call edges the TypeScript checker resolves to in-scope function-like declarations (not crossing interface, abstract, any-typed, strategy or event-bus dispatch); `null` means no such path, not unreachable. Reported separately, never used for selection or pass/fail (U6). Preparation scripts in `bench/g1b-discovery/scripts/` are unrun and syntax-checked only. No threshold, scope or lock status changed. | bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md U22; bench/g1b-discovery/scripts/hop-distance.mjs |
| h | Byte determinism could fail across Windows and Linux checkouts (CRLF) | Hashes and excerpts normalize line endings; tested in AC-12 and AC-22 |

Note: prototype results (`tools/search_check_prototype.py`) are evidence about the algorithm only. AC-25, AC-26 and AC-27 are mandatory on the real engine and must not be dropped.

## 4. Unresolved risks (honest list)

1. **Differentiation is narrow.** The idea is a contract and trust model, not a technology
   advantage. Two zero-star prototypes already mention journeys and a mature tool could add
   them. Re-check at every gate.
2. **Hand-declared journeys may be too costly.** Untested until G2-1.
3. **Real code may be too dynamic.** Untested until G1a and G1b.
4. **Thresholds are judgments.** They were chosen without data and are pending owner
   ratification (P1). They may be wrong in either direction; the change policy exists so
   that fixing them is honest.
5. **Author bias.** I wrote the fixtures and the spec. Independent labelers and reviewers
   are required (IMPLEMENTATION_PLAN 3) and not yet assigned (P3).
6. **Ground truth from runtime coverage is incomplete.** It records one scenario's executed
   path, so it can under-count true impact (inflating apparent false positives) and cannot
   show impact through paths the scenario never runs. The labeler may add documented
   static chains; this is a known soft spot of G1b. Since decision u, execution alone no longer
   makes a pair impacted: the independent labeler must document the observable effect, and
   coverage is used only as reachability evidence.
7. **`node_modules` types are not hashed.** `dependencyFingerprint` (lockfile hash) is a
   proxy only.
8. **Competitor coverage is shallow.** I read READMEs and documentation, not source, and did
   not examine Launchable, Sourcegraph, CodeQL or Codecov.
9. **TypeScript 7 compatibility.** The analyzer depends on the classic Compiler API, available in `typescript@~6.0`. `typescript@latest` is now 7.x, whose package exposes only an `unstable` API (registry metadata read 2026-12-06, not tried). Analyzed projects may use syntax newer than 6.0 understands. A port to the 7.x API is not in the MVP.
10. **No performance data.** Budgets will be set from the first benchmark.

## 5. Pending owner actions

| ID | Action | Needed by |
|---|---|---|
| P1 | Ratify or amend thresholds in IMPLEMENTATION_PLAN 4.1 to 4.3 | Before the first G1a run |
| P2 | Approve the two G1a repositories and the G1b application (candidates and data will be presented first) | Before the first G1a run |
| P3 | Name independent labelers and reviewers | Before G1a sampling |
| P4 | YAML parser license check (I will do this in M0) | M0 |
| P5 | Recruit three participants | Before G2 |

## 6. Pre-registration log

| Date | Item | Commit or hash | Notes |
|---|---|---|---|
| (empty) | Thresholds ratified | | filled when the owner approves |
| (empty) | G1a targets and seed | | |
| (empty) | G1b scope lock approved | | draft only (commits 167c6b5, dab6a11, then this amendment); not approved |
| (empty) | G1b seeds (20261210 must-reach, 20261211 change draw) | | proposed and owner-approved as values; recorded with algorithm hash before the draw |
| (empty) | G1b labels | | |

## 7. Threshold change log

| Date | Metric | Old | New | Reason | Results already seen | Approved by |
|---|---|---|---|---|---|---|
| (none) | | | | | | |
| 2026-12-06 | G1b definitions only (no numeric change): G1b-4 split into 4a/4b/4c, G1b-3 evaluability minimum, G1b-D added, impacted definition made stricter | see IMPLEMENTATION_PLAN 4.2 | see item u | no | owner decision, before any G1b measurement |
