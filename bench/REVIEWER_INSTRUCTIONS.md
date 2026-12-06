# Reviewer instructions for the G1a samples

You are asked to judge samples drawn by a fixed seeded procedure from the analyzer's output. You
should not have written or tuned the analyzer. Please do not look at the analyzer's source to decide
a verdict; judge from the source code of the analyzed repository alone. Do not search for the
"intended" answer: if you cannot decide, write `unsure` and say why. `unsure` counts against the
tool, not for it.

Files per repository, in `bench/results/<repo>/`:
- `sample-precision.csv`: 100 edges of type `calls` or `references`.
- `sample-classification.csv`: up to 50 call sites that the analyzer classed H, A or U.
- The analyzed code is the pinned checkout in `bench/work/<repo>` (commit in `run.json`).

## Precision sample (G1a-4)
For each row, open the source at `evidence_file:evidence_line` (the context column shows it). The
row claims: in `from`, there is a call (type `calls`) or a value use (type `references`) of `to`.
Fill `VERDICT` with exactly one of:

| Verdict | Meaning |
|---|---|
| `correct` | The code at that location really calls or references the symbol `to`, as that symbol is declared in the repository. |
| `wrong-target` | There is a call or reference at that location, but it is to a different declaration than `to`. |
| `fabricated` | There is no such call or reference at that location (the excerpt does not contain it). |

Notes. `reason = owner-symbol-attribution` means the analyzer says the callee is a member declared
inside the object literal that `to` names; judge `correct` if the call really reaches a member of
that object literal, `wrong-target` otherwise. A call through an interface or abstract member is
`correct` if `to` is that declared member (the analyzer does not claim which implementation runs).
A `confidence` of `unknown` on an `ambiguous-target` edge is `correct` when `to` is one of the real
candidates. Do not judge the confidence level here, only whether the relationship exists and points
at `to`.

## Classification sample (G1a-5)
For each row the analyzer says: this call site is class H (resolved to an interface or abstract
member), A (several candidate declarations) or U (not resolvable) with the given reason. Fill
`VERDICT` with `accurate` or `inaccurate`:

| Class and reason | `accurate` when |
|---|---|
| H | the callee is declared by an interface or abstract member (the implementation is chosen at runtime) |
| A, `ambiguous-target` | the receiver or callee really can refer to more than one declaration |
| U, `any-typed-call` | the callee or its receiver really has type `any` or `unknown` |
| U, `computed-member-call` | the call is `obj[expr](...)` with a non-literal key |
| U, `dynamic-callee` | the callee is a parameter, a mutable variable, a destructured binding, or a function-typed property or signature that is not statically one function |
| U, `dynamic-import` | `import(x)` or `require(x)` with a non-literal argument |
| U, `eval-like` | `eval`, `Function` or `new Function` |
| U, `unresolved-symbol` | the name has no resolvable declaration even with dependencies installed |

If you think the callee is in fact statically resolvable to one declaration (for example a `const`
bound to a function expression the analyzer did not follow), write `inaccurate` and say what the
target is in the comment. That feedback is exactly what this sample is for.

## Rules
- Work independently; write a one-line comment for every non-`correct` and non-`accurate` row.
- Return the filled CSV files unmodified except for the two last columns.
- Do not be generous: when the evidence does not show the relationship, it is not `correct`.
- The analyzer's author may not fill, edit or approve any verdict.

## How the result is computed (fixed in advance)
G1a-4 passes only with at least 98 `correct` of 100 and zero `fabricated`; the report also states
the 95% Wilson lower bound. G1a-5 passes with at least 90% `accurate`. `unsure` rows count as not
correct and not accurate.
