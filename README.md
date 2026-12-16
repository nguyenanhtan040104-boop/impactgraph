# ImpactGraph

[![CI](https://github.com/nguyenanhtan040104-boop/impactgraph/actions/workflows/ci.yml/badge.svg)](https://github.com/nguyenanhtan040104-boop/impactgraph/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/impactgraph)](https://www.npmjs.com/package/impactgraph)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

**Which user journeys can this code change touch? ImpactGraph answers with a chain of evidence you can follow, and says
"no evidence" instead of guessing.**

Given a TypeScript repository, journeys you declare by hand, and a Git base, ImpactGraph reports which journey steps a
change may affect, how strong the evidence is, the chain of edges behind each claim, and which tests relate to the change.

**Status: pre-release (0.1.x is on npm), not validated.** The validation gates in `docs/IMPLEMENTATION_PLAN.md` (G1a analysis accuracy, G1b ground
truth and product value, G2 developer usefulness) are decisions for the project owner. None of them is declared passed
in this repository (the G1b `run-2` attempt stopped early at S10; see below), so do not read this tool as validated. Results describe the repositories and changes
tested, not code in general.

## What it says, and what it does not

- `confirmed` means a resolved call chain connects the change to the step. It does not mean behavior changes.
- `no-evidence` means no static path was found. It is not a claim of no impact; the report prints the unresolved sites
  downstream of each step so you can judge.
- `potential` means "possibly related" (module-level, import-only or mocked). It is never evidence of changed behavior.
- No coverage, no history, no risk score, no AI. Dynamic code (any-typed calls, computed member calls, `eval`, framework
  routing, decorators, object-literal implementations) is recorded as unresolved or not seen, never guessed (optional
  opt-in framework adapters can model bounded NestJS/TypeORM/GraphQL wiring below `confirmed`; see below).

The full rules are in `docs/MVP_SPEC.md`.

## See it in 30 seconds

```
git clone <repository-url> impactgraph && cd impactgraph
npm ci && npm run build
npm run demo
```

`npm run demo` copies `examples/shop` into a temporary git repository, changes the rounding helper
`roundCurrency` on a branch and analyzes that branch. Nothing in your clone is modified. The report, shortened:

```
Changed: src/util/money.ts#roundCurrency
Steps: 1 confirmed, 0 strongly_supported, 0 potential, 0 unknown, 4 no-evidence.

  checkout / calculate_total   CONFIRMED   journey criticality: high
      roundCurrency <- PricingService.calculate   call at src/pricing/pricing-service.ts:13 [confirmed, resolved-single-declaration]
      PricingService.calculate <- checkout/calculate_total   entrypoint at .impactgraph/journeys/checkout.yml:9
  checkout / add_to_cart       NO EVIDENCE   (not a claim of no impact)
  checkout / process_payment   NO EVIDENCE
  checkout / confirm_order     NO EVIDENCE   3 unresolved sites downstream (any-typed-call, computed-member-call, dynamic-callee)
  reports  / render_receipt    NO EVIDENCE

TESTS TO RUN FIRST
  1  test/pricing.test.ts        confirmed, distance 2
  2  test/checkout.e2e.test.ts   confirmed, distance 3
```

The same run as the single-file HTML report:

![ImpactGraph HTML report for the demo: one confirmed step, four with no evidence](docs/assets/report-example.jpg)

Each line of the chain is a call or declaration you can open at the given file and line. `npm run demo -- --keep` keeps
the temporary copy so you can open its `report.html`.

## Requirements

Node.js 22 or newer, Git, and a TypeScript project with exactly one `tsconfig.json` to analyze.

## Quick start (from source)

To use the published package: `npm install impactgraph`, then run `npx impactgraph --help` inside a git repository.
The 0.1.x versions are pre-releases and are not validated (see the status above). To work on the source or run the bundled
example, build it from a clone. Replace `<repository-url>` with where you obtained the source.

```
git clone <repository-url> impactgraph
cd impactgraph
npm ci
npm run build

# a scratch copy of the example, as its own git repository
cp -r examples/shop ../shop-demo
cd ../shop-demo
git init -b main
git add -A
git commit -m base

# change a helper, on a branch
git checkout -b precision
sed -i 's/value \* 100) \/ 100/value * 1000) \/ 1000/' src/util/money.ts
git commit -am "raise precision"

node ../impactgraph/dist/src/cli/main.js journey validate
node ../impactgraph/dist/src/cli/main.js analyze --base main --fail-on confirmed
node ../impactgraph/dist/src/cli/main.js explain step:checkout/calculate_total
```

(`sed -i` is for GNU sed; on macOS use `sed -i ''`, or just edit `src/util/money.ts` by hand.) The `analyze` command prints
the summary, writes `graph.json`, `report.json` and `report.html` to `.impactgraph/out/`, and exits 1 here because
`checkout / calculate_total` is CONFIRMED.

## Commands

```
impactgraph init [--dir <path>] [--auto]
impactgraph journey validate [<file>...]
impactgraph analyze --base <ref> [--head WORKTREE|HEAD|<sha>] [--out <dir>]
                    [--format text|json|html]... [--fail-on confirmed|strongly_supported|potential|unknown]
impactgraph report [--from <report.json>] [--format text|html] [--out <file>]
impactgraph explain <id> [--from <report.json>]
impactgraph mcp
```

Exit codes: 0 success; 1 findings at or above `--fail-on`; 2 usage, configuration or journey error (also a report or graph
file that is edited or does not match its schema); 3 analysis or snapshot error (bad ref, no merge base, shallow clone,
unsupported `--head`, dirty tree with `--head HEAD`, tsconfig); 4 unexpected error (one line on stderr; add `--debug` to any
command to print the stack trace).
`--fail-on` counts only impacts with a level, never `no-evidence`.

## Declaring journeys

One file per journey in `.impactgraph/journeys/` (`.yml`, `.yaml` or `.json`):

```yaml
version: 1
journey: checkout
criticality: high          # high | medium | low, optional
steps:
  - name: calculate_total
    entrypoint: PricingService.calculate
  - name: process_payment
    entrypoint: PaymentService.charge
    file: src/payment/payment-service.ts   # only when ambiguous; path relative to the repository root
```

`impactgraph journey validate` reports errors J001 to J009 with file and line. `schemas/journey.schema.json` is provided for
editor completion. Optional configuration lives in `.impactgraph/config.yml` (see `impactgraph init`).

**Zero-config discovery:** run `impactgraph init --auto` to scan NestJS `@Controller`/`@Resolver` handlers, Express/Fastify/Hono
routes (`router.get/post/...`), and Next.js App Router `route.ts(x)` handlers, generate starter `.impactgraph/journeys/auto-*.yml`
files (never overwriting existing ones), and detect matching framework adapters.

## Use with Claude Code / Cursor (MCP)

Instead of asking an LLM to guess whether an AI-generated edit broke checkout or login, expose ImpactGraph's deterministic
static analyzer directly to your coding agent over stdio MCP (`impactgraph mcp`, zero extra dependencies):

```bash
# Claude Code
claude mcp add impactgraph -- npx impactgraph mcp
```

Or in `.mcp.json` / Cursor MCP config:

```json
{
  "mcpServers": {
    "impactgraph": {
      "command": "npx",
      "args": ["impactgraph", "mcp"]
    }
  }
}
```

Exposes three read-only tools: `impactgraph_analyze`, `impactgraph_validate_journeys`, and `impactgraph_explain`.

## Opt-in framework adapters (experimental)

By default, ImpactGraph analyzes pure TypeScript static calls only (`adapters: []`). For NestJS / TypeORM / GraphQL
codebases, you can opt in to built-in, statically compiled framework adapters in `.impactgraph/config.yml` (`version: 1`
is required):

```yaml
version: 1
adapters:
  - nestjs-di             # APP_GUARD, @UseGuards, single-provider @Inject / useExisting (di-resolution)
  - typeorm-subscribers   # @EventSubscriber listenTo() & @Entity lifecycle hooks (orm-entity-lifecycle)
  - graphql-fields        # @Field() getters, @ResolveField, schema-first @Entity getters (graphql-field-serialization)
```

Every adapter edge is stamped `origin: "framework"` and **clamped by the engine below `confirmed`** (at most
`strongly_supported`, or `potential` for un-decorated schema-first entity getters). Ambiguous multi-provider bindings,
dynamic `useFactory`/`useValue` providers, and global subscribers without `listenTo()` never emit edges; they are
recorded as unresolved sites instead. When `adapters` is omitted or empty, output is byte-identical to core analysis.

## Using it as a pull-request check

`analyze --fail-on confirmed` exits 1 when a journey step has a confirmed impact, so it can fail a CI job.
`examples/shop/.github/workflows/impactgraph.yml` is a workflow you can copy: it installs the published package at a pinned
version, validates your journeys and runs the check on every pull request (it needs `fetch-depth: 0` so the merge base is
available, and a committed `package-lock.json` for `npm ci`). To use it, run `npx impactgraph init`, declare your journeys, and
copy the file to `.github/workflows/impactgraph.yml` at the root of your repository. The steps were run by hand in a scratch
copy of the example (a pull request that changes `roundCurrency` fails the check, a comment-only change passes); the workflow
itself has not run on GitHub yet.

## Limits you should know

- The tool analyzes the files on disk, so `--head` can only name the checked-out commit or the working tree.
- Deleted and renamed symbols are not traced; changing an interface member is not propagated to implementations.
- Test granularity is the test file; coverage is not provided.
- `schemas/report.schema.json` and `schemas/graph.schema.json` describe `report.json` and `graph.json` as the tool writes them (it follows the implementation, which differs
  from the sketch in `docs/MVP_SPEC.md` section 8 in places listed in `docs/M4_M5_SUMMARY.md`).
- Cross-platform: for commit 33ead4c the test jobs passed on ubuntu-latest, macos-latest and windows-latest, each on Node 22
  and on Node 24 (6 jobs, workflow `.github/workflows/ci.yml`; counts read from the job logs: 223 tests, 0 failed; on Linux
  and macOS 3 tests are skipped because they need Windows 8.3 short names). This is not a claim about other Node versions or
  about analysis accuracy.

## Where it resolves more, where it resolves less

Measured, not validated. These numbers come from the G1a runs in `docs/G1_VALIDATION.md` (pinned commits, automatic
metrics only; the review results for G1a-4 and G1a-5 are not declared as a gate outcome). They describe call-site classification on two public
repositories, not how accurate the impact reports are.

| Repository (pinned commit) | Calls resolved to one declaration | Unresolved or ambiguous |
|---|---|---|
| mikro-orm (class-based, `packages/*/src`, 11,670 call sites) | 89.79% | 5.10% |
| fp-ts (point-free functional style, `src`, 5,048 call sites) | 54.66% | 45.34% |

These are the baseline values. A later rule change moved some fp-ts sites from unresolved to "declared member of an
interface" without changing the resolved share (section 9 of `docs/G1_VALIDATION.md`). fp-ts fails two of the pre-registered
thresholds (G1a-1 and G1a-3); that result is recorded as it was and has not been changed or excused.

What the fp-ts diagnosis found (same document, section 3): most unresolved calls go through a function that the caller
passes in (13.55% of calls), a constant computed from a call result (11.03%), an interface property typed as a function
(9.07%) or a chain of `const` aliases to one function (7.90%). The first two are dynamic by nature. The alias-chain case
is a limitation of this tool that is not fixed.

Other things measured or seen:

- Memory: analyzing mikro-orm (2,140 files in the TypeScript program) ran out of memory with the default Node heap
  (about 2 GB) and finished with a 12,288 MB heap in about 2.4 minutes. Peak memory was not measured.
- In an exploratory run on Vendure core, labels written by an AI chat (not gate evidence, no verdict): of 98 change and
  journey-step pairs labeled as impacted, 50 got `no-evidence` and 16 got `confirmed`, and 69 of the 98 were marked
  unsure by the labeler (`docs/DECISIONS.md`, row bo). These are counts of labels and report levels only; they are not a
  measured accuracy.
- G1b gate attempt on Vendure core (`run-2`): **stopped at S10 (4 of 20 reviewer disagreements, limit 2). This is not a
  clean gate pass**; labels were not edited. Labeler and reviewer ran as two separate AI subagent sessions (disclosed in
  the report), not two people. After the stop, diagnostic metrics were computed on the frozen labels: G1b-1 24/57 (42.11%,
  fail); G1b-2 false negatives 71/126 (56.35%, fail); G1b-6 precision 72.37% and recall 43.65% against Baseline B at
  20.86% and 84.92% (fail); G1b-3 not evaluable (9 distinct changes, 10 needed); G1b-4a/4b/4c/5 pass; G1b-D 0/13 on
  analyzer paths (under a literal reading of Lock 9.3 the denominator may be 15–17 and the numerator on those extra pairs
  is unreviewed/unknown). Most missed pairs sit behind NestJS DI guards, TypeORM subscribers and hydration, GraphQL
  getters, state-machine and strategy hooks, and path-insensitive static calls. Counts only, no Vendure source. See
  [`bench/g1b-discovery/GATE_RUN2_FINAL_REPORT.md`](bench/g1b-discovery/GATE_RUN2_FINAL_REPORT.md).
- Not decided: the outcome of G1a-4 (edge precision) and G1a-5 (classification accuracy). No repository other than
  these three was measured.

## Documents

Start with [`docs/MVP_SPEC.md`](docs/MVP_SPEC.md) (behavior contract) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md): milestones and validation gates
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decision log
- [`docs/ROADMAP.md`](docs/ROADMAP.md): what is not in the MVP
- [`docs/DISCOVERY.md`](docs/DISCOVERY.md), [`docs/COMPETITOR_ANALYSIS.md`](docs/COMPETITOR_ANALYSIS.md), [`docs/G1_VALIDATION.md`](docs/G1_VALIDATION.md): background and validation design
- [`bench/g1b-discovery/GATE_RUN2_FINAL_REPORT.md`](bench/g1b-discovery/GATE_RUN2_FINAL_REPORT.md): G1b `run-2` S10-stopped gate report and post-run findings
- [`CHANGELOG.md`](CHANGELOG.md), [`CONTRIBUTING.md`](CONTRIBUTING.md), [`SECURITY.md`](SECURITY.md)

## License

Apache-2.0, see `LICENSE` and `NOTICE`.
