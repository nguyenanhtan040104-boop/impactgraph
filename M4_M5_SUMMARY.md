# M4 and M5 summary (2026-12-10)

Started on the owner's explicit instruction (DECISIONS row ad). Test run: 156 of 156 pass (`npm test`).

## M4 journey format (AC-01, AC-02)
- `src/journey/load.ts`: YAML and JSON through one parser (`yaml` 2.9.1, ISC, no dependencies; P4 resolved). J001 to J006 per file, J005 across files, J007 to J009 against the symbol index. Every problem is its own error with file, line and hint; `closestMatches` gives deterministic "did you mean".
- `src/journey/config.ts`: `.impactgraph/config.yml`, strict (unknown fields are CONFIG errors, exit 2).
- `src/journey/init.ts`, CLI `init [--dir]` and `journey validate [<file>...]`; `schemas/journey.schema.json`.
- Tests: `test/journey.test.ts` (one valid and nine invalid files through the real CLI, init twice, JSON, J008 fixed by `file`).

## M5 impact report (AC-03 to AC-09, AC-26, AC-28 and AC-30 wording)
- `src/report/impact.ts`: `analyzeRepository` (snapshot, project, graph, diff, change mapping, YAML journeys, flow search) and the pure `computeImpact`; `renderText`, `renderHtml`. The search itself is the M3 engine, not reimplemented.
- Every declared step is in the report; no path gives `no-evidence`. Cosmetic changes are listed and not searched. Truncated results keep their global level and are described in words; `bestWithinLimit` is carried.
- Tests: `test/report.test.ts` on real git repos with `fixtures/shop` and `fixtures/depth`.

## Choices made without the owner (review them)
1. A journey file with only comments is skipped with a note, not J004 (so the generated example validates). An empty or whitespace-only file is still J004.
2. When the entrypoint name exists nowhere, J007 wins even if `file` is wrong; J009 applies when the symbol exists but not in that file.
3. Completeness uses the 4.3.1 shape (`unresolvedSites`, `byReason`, `reachableSymbols`, `truncated`, `limit`, `notCounted`), not the shorter shape in the section 8 example. Section 8 and 4.3.1 disagree; the spec should be amended.
4. Journey errors stop `analyzeRepository` with exit 2, never a partial report.
5. The report omits `tests`, `testsRecommended` and `inputDigest` (M6, M7). The text and HTML are functional, not the final layout of M8.

## Known limits
- There is no `analyze` CLI command yet (M7), so M5 is reachable through the library only.
- AC-07 (value-reference at step level) is covered by the M3 engine tests, not repeated here.
- Entrypoint resolution uses the working tree's symbols, not the base commit's.
- Running the analyzer on Vendure is a separate authorization and has not been done.

# M7 summary (2026-12-10)
- CLI: `analyze --base [--head] [--out] [--format]... [--fail-on]`, `report [--from] [--format] [--out]`, `explain <id> [--from]`. Exit codes 0, 1 (findings at or above `--fail-on`, never counting no-evidence), 2 (usage, config, journey), 3 (git and tsconfig errors).
- `analyze` always writes `graph.json`, `report.json`, `report.html` (sorted keys, no timestamp, no absolute path); `--format` chooses what is printed.
- `inputDigest` and `dependencyFingerprint` (MVP_SPEC 3.7) are now in the snapshot. `.impactgraph/out` and a custom in-repo `--out` are excluded from status and untracked diffs, otherwise a second run would see its own output as a dirty tree.
- `explain` re-derives step chains from `graph.json` ignoring `maxDepth`; edge and node ids print evidence with `file:line` and excerpts. Test ids answer "not implemented (M6)".
- `schemas/report.schema.json` is NOT written yet (see below).
- Tests: `test/cli-analyze.test.ts`, 17 tests through the real CLI (AC-12 same-platform and CRLF, AC-13, AC-15, AC-16). AC-12 across Linux and macOS is not claimed: CI has not run there.
- Known limits: `report.json` carries a `display` block (names for renderers) that is not in the spec's example; `tests` and `exercisesStep` wait for M6; `explain` for a truncated step shows the full chain but not a per-test chain.

# M6 summary (2026-12-10)
Test run: 186 of 186 pass.
- `src/ts/tests.ts` `addTests`: a test is a project file matching the test patterns; node `test:<path>` (file level, not per `it`). `tests` edges: from each resolved call in a test file to a non-test symbol (the call's own level, confirmed in practice), and `import-only` (potential) to the module and every symbol of an imported module the test never calls into. Mocks (`jest.mock`, `jest.doMock`, `vi.mock`, `mock.module`, literal path resolving to a project file) are stored on the test node (`mocks`).
- `src/impact/tests.ts`: per-test mock cap (every hop touching a mocked file is at most potential, reason `mocked-module`), `exercisesStep`, journey links, and the lexicographic ranking of MVP_SPEC 5.2. Report gets `tests` and `summary.testsRecommended`; text, HTML and `explain test:<path>` show them.
- Tests: `test/tests-ranking.test.ts` (AC-10a, AC-10b, AC-11, AC-05b, AC-24 base, (a), (b) and no-link, AC-28 import-only) and an explain test.

## Choices made without the owner (review them)
1. Test granularity is the file, not the individual `it`/`test` block.
2. A test reached only by an `unknown` tests path is listed and ranked after all stronger tests, with no journey links (nothing unknown is used). Spec 5.2 names only confirmed, strongly_supported and potential.
3. Journey links come from every changed symbol with a non-unknown tests path; an unknown impact link is shown and flagged `usedForRanking: false`.
4. `distance` (key 4) is the smallest `dt` among changed symbols at the strongest level.
5. Import-only fans out to every symbol of the imported module, which can add many low-ranked tests on large modules.
6. Calls only (not value references) create `tests` edges. maxDepth does not truncate test paths.
7. Mock detection is syntactic on the three spellings above; `jest.mock` with a computed path, `vi.mock` aliases and auto-mocks are not seen.

## Known limits
- `exercisesStep` uses the same search from the step's entrypoint; a mock that cuts the chain makes it false (AC-10b), but a test double injected by hand (not a module mock) is not detected.
- Nothing claims coverage; `coverage-not-provided` and `history-not-used` are in every report.

# M8 summary (2026-12-10)
Test run: 191 of 191 pass.
- `src/report/render.ts` (new; the renderers moved out of `impact.ts`): the text summary follows MVP_SPEC 1.1 (header with base, merge-base and head; Changed; JOURNEY IMPACT with a `changed <- dependent   call at file:line` chain per hop; TESTS TO RUN FIRST; "Not analyzed" footer). Weak-evidence, truncation and completeness sentences are kept under each row.
- HTML: one file, inline CSS only, no script, no link, no external URL; `lang`, header, main, footer, h1/h2, a table with caption and `scope` headers, every impact row and every test expandable with `<details>`, level written in words, a visible `role="status"` banner when the tree is dirty, every repository string escaped.
- Tests (report.test.ts): AC-17 (landmarks, details per row, no script or URL, dirty banner present and absent, markup in names inert), text section order, level in words.

## Choices and limits
1. The step header shows "NO EVIDENCE" (no hyphen) as a label; the JSON status stays `no-evidence`.
2. Test names show the file path, not an individual `it`, because test granularity is the file (M6 choice 1). The 1.1 example `pricing.test.ts > calculates tax` cannot be produced.
3. Spec 1.1 shows `di-resolution` among unresolved reasons; that reason is reserved and not emitted (3.5), so real output lists the reasons the extractor emits.
4. Accessibility was checked structurally by tests only (landmarks, headings, scopes). No screen reader or contrast tool was run, and no accessibility claim is made beyond that.
5. `schemas/report.schema.json` is still not written.

# M9 summary (2026-12-10)
- `examples/shop`: the shop of `fixtures/shop` as its own project, with `.impactgraph/config.yml`, journeys `checkout` (high, four steps) and `reports` (low, one step), a README, and `.github/workflows/impactgraph.yml` (pull_request, `fetch-depth: 0`, `journey validate`, `analyze --base origin/<base> --head HEAD --fail-on confirmed`). `check:fixtures` type-checks it.
- `test/workflow.test.ts`: the CLI workflow end to end in a temporary git repo (init skips existing files, validate, PR branch with an edit to `roundCurrency`, `--fail-on confirmed` exits 1, saved report re-renders identically, `explain`, comment-only PR exits 0, output directory does not dirty the snapshot), plus a check that the workflow file runs the same command.

## Not done, and why
1. **The "nine-step workflow of the original brief" is not recorded anywhere in the repository** (MVP_SPEC says only that it is the definition of done). The test above covers the steps the CLI offers and says so in its comment; it must not be read as that list. The owner needs to supply or confirm the nine steps.
2. The workflow cannot run as-is: impactgraph is not published, so it installs from `vars.IMPACTGRAPH_SOURCE`, a placeholder the owner must set. It is also not active inside this repository (GitHub reads only the root `.github/workflows`). It has never run on GitHub.
3. AC-19 (Windows, macOS, Linux) needs the existing root `ci.yml` to run on GitHub; it has not run on Linux or macOS. No cross-platform claim.

## M9 follow-up
Owner decision (DECISIONS row ae): the CLI steps in `test/workflow.test.ts` are the definition-of-done test, in place of the unrecorded nine steps of the original brief. Still open: the workflow has never run on GitHub, `IMPACTGRAPH_SOURCE` must be set, and Linux and macOS CI has not run.

# M10 summary (2026-12-10)
Added README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, ROADMAP, CHANGELOG, two issue templates and a PR template. Nothing is published and no version is tagged.
- Verified: a fresh `git clone` of the committed repository, `npm ci`, `npm run build`, then the README quick start run literally (copy of `examples/shop` into a new git repo, edit `roundCurrency`, `journey validate` exit 0, `analyze --fail-on confirmed` exit 1 with CONFIRMED on `checkout / calculate_total`, `explain`). Done once, on Windows with Git Bash and Node 22.20.0.
- NOT verified: macOS and Linux (the plan's "three OSes" requirement is therefore open), and a clone from a real remote (the repository has no remote).
- Owner must fill in: the security and conduct contact address in `SECURITY.md` (deliberately left empty, no address was invented), the `<repository-url>` in README, and whether the README status wording is acceptable. Version strings: `package.json` says 0.0.0 while the tool reports 0.1.0.

# report.schema.json (2026-12-10)
`schemas/report.schema.json` (JSON Schema 2020-12) describes `report.json` exactly as written, `additionalProperties: false` throughout, with conditionals: `no-evidence` has null changedSymbol, distance and bestPath; a truncated result has a null `bestPath` and `flowOmittedReason`.
- `test/schema.test.ts` validates real reports (confirmed with tests, clean commit with mocked and unknown links, dirty tree with unmapped files, truncated, no tests, canonical JSON round trip) and checks that seven kinds of drift are rejected. The validator is a 60-line one in the test, restricted to the keywords the schema uses (it throws on any other), so no dependency was added. It has not been cross-checked against an independent validator such as Ajv.
- Differences from the MVP_SPEC section 8 sketch, all in the implementation: `completeness` uses the 4.3.1 shape; `snapshot.dirtySummary` has no `ignoredInputs`; `journeyImpacts` rows exist for every step including `no-evidence`; a `display` block (names for renderers) is included and marked unstable; tests use `testPath`/`journeyLinks` fields as built in M6. The spec section 8 text has not been amended; the owner should decide whether to amend the spec or the code.
- `graph.json` has no schema yet.

# graph.schema.json (2026-12-10)
`schemas/graph.schema.json` describes `graph.json` as `analyze` writes it (nodes, edges, unresolved sites, call-site stats, optional snapshot), `additionalProperties: false`, evidence required on every edge and site (AC-14), id prefix per node kind, test nodes with role `test`, module nodes with file, range and role.
- `test/graph-schema.test.ts` validates the files `analyze` wrote for `fixtures/shop` (all node kinds except type, enum and variable, and every edge type except `extends`, were asserted present), `fixtures/depth` and a project covering four unresolved reasons, checks id order, and rejects ten kinds of drift. The shared validator moved to `test/helpers/jsonschema.ts`.
- Not covered by a real graph in these tests: node kinds `type`, `enum`, `variable`; edge type `extends`; unresolved reasons `dynamic-callee` and `unresolved-symbol`. The schema allows them from the TypeScript types in `src/graph/model.ts`, not from observed output. The same validator limit applies: not cross-checked with Ajv.
- The schema does not check that an edge's `from` and `to` exist in `nodes` or that an excerpt equals the source text; AC-14 tests do the latter.

# Spec section 8 (2026-12-10)
MVP_SPEC section 8 was rewritten to match the implementation (DECISIONS row af); the earlier note that the spec was not amended no longer applies. Resolved afterwards (DECISIONS row ag): `ignoredInputs` was removed from 3.7. Earlier note: section 3.7 still lists `ignoredInputs` in `dirtySummary`, which the code does not produce. Either implement it or delete it from 3.7; not decided.
