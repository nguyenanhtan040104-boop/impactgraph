# P-B pre-registration: calls through stable `const` aliases (PROPOSAL ONLY, implementation NOT approved)

Status: owner approved pre-registration and this proposal on 2026-12-06 and decided **Q1 = wider reading (83 aliases, 395 call sites); Q2 to Q4 stay as proposed** (section 4); implementation, threshold changes and M4 are not approved. Nothing in this document has been implemented or run on the analyzer. The only measurements are read-only: an audit of the alias declarations and an in-memory simulation (section 6). Baseline (`97a1aef`, `7338c24`) and P-A revised (`86c9ab5`, `bench/results-r2`) artifacts are untouched. The independent review of the baseline G1a-4 and G1a-5 samples is still outstanding and must not be replaced by revised samples.

Evidence files: `bench/results/<repo>/audit-alias-declarations.{json,csv}`, `simulation-alias-impact.json`, `analysis-alias-cases.json`; scripts `audit-alias-declarations.mjs`, `simulate-alias-impact.mjs`, `analyze-alias-cases.mjs`. Hashes in `SHA256SUMS.diagnosis`.

## 1. Problem
A call to `const isNonEmpty: T = NEA.isNonEmpty` is `dynamic-callee` today, so no `calls` edge exists from the caller to anything, and a change to `NEA.isNonEmpty` does not reach the caller through a call path. The goal is to make that path exist and be explainable, not to lower the U count.

## 2. Pre-registered rule (owner's initial rule, made operational)
A call is alias-bound when all hold:
1. The callee symbol has exactly one declaration, a `const` variable declaration indexed by the analyzer. (Excludes `let`, `var`, parameters, properties, destructured bindings.)
2. Its initializer is an identifier or a property access. Parentheses are the only wrapper allowed. Any `as`, `satisfies`, `<T>x` or `!` anywhere in the chain excludes it.
3. A property access must have an ES module namespace as receiver (`import * as NEA`). A receiver that is an object variable, instance, `this`, class or enum excludes it (mutable receiver).
4. The chain has at most 3 links, each a `const` meeting 1 to 3, ending in declarations that are project functions (see Q1 for the exact end-point set). A target that is a method, getter, class, external declaration or has an unrelated second declaration (declaration merging) excludes it.
5. No re-export hop: the checker's alias walk must not pass through an `ExportSpecifier`, `NamespaceExport` or `export =`, and a namespace member must be declared in the namespace's own module (an `export *` or `export { x } from` hop excludes it). A plain `import { x }` binding is a use, not a re-export, and is allowed (Q3).
6. Everything else stays `dynamic-callee`, unchanged.

Graph semantics:
- One `calls` edge from the enclosing symbol to the **alias symbol** (the one declaration the checker names at the call). It never jumps to the end of the chain.
- Confidence `strongly_supported`, reason `resolved-const-alias`, evidence = the call site, note naming the alias and "the alias is bound to <chain> by references edges; the chain is not asserted by this edge".
- The existing `references` edges alias to target (strongly_supported, `value-reference`) are kept as they are. Impact reaches the caller over two edges at the weaker level.
- The call is **not** counted as R and not as H.

## 3. Audit of all 84 alias declarations (not just the 399 sites)
`audit-alias-declarations.json` lists every declaration with mechanical rule checks. These are rule checks, not verdicts; the reviewer sheet `audit-alias-declarations.csv` has blank verdict columns.

| Item | fp-ts |
|---|---|
| Alias declarations / call sites (baseline) | 84 / 399 |
| Qualify under the rule as written | 83 / 395 |
| Excluded | 1 / 4: `src/Const.ts:41` (`make = unsafeCoerce`; `unsafeCoerce` in `src/function.ts` is `identity as any`, a cast in the chain; correctly excluded) |
| Chain length 1 / 2 / 3 | 72 / 11 / 1 |
| Alias carries a type annotation | 75 (info, not an exclusion) |
| Passes through an `ImportSpecifier` | 5 (info; none through an export specifier; none declared in a different file than its namespace module) |
| Final target is one function symbol with overload signatures | 4 aliases, 17 call sites (one symbol, several declarations) |
| Final target is a `const` bound to a function expression | 72 aliases |
| Final target is a function declaration only | 11 aliases, 50 call sites |
| Alias has a direct `references` edge to the final target in the baseline graph | 72 (the other 12 reach it through another alias link, each with its own edge) |
| Largest users | `Either.ts:967` 44 sites, `Either.ts:156` 22, `ReadonlyArray.ts:76` 20, `Array.ts:86` 18 |

mikro-orm: 1 alias declaration, 1 call site (`equalsFn = equals`, `packages/core/src/utils/Utils.ts:282`), qualifies. P-B is a fp-ts-style concern.

## 4. Owner decisions
**Decided: Q1 wider reading** (owner, 2026-12-06): the end point is a project function, meaning a function declaration or a `const` bound to a function expression with a declaration the checker names; no inference through `any`, casts or conditional expressions; chain limit 3; no re-export hops in this version; edge to the alias symbol; `strongly_supported`, never `confirmed`. The strict reading (11 aliases, 50 call sites) is reported as a sub-view for comparison and is not the scope. **Q2 to Q4 stay as proposed below** until the audit has been reviewed. P-B is still pre-registered only; implementation is not approved and waits for the independent review of the 83 qualifying declarations.

Original questions:
- **Q1. What counts as the end point.** The owner wrote "a single function declaration in the project". Read strictly, only 11 aliases and 50 call sites (0.99% of N) qualify. Read as "a project function" (a function declaration, or a `const` bound to a function expression, the same set the analyzer already treats as statically bound), 83 aliases and 395 call sites (7.83% of N) qualify. The 8-fold difference makes this the main scope decision. Recommended: the wider reading, because the analyzer already calls both statically bound, with the strict reading available as a sub-report.
- **Q2. Overload sets.** 4 aliases end in one symbol with several function declarations (overload signatures plus implementation). Recommended: allowed, since the symbol is one function.
- **Q3. Import bindings.** Is a plain `import { x }` hop "clearly determined"? Recommended: yes; re-export hops stay excluded.
- **Q4. Naming and schema.** Proposed class name `B` (alias-bound) in the call-site log and a new `stats.callSites.aliasBound` counter (MVP_SPEC 3.6 change), reason `resolved-const-alias`.

## 5. Metrics: no silent change of R, G1a-1, G1a-3 or the denominator
Original definitions stay in force for the gate. Alias-bound sites are kept **inside U** (as `dynamic-callee`) for the gate view, so the gate numbers of an r3 run equal the P-A revised numbers by construction and cannot improve because of P-B. A supplementary view is reported next to them, labelled non-gate:

| fp-ts, on the P-A revised run (N = 5,048) | Gate view (original definitions) | Supplementary view |
|---|---|---|
| R/N | 54.66% | 54.66% |
| H/N | 8.93% | 8.93% |
| alias-bound / N | folded into U | 7.83% (395) |
| (A+U)/N | 36.41% | 28.59% (alias-bound removed from U) |
| R + alias-bound over N | n/a | 62.48% |

These are arithmetic on existing numbers, not a run. Thresholds stay 70% and 15%; fp-ts fails both in either view. Any amendment that lets the supplementary view count toward a gate must be pre-registered and approved separately before r3 is run. Harness: `g1a.mjs` is hashed and stays as is; an r3 run would use a new, separately hashed harness that adds the class and prints both views, committed before the run.

## 6. Does it improve impact traversal? (simulation, read-only)
`simulate-alias-impact.mjs` adds, in memory only, one hypothetical `strongly_supported` calls edge per qualifying (caller, alias) pair (350 pairs, 238 distinct callers, 71 distinct final targets) to the baseline graph, binds one journey step per caller, and asks the real flow engine what a change to the final target does to each caller's step.

| Level reached from the final target to the caller's step | Baseline graph | With alias call edges |
|---|---|---|
| no evidence | 335 | 0 |
| strongly_supported | 5 | 340 |
| confirmed | 10 | 10 |

335 of 350 pairs have no path at all in the baseline and an explainable path in the overlay; 337 overlay paths go through the alias symbol; no pair got a weaker level. Example from the output: change `ReadonlyArray#elem`; path: reference from alias `Array#elem` to it (against, strongly_supported), call from `Array#difference` to `Array#elem` (against, strongly_supported), entrypoint (confirmed); level strongly_supported, distance 2.

What this does and does not show: the engine can carry the impact over the two edges and the explanation reads as change in function, used by alias, called by caller. It is a simulation on hypothetical edges, so it does not prove the real extractor will emit the same edges (r3 must check that), it does not prove those callers are truly affected, and a reached caller is only a reachable explanation. It is a stronger claim than P-A: P-A's new edges end at an interface property with no implementation link; here both ends are concrete project functions.

## 7. Regression tests proposed (to write before any implementation; each must fail without P-B where positive)
Positive (becomes alias-bound, edge to the alias symbol, `strongly_supported`, plus a flow test that a change to the final function reaches the caller):
1. `const f = g; f()` with `g` a function declaration (same file).
2. `export const f: T = NS.g` with `import * as NS` (cross-file), annotated alias.
3. Two-link and three-link chains.
4. Overload set target.
5. Target `const g = () => ...` (Q1 wider reading).
6. Two callers of one alias; the alias used as a value (not called) keeps only its existing reference edge.

Negative (stays `dynamic-callee`, no calls edge, no new impact path):
7. Cast anywhere in the chain (`as`, `satisfies`, `!`, `<T>`); `identity as any` link.
8. `let`/`var` alias, alias reassigned, parameter, destructured binding.
9. Conditional initializer (`const f = c ? a : b`) and call-result initializer.
10. Re-export hops: `export { g } from`, `export * from`, `export { g as h }`, namespace member declared in another file.
11. Chain longer than 3, and a cycle (`const a = b; const b = a`): terminates, stays dynamic.
12. Mutable receiver: `const f = obj.fn` with `obj` a variable, instance, `this`, enum, class static.
13. Method, getter, class or constructor as final target; function merged with a namespace or class.
14. External target (`lib`, `node_modules`, `.d.ts`): not alias-bound (stays as today: class E or dynamic).
15. Shadowed names, local alias inside a function, default export alias, optional-chain call `f?.()`, `new f()`.
16. Counting test: the gate view equals the P-A numbers; the supplementary view equals the P-A numbers with alias-bound moved; no other class changes.

## 8. Separately labelled benchmark run (pre-registered)
- Run id `g1a-r3`, output `bench/results-r3/`, new analyzer commit, separate harness commit made before the run, same pinned repositories, tsconfig, scope, thresholds and seeds as before. Baseline and r2 files are never overwritten.
- Pre-registered pass conditions for P-B (set now, before any implementation; failing any one means P-B is not adopted as written, and a changed rule needs a new pre-registration):
  1. **Collateral:** every site that is not a `dynamic-callee` alias site has the same class and reason as in r2. Any other change is a failure.
  2. **Rule fidelity:** the set of alias-bound sites equals the audit's qualifying set (395 call sites, 83 declarations on fp-ts; 1 and 1 on mikro-orm), no more, no less (adjusted if the owner answers Q1 to Q3 differently).
  3. **Alias audit (independent):** a non-author reviewer judges all qualifying alias declarations (`audit-alias-declarations.csv`): zero `wrong-target` and zero `not-an-alias`.
  4. **Call-site sample (independent):** 50 alias-bound call sites drawn with seed 20261208 by the same sorted-key seeded procedure: at least 49 correct and zero fabricated.
  5. **Impact path on the real extractor output:** for every (final target, caller) pair of a qualifying alias, the real engine gives level `strongly_supported` or better with a path that contains the alias symbol (pairs already reached at the same or a higher level through another path are reported separately). For the excluded alias, no path through it.
  6. **No leakage:** a control set of 200 seeded unrelated (changed function, step) pairs has an identical result in r2 and r3.
  7. **Metrics:** gate view and supplementary view printed side by side as in section 5; gate numbers equal r2. The strict sub-view (final target is a function declaration only: 11 aliases, 50 call sites on the audited baseline) is printed as well, as a comparison, not as the scope.
  8. **Path correctness is judged separately from classification (independent):** classifying 395 call sites correctly does not make 395 impact paths correct. A non-author reviewer judges 50 (final function, caller) impact paths drawn with seed 20261209 from the real r3 output (same sorted-key seeded procedure). For each: the caller really calls the alias, the alias really is bound to that function, and the printed path explains that dependence. Pass: at least 49 of 50 correct, zero fabricated and zero wrong-target. Condition 5 (the engine produces the path) and this condition (the path is true) are both required.
- Passing these says the alias rule is correct and the path works on two repositories. It does not satisfy G1a-1 or G1a-3 for fp-ts, does not replace G1b, and is not impact-accuracy evidence on a real application.

## 9. Risks
- Over-reading: an alias-bound edge says "calls the alias", not "calls the target"; the report text must keep that wording.
- Annotation wider than target (75 aliases): the runtime function is the target's, the claimed signature may differ; no signature claim is made.
- Value change of the alias through `any`, `Object.defineProperty` or a mutated namespace is not detected; the same documented assumption as `readonly-function-property-assumed-fixed`; a limitation entry is required.
- Metric drift: avoided by section 5; any attempt to count alias-bound as R needs its own pre-registration.
- A bigger issue stays open: about 28% of fp-ts sites (parameters, call-result constants, curried callees) are dynamic by nature, so P-B cannot make fp-ts meet 15% (A+U).

## 10. Not requested here
No implementation, no harness change, no threshold or definition change, no run, no M4, no GO or NO-GO.
