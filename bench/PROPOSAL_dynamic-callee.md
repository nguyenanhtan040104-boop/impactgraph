# Change proposal (NOT implemented, awaiting owner approval): two `dynamic-callee` classification changes

> **Note added 2026-12-12 (the text below is unchanged and is kept as the historical proposal; it is out of date).** Part P-A was approved by the owner and implemented (DECISIONS row s; `docs/G1_VALIDATION.md` section 9). Part P-B in this file is superseded by `bench/PROPOSAL_P-B.md`, which pre-registers a different design (DECISIONS row t); P-B is **not approved for implementation**. The status line below ("NOT implemented, awaiting owner approval") therefore no longer describes P-A.

Status: proposal only. Baselines `97a1aef`, `7338c24`, `2e6b8c5` stay as the historical record. If approved, the change gets its own commit, its own run ID (for example `g1a-r2`) and its own results folder; thresholds, scope, seeds and benchmark definitions stay as they are. A second-run result is never presented as the original result.

Evidence: `docs/G1_VALIDATION.md` sections 3 to 5, `bench/results/fp-ts/diagnosis-dynamic-callee-detail.json`.

## P-A. Function-valued interface/abstract property to class H

Before: a call whose callee symbol is a `PropertySignature` (or an `abstract` `PropertyDeclaration`) is `U(dynamic-callee)`. A `MethodSignature` or abstract method is class H, with a `calls` edge of confidence `confirmed`, reason `resolved-single-declaration`, evidence note "declared member of an interface or abstract class".

After: a call is class H when all of these hold: the callee symbol has exactly one declaration; it is a property signature declared directly in an `interface`, or an `abstract` property of an abstract class; the checker reports a call signature for its type; it is not a mutable property of a concrete class or object literal. The edge and the note are identical to the method-signature case. No claim is made about which implementation runs. The dead branch in `isDeclaredMember` becomes reachable.

Not covered (stay `dynamic-callee`): properties of concrete classes unless `readonly` with a function initializer (rule unchanged), object-literal members, anonymous type literals, parameters, variables, bindings, any-typed values.

Estimated impact (arithmetic, fp-ts only): 458 sites U to H; (A+U)/N 45.34% to 36.27%; R/N unchanged at 54.66%. All 458 fp-ts sites meet the conditions. mikro-orm impact unknown (not examined).

Risks. (1) The metric improves, impact recall does not: implementers are usually object literals or instances, which are not linked to the interface member, so a change in an implementer still does not reach callers through this member. (2) A property typed with an overloaded or union callable type may hide several signatures; the rule uses the declaration, not signature count. (3) A `readonly` interface property can be satisfied by different functions at different construction sites, which is exactly why this is H, not R.

Regression tests to add: interface with method signature and with property signature produce the same class and edge shape; abstract property; mutable property of a concrete class stays `dynamic-callee`; object-literal member unchanged; type-literal property unchanged; property whose type is not callable is not H; MVP_SPEC 3.5 and DECISIONS entry.

## P-B. Follow `const` alias chains to one bound function

Before: `const g = h` or `const g = ns.h` (any type annotation) is `dynamic-callee` because the initializer is not function-like.

After: a call to `g` binds to the declaration(s) at the end of the chain when every link is a `const` variable with an initializer that is an identifier or property access, the chain is at most 6 links, no link is `let`/`var`/parameter/property, and every final declaration is already statically bound by the existing rule. Evidence note records the chain. Edge confidence `confirmed`, reason a new `resolved-alias` (needs a spec change).

Estimated impact (fp-ts only): up to 399 sites U to R; R/N 54.66% to 62.56% when combined with P-A; (A+U)/N to 28.37%.

Risks. (1) `export const isNonEmpty: T = NEA.isNonEmpty` has an annotation that may be wider than the target; the edge goes to the target, not to the annotation. (2) Cross-module alias chains depend on resolved imports; a broken import must not produce an edge (handled by requiring a final bound declaration). (3) A `const` holding a property access of an object that is mutated later is not a function guarantee; the rule requires the final declaration to be a named function, not a member of a mutable object. (4) New reason code means a schema and spec change.

Regression tests to add: single-hop and multi-hop alias, alias across modules through an import, alias to a mutable property (stays dynamic), alias to a parameter (stays dynamic), cycle (`const a = b; const b = a` terminates and stays dynamic), chain longer than 6, alias to an overloaded function declaration (all declarations bound), the `isNonEmpty` shape from fp-ts as a fixture.

## What this does not fix
After both changes fp-ts would still be at about 62.56% R and 28.37% (A+U) by arithmetic, because 1,402 sites (27.77% of N) are parameters, bindings, call-result constants and call-result callees. Whether a 15% unresolved-plus-ambiguous bar fits point-free, higher-order code is an open question for the owner about the thresholds; it is not answered here and no threshold is changed.

## Proposed separate run (only after approval)
New commit, new run ID, same config (scope, seeds, thresholds unchanged), fp-ts and mikro-orm both re-run, with new samples drawn by the same seeded procedure from the new output and reviewed independently. The report would show baseline and revised results side by side and label the revised run as post-hoc.

## Not proposed
Parameter, binding and call-result callees (dynamic by nature); return-value analysis; counting H inside R (definition change); any threshold change.
