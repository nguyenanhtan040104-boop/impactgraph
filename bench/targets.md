# G1a target proposal (status: PROPOSED, awaiting owner approval)

Nothing below has been cloned, built or run. This file exists only so that the targets are fixed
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
