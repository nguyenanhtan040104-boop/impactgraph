# Contributing

Thank you for helping. This project is small and strict about evidence, so please read this page first.

## Set up

Node.js 22 or newer and Git are required.

```
npm ci
npm test
```

`npm test` builds, type-checks the fixtures and the example, and runs every test with `node --test`. It must pass before you
open a pull request. Tests use real TypeScript projects compiled by the real checker and real Git repositories created in
temporary directories. A change that passes only against mocks is not complete.

## Where things are

| Path | What |
|---|---|
| `src/git/` | refs, merge base, status, diff, snapshot identity |
| `src/ts/` | program loading, symbol index, change mapping, edge extraction, test detection |
| `src/graph/` | graph model, builder, journey binding |
| `src/impact/` | flow search, completeness, test ranking |
| `src/journey/` | journey and config loading, validation, `init` |
| `src/report/` | impact report, renderers, `explain`, output files |
| `src/cli/` | the command line |
| `fixtures/`, `examples/shop/` | projects used by the tests; `examples/shop` is the sample application |
| `test/` | tests; `test/helpers/` builds repositories and projects |
| `bench/` | validation tooling for the gates; not part of the product |
| `docs/MVP_SPEC.md` | the behavior contract, with acceptance criteria AC-01 to AC-30 |

## Rules

1. **Behavior follows `docs/MVP_SPEC.md`.** If you want different behavior, change the spec in the same pull request and say why.
   Anything not in the spec is out of scope; put ideas in `docs/ROADMAP.md`.
2. **Never raise a level on a hunch.** Hop levels come from the table in spec section 4.1 only. No name-similarity guesses,
   no scores, no learned weights. A new edge type or reason code needs a spec change and a test for the positive and the
   negative case.
3. **Say what was not seen.** Unresolved code becomes an unresolved site with a reason, not a guessed edge.
4. **Deterministic output.** `graph.json` and `report.json` must be byte-identical for the same snapshot: sorted keys and
   arrays, no timestamps, no absolute paths, POSIX repo-relative paths.
5. **No dependency without a license check.** Apache-2.0 is the project license; add the dependency's license to `NOTICE`
   if required, and prefer none.
6. **Validation gates.** Thresholds, sampling seeds and labels for G1a, G1b and G2 are fixed before measurement and are
   changed only as `docs/IMPLEMENTATION_PLAN.md` section 5 allows. Do not tune the analyzer against gate data. The person who
   writes the analyzer must not be the only labeler or reviewer of a gate sample.
7. **Decisions are logged.** A choice that changes a threshold, a policy or a scope goes into `docs/DECISIONS.md`.

## Pull requests

Keep them small, with tests, and fill in the template. Describe what changed, what you ran, and what you did not verify.
Do not claim results you did not observe.

## Adding a test fixture

Flow cases live in `test/fixtures/flow-cases.ts` and are written to a temporary directory and type-checked before use. Larger
projects go under `fixtures/` with their own `tsconfig.json`, and must be added to the `check:fixtures` script.

## Conduct and security

See `CODE_OF_CONDUCT.md` and `SECURITY.md`.
