# ImpactGraph

Given a TypeScript repository, journeys you declare by hand, and a Git base, ImpactGraph reports which journey steps a
change may affect, how strong the evidence is, the chain of edges behind each claim, and which tests relate to the change.

**Status: pre-release, not published.** The validation gates in `IMPLEMENTATION_PLAN.md` (G1a analysis accuracy, G1b ground
truth and product value, G2 developer usefulness) are decisions for the project owner. None of them is declared passed,
failed or locked in this repository, so do not read this tool as validated. Results describe the repositories and changes
tested, not code in general.

## What it says, and what it does not

- `confirmed` means a resolved call chain connects the change to the step. It does not mean behavior changes.
- `no-evidence` means no static path was found. It is not a claim of no impact; the report prints the unresolved sites
  downstream of each step so you can judge.
- `potential` means "possibly related" (module-level, import-only or mocked). It is never evidence of changed behavior.
- No coverage, no history, no risk score, no AI. Dynamic code (any-typed calls, computed member calls, `eval`, framework
  routing, decorators, object-literal implementations) is recorded as unresolved or not seen, never guessed.

The full rules are in `MVP_SPEC.md`.

## Requirements

Node.js 22 or newer, Git, and a TypeScript project with exactly one `tsconfig.json` to analyze.

## Quick start (from source)

ImpactGraph is not on npm. Build it from a clone, then try it on the bundled example. Replace `<repository-url>` with
where you obtained the source.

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
impactgraph init [--dir <path>]
impactgraph journey validate [<file>...]
impactgraph analyze --base <ref> [--head WORKTREE|HEAD|<sha>] [--out <dir>]
                    [--format text|json|html]... [--fail-on confirmed|strongly_supported|potential|unknown]
impactgraph report [--from <report.json>] [--format text|html] [--out <file>]
impactgraph explain <id> [--from <report.json>]
```

Exit codes: 0 success; 1 findings at or above `--fail-on`; 2 usage, configuration or journey error; 3 analysis or
snapshot error (bad ref, no merge base, shallow clone, unsupported `--head`, dirty tree with `--head HEAD`, tsconfig).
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
    file: src/payment/payment-service.ts   # only when the name is ambiguous
```

`impactgraph journey validate` reports errors J001 to J009 with file and line. `schemas/journey.schema.json` is provided for
editor completion. Optional configuration lives in `.impactgraph/config.yml` (see `impactgraph init`).

## Limits you should know

- The tool analyzes the files on disk, so `--head` can only name the checked-out commit or the working tree.
- Deleted and renamed symbols are not traced; changing an interface member is not propagated to implementations.
- Test granularity is the test file; coverage is not provided.
- `schemas/report.schema.json` and `schemas/graph.schema.json` describe `report.json` and `graph.json` as the tool writes them (it follows the implementation, which differs
  from the sketch in `MVP_SPEC.md` section 8 in places listed in `M4_M5_SUMMARY.md`).
- Cross-platform: the test suite passed on ubuntu-latest, macos-latest and windows-latest in one GitHub Actions run (CI #3, commit 8b73188, Node 22, workflow
  `.github/workflows/ci.yml`). One run, one Node version; this is not a claim about other versions or about analysis accuracy.

## Documents

`MVP_SPEC.md` (behavior), `ARCHITECTURE.md`, `IMPLEMENTATION_PLAN.md` (milestones and gates), `DECISIONS.md` (decision
log), `ROADMAP.md` (not in the MVP), `CHANGELOG.md`, `CONTRIBUTING.md`.

## License

Apache-2.0, see `LICENSE` and `NOTICE`.
