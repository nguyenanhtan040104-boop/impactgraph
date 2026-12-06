# P-B technical analysis: `const` alias chains reported as `dynamic-callee` (analysis only, nothing implemented)

Status: owner put P-B on hold. This is the requested analysis of the 399 fp-ts cases, with a proposed conservative rule. No analyzer change. Data: `bench/results/<repo>/analysis-alias-cases.json`, produced by `bench/scripts/analyze-alias-cases.mjs` (read-only, baseline inputs only; hashes in `SHA256SUMS.diagnosis`).

## What the 399 sites are
- 399 call sites, **84 distinct alias declarations**, 71 distinct final targets. The count of sites overstates the amount of judgment needed: 84 declarations can be audited by a person.
- Pattern: a `const` declared with an initializer that is an identifier or a property access, whose chain of `const` links ends in declarations that the analyzer already treats as statically bound (a function declaration, or a `const` initialized with a function expression). Example, read in the pinned source: `src/Array.ts:86` `export const isNonEmpty: <A>(as: Array<A>) => as is NonEmptyArray<A> = NEA.isNonEmpty`, final target `src/NonEmptyArray.ts:64`.
- mikro-orm: 1 alias case in 365 `dynamic-callee` sites (`equalsFn = equals`, `packages/core/src/utils/Utils.ts:282`, same file). P-B would matter for fp-ts-style code and almost not at all for class-based code.

| Dimension | Result (399 sites) |
|---|---|
| Final declaration kind | const function-like 345; function declaration 37; overloaded function declarations 17 (2 or 3 declarations, same function); method 0; class 0 |
| Final target location | in project 399; outside the project 0 |
| Chain length | 1 link 334; 2 links 54; 3 links 11 |
| Callee shape at the call site | identifier 362; member access 37 |
| Alias and target in different files | cross-file 354; same file 45 |
| Alias carries a type annotation | yes 342; no 57 |
| `as` / `satisfies` / `!` in the chain | 4 sites (the examples seen are the `make: ... = unsafeCoerce` pattern in `src/Const.ts`; the other cases were not read one by one) |
| Chain goes through an import or re-export specifier | 11 sites |
| Receiver of a property access in the chain | namespace import of a module in 344 sites; 55 sites are plain identifier aliases with no receiver; no site has a receiver that is an object variable, class instance or `this` |

## Safely traceable versus uncertain
Traceable (all 84 declarations qualify on the data, but this is evidence about fp-ts only):
- every link is a `const` with an initializer, so it cannot be reassigned;
- every property-access link has a namespace-import receiver (ES module namespace members are read-only for the compiler);
- every final target is a project function declaration or a `const` function expression, so it cannot be a getter, a method of a mutable object or an external declaration;
- no final target is a method, class or accessor.

Uncertain, and why they were not folded into "safe":
- 4 sites with a cast in the chain: a cast can change the type the alias claims, though not the runtime function. Not a false edge, but the type no longer proves the target.
- 11 sites through import or re-export specifiers: depends on module resolution being correct; a broken or ambiguous export would bind the wrong thing. Here the checker resolved them, but a general rule needs to refuse unresolved or multiply-declared exports.
- Annotated aliases (342): the annotation can be wider or different from the target's type (for example a monomorphic wrapper type over a generic function). The runtime function is still the target; what changes is the claim about its signature.
- Not present in fp-ts but real in other code: `const f = obj.method` (loses `this`), `const f = cond ? a : b`, `export let`, `const f = await import(...)`, getters, `Object.defineProperty`, Proxy, and a namespace object that is mutated (`ns.fn = other`, possible through `any`). None of these is in the 399 by construction, but a rule has to exclude them explicitly.

## Potential false-positive scenarios for a general rule
1. Alias to a mutable member: `const f = state.handler` where `state` is a variable, so the final declaration is a property of a mutable object. Must stay dynamic.
2. Alias of a method: `const f = Class.prototype.m` or `obj.m` changes `this`; the target is one declaration but calling it is not the same as calling the method.
3. Overload sets bound together: fine (same function), but an overload set merged with a namespace or class declaration is not.
4. Re-export that points at several declarations (declaration merging): would be ambiguous, not R.
5. Barrel files: a chain through `export * from` can hide a shadowed name; refuse when the resolved symbol has more than one declaration across modules.
6. Edge confidence: claiming `confirmed` through a chain that includes a cast or annotation would overstate the evidence.

## Observation that changes the shape of the proposal
The baseline graph already links these aliases to their targets: all 84 alias declarations are indexed symbols, 72 have a direct `references` edge (strongly supported, reason `value-reference`) to the final target, and the other 12 reach it through a longer alias chain (each link has its own `references` edge). Example: `sym:src/Array.ts#isNonEmpty` has `references` to `sym:src/NonEmptyArray.ts#isNonEmpty`. So a call to the alias could be bound to the alias symbol itself (the one declaration the checker names at the call), without the analyzer ever asserting what the chain ends in. Impact then reaches the call through the existing edges at the weaker of the two levels.

## Proposed conservative rule (not implemented)
Call to a `const` alias binds to the alias symbol, not to the end of the chain, when all of these hold:
1. the callee symbol has exactly one declaration, a `const` variable declaration indexed by the analyzer;
2. its initializer, after removing only parentheses (no cast, no `satisfies`, no `!`), is an identifier or a property access whose receiver is an ES namespace import;
3. following the initializer, every link is again such a `const`, at most 3 links, and the chain ends in declarations that the existing rule already calls statically bound and that live in the project (no external, no method, no class, no getter);
4. the symbol the checker resolves for every link has exactly one declaration, or an overload set of function declarations only;
5. anything else, including casts, re-exports that resolve to several declarations, `let`/`var`, optional chains and conditional initializers, stays `dynamic-callee`.

Effect if adopted: a `calls` edge to the alias symbol with confidence `strongly_supported` (not `confirmed`, because the end of the chain is inferred through references edges, not asserted), a new reason such as `resolved-const-alias`, and a note naming the chain. Class R or a new class would have to be decided by the owner: counting it as R changes what R means; counting it separately changes the table and the thresholds' meaning. This needs an explicit owner decision before any measurement, and the original thresholds could not be applied to a redefined R without a pre-registered amendment (plan section 5).

Open questions for the owner: (a) is a call through an alias class R, class H-like, or a new class; (b) is `strongly_supported` the right ceiling; (c) is the 15 percent bar for unresolved plus ambiguous meaningful for fp-ts-style code at all, given that about 28 percent of its sites are parameters and call-result values that no static rule here will bind.

Required before any implementation: regression fixtures for each exclusion in the false-positive list, a mutation check that the tests fail without the rule, and a separately labelled revised run.
