# Changelog

Format: newest first. The 0.1.x versions are pre-releases: packages on npm (0.1.0 and 0.1.1 published 2026-12-11) and a GitHub pre-release for 0.1.0; the validation gates in docs/IMPLEMENTATION_PLAN.md are not declared passed.

## 0.3.0 (pre-release, 2026-12-17)

- `impactgraph init --auto`: zero-config entrypoint discovery for NestJS `@Controller`/`@Resolver`, Express/Fastify/Hono routes, and Next.js App Router `route.ts(x)` handlers (including `export const GET/POST/...`), plus automatic framework adapter detection; never overwrites existing files.
- `impactgraph mcp`: zero-dependency JSON-RPC 2.0 stdio MCP server exposing `impactgraph_analyze`, `impactgraph_validate_journeys`, and `impactgraph_explain` directly to Claude Code, Cursor, and other MCP clients.
- Modernized single-file HTML report styling in `src/report/render.ts` (card layout, dark/light theme, wrapped code blocks) while keeping all AC-17 accessibility, zero-script, and zero-external-URL guarantees intact.

## 0.2.0 (pre-release, 2026-12-17)

- Built-in, opt-in `FrameworkAdapter` architecture configured via `adapters` in `.impactgraph/config.yml` (default `[]`, byte-identical to v0.1.2 when disabled).
- Engine-enforced trust ceiling across `applyFrameworkAdapters`, `buildFlow`, and `explain`: every `origin: "framework"` edge is clamped below `confirmed` (never `confirmed`), verified by invariant tests.
- Added three built-in opt-in adapters with real TypeScript fixtures and tests:
  - `nestjs-di` (`di-resolution`): global `APP_GUARD` (route/GraphQL handler or public non-private methods), `@UseGuards`, single-provider `@Inject(TOKEN)`, and transitive `useExisting` chains; ambiguous/dynamic providers record namespaced unresolved sites and emit no edges.
  - `typeorm-subscribers` (`orm-entity-lifecycle`): `@EventSubscriber` with concrete `listenTo()` and `@Entity` lifecycle decorators matched strictly to TypeORM receiver types (`Repository`, `EntityManager`, `*QueryBuilder`, `DataSource`, `Connection`), preventing false positives on `Array.find`, `Map.delete`, `repo.delete`, and non-ORM `save`.
  - `graphql-fields` (`graphql-field-serialization`): `@Field()` getters/methods and `@ResolveField` (`@Resolver(() => T)` and schema-first `@Resolver('T')`) at `strongly_supported`, plus un-decorated schema-first `@Entity` getters capped at `potential`.
- Updated `schemas/graph.schema.json` to allow optional `origin` (`"core" | "framework"`) on edges.
- Added `docs/G2_PROTOCOL_DRAFT.md` and `docs/PROPOSAL_V02_FRAMEWORK_ADAPTERS.md`.

## 0.1.2 (pre-release, 2026-12-11)

- `report` and `explain` check `report.json` against `schemas/report.schema.json` and the top level of `graph.json` against `schemas/graph.schema.json`; an edited or mismatching file exits 2 with a one-line error instead of failing later.
- `report.graph` must be a plain file name beside `report.json` (no directory part, no `..`, no absolute path).
- Unexpected errors exit 4 with one line (`error[INTERNAL]`); `--debug` prints the stack trace. Before, they ended as an uncaught exception with exit code 1, which a CI job reads as "findings".
- A file or directory named on the command line that cannot be used (`journey validate` with a missing file or a directory, `--out` pointing at a file or a directory that cannot be written) now exits 2 with a one-line usage error; before, these ended as unexpected errors.
- `graph.json` must be a regular file: a symbolic link is refused (the test is skipped on systems that cannot create symbolic links).
- `examples/shop/.github/workflows/impactgraph.yml` is copy-and-run: it installs the published package pinned to 0.1.1 with `npm ci` (the example now has a `package-lock.json`); the placeholder `IMPACTGRAPH_SOURCE` is gone. The steps were run by hand in a scratch copy; the workflow has not run on GitHub.
- README: one-sentence summary, CI, npm and license badges, and the pull-request check section rewritten.
- CI runs the test suite on Node 22 and 24 on all three systems. The JSON-schema validator moved from the tests into `src/util/`.

## 0.1.1 (pre-release, 2026-12-11)

- Documentation and packaging only: the README shipped inside the package now says 0.1.x is on npm (the 0.1.0 package page still showed "not published"). Analysis behavior is unchanged; `toolVersion` and `providerVersion` in `graph.json` and `report.json` now read 0.1.1, so outputs of the two versions differ in those fields only.
- `package.json`: `private` removed, `prepublishOnly` builds before publishing.

## 0.1.0 (pre-release, 2026-12-10)

- M0 skeleton: Node 22, strict TypeScript, `node:test`, Apache-2.0, CI matrix for Linux, macOS and Windows.
- M1 Git and snapshot layer: refs, merge base, status, hunks, untracked files, dirty-tree rules, `inputDigest`.
- M2 symbol index: symbols with stable ids, hunk to changed-symbol mapping, cosmetic-change detection.
- M3 graph and flow engine: edges with evidence and provenance, unresolved sites with reasons, canonical `graph.json`,
  two-phase flow search, `maxDepth` as a reporting limit, completeness.
- M4 journeys: YAML and JSON loader, validation J001 to J009, entrypoint resolution with suggestions, `init`,
  `journey validate`, `schemas/journey.schema.json`. Adds the `yaml` dependency (ISC).
- M5 impact report: journey impacts per step, truncation wording, completeness and weak-evidence wording.
- M6 tests: test detection, `tests` edges, mocked-module cap, journey links, `exercisesStep`, ranking.
- M7 CLI: `analyze`, `report`, `explain`, `--fail-on`, exit codes, `inputDigest` and `dependencyFingerprint`.
- M8 reports: terminal summary per spec 1.1 and a single-file accessible HTML report.
- M9 sample: `examples/shop`, a pull-request workflow and an end-to-end CLI workflow test.
- `schemas/report.schema.json` and `schemas/graph.schema.json`, checked against real output by `test/schema.test.ts` and `test/graph-schema.test.ts`.
- M10 release preparation: README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, ROADMAP, CHANGELOG and templates.
- `npm run demo` (`tools/demo.mjs`): runs `examples/shop` end to end in a temporary repository; README gains a sample report and a pull-request check section; `package.json` gains repository, bugs, homepage and keywords (still `private`).
- Repository tidy-up: project documents moved to `docs/` (index in `docs/README.md`), the Python search prototype moved to `bench/prototypes/`, a screenshot of the HTML report added to the README.

Validation gates G1a, G1b and G2 are separate from this list and are the owner's decisions.
