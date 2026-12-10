# G1a targets (status: APPROVED by the owner on 2026-12-06 with a scope lock; locked configuration in `bench/g1a.config.json`)

Written before any run (since then both baselines ran; see docs/G1_VALIDATION.md). This file exists so that the targets were fixed
before any measurement (IMPLEMENTATION_PLAN 4.1, DECISIONS P2). Metadata was read on 2026-12-06
from the GitHub API (repository metadata and file tree only, no source downloaded). Counts are a
path heuristic (`*.ts`/`*.tsx` excluding `.d.ts`; "test" = path contains `.test.`, `.spec.`,
`/test` or `/__tests__/`) and **must be re-verified on the pinned checkout with the real tsconfig**
before approval is final.

## Criteria (from the plan)
At least 90% TypeScript by file count; 50 to 500 non-test source files; has a test suite;
permissive license; not written by us; one mainly functional or module style and one mainly class
based with interface injection; commit pinned; selection not adjustable after results.

## Proposed pair

| | Repository A (functional / module style) | Repository B (class based, framework-like) |
|---|---|---|
| Name | gcanti/fp-ts | mikro-orm/mikro-orm |
| URL | https://github.com/gcanti/fp-ts | https://github.com/mikro-orm/mikro-orm |
| Pinned commit | `c0a6472121c67a2b083e62fcff13e7d022e39d8f` (2026-04-20) | `1c398124bf2211d2ad3e22a69c040f4081cba9a5` (2026-12-05) |
| License (GitHub API) | MIT | MIT |
| Language (GitHub API) | TypeScript, 0 JS files in tree | TypeScript, 41 JS files in tree |
| Non-test `.ts` files (heuristic) | about 189 | about 350 |
| Root `tsconfig.json` | yes (`include`: src, test, scripts, perf, dtslint; `types`: vitest/globals) | yes (extends `tsconfig.build.json`, `paths` map each `@mikro-orm/*` to `packages/*/src`) |
| Why it is a hard case | Heavy generics and higher-kinded type encodings, `pipe` chains, many small exported functions: stresses resolution through generic and overloaded calls | Monorepo with decorators, entity metadata, interface-typed drivers and platforms, dynamic dispatch through abstract classes: stresses `H`, `A` and `any`-typed sites |
| Known risk | `lib: []` and `target: es5` in its tsconfig; may need the `vitest` types installed for a clean program | Single-tsconfig rule across a many-package monorepo: the root config may not include every package; the included set must be recorded and not widened after seeing results |

Neither repository is a user-facing application, so they serve G1a only (call and edge accuracy).
G1b needs a separate real application with identifiable journeys and runnable scenarios; none is
proposed yet. This is a gap, not something to paper over.

## Alternatives considered (not proposed)
- `honojs/hono` (MIT, about 264 non-test files, root tsconfig): mixed functional and class style,
  good backup for either slot, but its adapters carry their own tsconfig files.
- `typestack/typedi` and `inversify/InversifyJS`: DI-focused but below 50 non-test source files
  (typedi about 22; InversifyJS is now a multi-package layout).
- `typeorm/typeorm`: no root tsconfig and well above 500 non-test files.
- `lujakob/nestjs-realworld-example-app`: an application with flows, but no license in the GitHub
  API, about 34 source files and one test file; fails the criteria.

## What the owner must decide
1. Approve, or replace, repository A and repository B (replacement must be chosen before any run).
2. Approve the plan thresholds in 4.1 unchanged, or amend them now (DECISIONS P1).
3. Name the reviewers for the 100-edge precision samples and the 50-site classification samples.
   The author of the tool cannot be that reviewer.

## Verification on the pinned checkouts (2026-12-06, before any benchmark run)

Produced by `node bench/scripts/eligibility.mjs bench/work/<name>` (read-only). Checkouts were
fetched by exact SHA (`git fetch --depth 1 origin <sha>`) and verified clean. Dependencies were
installed without running any package script (`npm ci --ignore-scripts`; `corepack yarn install
--immutable --mode=skip-build`) so that third-party types resolve.

| Criterion | fp-ts | mikro-orm |
|---|---|---|
| Commit | c0a6472121c67a2b083e62fcff13e7d022e39d8f | 1c398124bf2211d2ad3e22a69c040f4081cba9a5 |
| License | MIT (LICENSE file, Giulio Canti) | MIT (GitHub API; LICENSE file present) |
| TypeScript share, tracked files (ts / (ts + js)) | 270 / 270 = 100% | 2142 / 2183 = 98.1% |
| Non-test source files in scope | 123 (`src/`) | 344 (`packages/*/src/`, counted by the harness) |
| In the 50 to 500 range | yes | yes |
| Has a test suite | yes (`test/`, 81 files in the program) | yes (`tests/` and per-package tests) |
| tsconfig | `tsconfig.json`, one, unmodified | root `tsconfig.json`, one, unmodified |
| Program size under that tsconfig | 267 files | 2140 files |
| Repository's own TypeScript | ^5.5.2 | 7.0.2 (native port); we analyze with 6.0.3 |
| Style | functional | class based |

Result: **both repositories meet every G1a eligibility criterion; no replacement is proposed.**

### Scope lock for mikro-orm (conditions 1 to 4 of the approval)
- tsconfig: the root `tsconfig.json` at the pinned commit, unmodified. It extends
  `tsconfig.build.json`, declares `paths` for `@mikro-orm/*` to `packages/*/src`, and has **no
  `include`**, so the program is every `.ts` file under the root except `node_modules` and `dist`
  (2140 files, 21 packages, `tests/`, `docs/`, `vitest.config.ts`).
- Packages in scope for the rates: all 21 under `packages/` (cli, core, decorators,
  entity-generator, knex-compat, libsql, mariadb, migrations, migrations-mongodb, mikro-orm,
  mongodb, mssql, mysql, oracledb, pglite, postgresql, reflection, seeder, sql, sql-js, sqlite),
  restricted to non-declaration files under `packages/*/src/`.
- Outside the rates, still in the graph: `tests/`, `docs/`, `vitest.config.ts`.
- Nothing is added or changed after results. A scope change would be a threshold-style change
  (plan section 5) and starts a new, separately labeled run.

fp-ts scope: `tsconfig.json` unmodified; rates over `src/**` (123 files); `test/`, `dtslint/`,
`perf/` and `scripts/` are in the program but outside the rates.

### Locked sampling
Seeds (`bench/g1a.config.json`): precision sample 20261206, classification sample 20261207.
Selection: sort the pool by a stable key, seeded Fisher-Yates (mulberry32), take the first 100
(edges of type `calls` or `references` whose source is in scope) and the first 50 (call sites
classed H, A or U in scope; all of them if fewer than 50).

### Counting rule
A call site is every `CallExpression` or `NewExpression` in scope, classified once by the extractor.
`import("./literal")` and literal `require("./x")` that resolve are static module loads and are not
call sites; non-literal ones are call sites of class U. A call whose target lies inside the
caller's own symbol (nested function) is class I and, like E, is outside N.
