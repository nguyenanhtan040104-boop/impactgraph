# Reviewer instructions for the P-B alias audit (only after the owner approves P-B work; separate from G1a-4 / G1a-5)

Do this after, and independently of, the baseline G1a-4 and G1a-5 samples. Same rules: you did not write or tune the analyzer; judge from the source of the analyzed repository only; write `unsure` when you cannot decide; the analyzer author may not fill or approve any verdict.

File: `bench/results/fp-ts/audit-alias-declarations.csv` (84 rows, pinned checkout in `bench/work/fp-ts`). Columns up to `flags` are the analyzer-side facts. Fill the last two columns.

For each row open `alias_declaration` (file:line). The row claims: this `const` is an alias, its value is exactly the function at `claimed_final_target`, and it can never hold anything else.

| VERDICT | When |
|---|---|
| `alias-points-at-target` | The `const` is initialized (directly or through the listed chain) with the function at `claimed_final_target`, nothing in the source reassigns or wraps it, and no cast changes what it is. |
| `wrong-target` | It is an alias, but of a different function than claimed. |
| `not-an-alias` | It is not a plain alias (wrapper, conditional, call result, cast, mutable, or not a function). |

Rows whose `mechanical_rule_result` is `excluded` are listed so you can check that the exclusion is right: write `exclusion-correct` or `exclusion-wrong` plus a comment. Write a comment for every verdict other than `alias-points-at-target` and `exclusion-correct`. Do not be generous. The pre-registered pass condition is zero `wrong-target` and zero `not-an-alias` among rows that qualify (`bench/PROPOSAL_P-B.md` section 8).

## Two points added after the owner's review
1. This sheet judges only the link alias to target, independently of any call edge. A call that really goes to the alias proves nothing about what the alias is bound to. The full chain caller, alias, target function is judged later, separately, on the 50 impact paths (`bench/PROPOSAL_P-B.md` condition 8). Do not infer the alias verdict from how often the alias is called.
2. Rows flagged `overload-set-of-N-function-declarations` end in one function symbol with several declarations (overload signatures plus implementation). Confirm explicitly in the comment that all listed declarations belong to the one function the alias is bound to; if they do not, the verdict is `wrong-target`.
