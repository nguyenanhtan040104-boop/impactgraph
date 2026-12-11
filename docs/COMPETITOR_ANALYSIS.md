# COMPETITOR_ANALYSIS

Status: Phase 1 draft for review. Research date: 2026-12-06.

## How this was researched

- GitHub repository search (public REST API, queries listed in the appendix), sorted by stars.
- The README of each close candidate was read directly. Star counts, licenses and dates
  come from the GitHub API on the research date.
- Commercial and platform products were checked through their own documentation pages
  (URLs below). Marketing numbers are vendor claims and are not repeated here as facts.

**Limits of this research.** It is based on READMEs and documentation, not source code. A README
describes intent, not verified behavior. GitHub search is keyword based, so a project that
uses different words can be missed. Launchable, Sourcegraph, CodeQL, Codecov and similar
products were **not** examined; absence from this document is not a claim about them.

## Summary of the finding

The space "git diff to impacted tests" for TypeScript is **already occupied** by several
small, active, open-source tools. Building another one would not be defensible.
The space "git diff to declared user journeys, with per-edge evidence and an explicit
Unknown state" shows **no mature occupant** in this search; two tiny prototypes touch it.
That gap is real but narrow.

## Projects found

### A. Open-source, closest to ImpactGraph

| Project | Stars / License | Last push | What it does (per its README) | Overlap | Source |
|---|---|---|---|---|---|
| hoklims/semctx | 4 / Apache-2.0 | 2026-12-04 | Reads a TypeScript Git diff, shows touched exported contracts, declared rules (`@invariant`, `@tag critical`) and tests; ends in PASS/WARN/BLOCK verdict; no LLM, no network. | Diff to symbols to tests for TypeScript; local, deterministic. | https://github.com/hoklims/semctx |
| DiffCI/core | 4 / MIT | 2026-12-06 | "Verification for AI coding agents": selects affected tests/checks, runs them before push, leaves a receipt, falls back to the full suite when evidence is incomplete. | Test selection from a diff; evidence-aware fallback; CI integrations. | https://github.com/DiffCI/core |
| itaywol/testless | 5 / MIT | 2026-08-02 | tree-sitter function-level graph (JS/TS, Go, Rust); structural diff; selects tests; "selection is always a superset", falls back to everything. | Function-level graph and diff to tests. | https://github.com/itaywol/testless |
| dhart-tools/pelican | 2 / unspecified (NOASSERTION) | 2026-10-05 | Suggests which tests to run for TypeScript/React changes, ranked with plain-English reasons; "recall first". | Ranked tests with reasons. | https://github.com/dhart-tools/pelican |
| vighriday/Veris | 3 / MIT | 2026-09-07 | Behavioral diff for AI-written code over MCP; ts-morph call graph; its own README documents that earlier versions guessed call edges by name. | ts-morph graph; honesty about guessed edges. | https://github.com/vighriday/Veris |

### B. Open-source prototypes that mention user journeys

| Project | Stars / License | Created | What its README says | Source |
|---|---|---|---|---|
| e23cs249-sketch/rippleguard | 0 / none | 2026-09-27 | Hackathon prototype; shows ripple effects across code, tests, user journeys, security paths, docs for a demo React+TS shop; "AI Change-Impact" tool. | https://github.com/e23cs249-sketch/rippleguard |
| harshitSingh1/Counterfactual_CI | 0 / none | 2026-10-17 | Graph-powered prototype (FalkorDB, FastAPI, React) connecting functions, endpoints, components, tests and user journeys; traces "recorded" graph relationships. | https://github.com/harshitSingh1/Counterfactual_CI |

Both are very young, have no license and no stars. Whether their relationships are derived
by analysis or entered by hand is **not established** by the README and the code was not read. They show the *idea* is not unique; they do not show a maintained, trusted tool.

### C. Established products and platform features (documentation read)

| Product | Approach (per docs) | Relevance | Source |
|---|---|---|---|
| Nx `affected` | Git finds changed files, project graph maps files to projects, dependents are added; lockfile change marks everything affected by default. | Project-level, not symbol or journey level. Strong baseline users already know. | https://nx.dev/docs/features/ci-features/affected |
| Jest `--findRelatedTests` / `--changedSince` | Runs tests related to given source files or to changes since a branch. | File-level test selection built into the runner. | https://jestjs.io/docs/cli |
| Datadog Test Impact Analysis | Per-test coverage matched against changed files; tracked files and unskippable tests as safeguards; docs list known cases where tests can be wrongly skipped. | Coverage-based selection (commercial). Candid about limits. | https://docs.datadoghq.com/tests/test_impact_analysis/how_it_works/ |
| Azure DevOps Test Impact Analysis | Records test-to-code dependencies in a baseline run, later selects impacted, previously failing and new tests, with a safe fallback. | Historic origin of the idea. | https://learn.microsoft.com/en-us/vsts/build-release/test/test-impact-analysis |
| Develocity Predictive Test Selection | Machine-learned model from Build Scan history; Conservative/Standard/Fast profiles; simulator. | Statistical, not explainable by code relationship. | https://docs.gradle.com/develocity/predictive-test-selection |
| Facebook Predictive Test Selection (paper) | Learns failure probability per test from history. Reported roughly halving test infrastructure cost while catching over 95% of individual failures and over 99.9% of faulty changes (authors' figures). | Research baseline for "historical failures" signal. | https://arxiv.org/abs/1810.05286 |

### D. Foundations ImpactGraph would build on

| Component | License (verified via GitHub API) | Source |
|---|---|---|
| TypeScript Compiler API (`TypeChecker.getSymbolAtLocation`, `getAliasedSymbol`) | Apache-2.0 | https://github.com/microsoft/TypeScript |
| TypeScript wiki, "Using the Compiler API" | n/a (docs) | https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API |

Licenses of any other dependency (for example a YAML parser) are **not yet verified**
and must be checked in milestone M0 before adoption.

## Feature comparison

Legend: **Y** documented in README/docs, **P** partial or implied, **-** not documented,
**?** could not determine. Based on documentation, not on running the tools.

| Capability | semctx | DiffCI | testless | pelican | Veris | RippleGuard | Counterfactual CI | Nx affected | ImpactGraph (planned MVP) |
|---|---|---|---|---|---|---|---|---|---|
| Git diff input | Y | Y | Y | Y | Y | ? | Y | Y | Y |
| Symbol-level (not file-level) | Y | ? | Y | ? | Y | ? | P | - | Y |
| TypeScript support | Y | Y | Y | Y | Y | Y | Y | Y | Y (only language) |
| Recommends tests | Y | Y | Y | Y | P | P | Y | P | Y (secondary) |
| Runs the tests | - | Y | - (prints commands) | - | - | - | - | Y | - |
| Declared, versioned user journeys as input | - | - | - | - | - | ? | ? | - | **Y (core)** |
| Output stated per journey step | - | - | - | - | - | P | P | - | **Y (core)** |
| Per-edge evidence with source location | P | P | ? | P (reasons) | P | P | P ("evidence paths") | - | **Y (every edge)** |
| Explicit "Unknown" for unresolvable links | - | P (fallback to all) | P (fallback to all) | - | P | ? | ? | - | **Y (first-class)** |
| Works without AI/LLM | Y | Y | Y | ? | ? | - (AI prototype) | ? | Y | Y |
| Needs a database | - | - | - | - | P (its README mentions `INSERT OR REPLACE`, which implies SQL storage) | ? | Y (FalkorDB) | - | - |
| Static HTML report | ? | P | ? | ? | ? | ? | - (web app) | - | Y |

The grep for the words journey / user flow / end-to-end in the READMEs of semctx, DiffCI,
testless, pelican and Veris found no journey concept. testless and DiffCI mention e2e tests
only as "always run" configuration.

## Overlaps (be honest about them)

1. **Diff to impacted tests for TypeScript is fully covered** by at least four active
   projects. ImpactGraph cannot claim this as a differentiator. In the MVP, test
   recommendation is a by-product of the evidence graph, not the headline.
2. **Declared rules and tags** in semctx (`@tag critical`) are an adjacent idea to journey
   criticality.
3. **Safety through fallback** (DiffCI, testless) already addresses "never silently skip".
   ImpactGraph addresses the same risk differently (surfacing uncertainty to the human),
   which is a difference of philosophy, not of capability.

## Remaining gaps (what no found project does)

1. Journeys as a **first-class, version-controlled input** that the analysis answers
   against ("is `checkout / process_payment` affected by this diff, and why").
2. A **graded answer per journey step** with the chain of edges, each carrying source
   location and provenance, instead of a flat list of tests.
3. **Unknown as an explicit result** instead of widening to "run everything" or guessing.
   Veris's own README admits that guessed call edges were a real defect in its first
   versions, which supports treating guessing as a known failure mode.

## Where ImpactGraph is not different

- The analysis technology (TypeScript checker, call graph) is not novel. Anyone can build it.
- The novelty is the **contract**: journeys in, graded explainable answers out. This is a
  product and trust-model difference, thin as a technical moat.
- Two prototypes already point at the same idea. They are immature, but a mature tool
  could add journeys with modest effort.

## Verdict (details in DISCOVERY.md)

Differentiation exists but is **narrow**. It is enough to justify a small, gated MVP and
not enough to justify a large build. See the go/no-go gates in IMPLEMENTATION_PLAN.md.

## Appendix: queries run

GitHub repository search, sorted by stars (top 6 to 8 read):

- `test impact analysis typescript`
- `change impact analysis call graph typescript`
- `affected tests git diff user journey` (no results)
- `ts-morph call graph`
- `user journey code impact analysis`
- `user journey test impact`
- `critical user flows code change impact typescript` (no results)
- `journey map code symbols impact` (no results)
- `business flow impact analysis git diff` (no results)

Web search (documentation pages): Nx affected, Jest CLI, Datadog Test Impact Analysis,
Azure DevOps Test Impact Analysis, Develocity Predictive Test Selection, Facebook
Predictive Test Selection, TypeScript Compiler API.
