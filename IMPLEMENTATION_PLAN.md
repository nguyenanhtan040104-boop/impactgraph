# IMPLEMENTATION_PLAN

Status: Phase 1 plan for review. Sizes are relative effort (S, M, L), not calendar
estimates. Acceptance IDs refer to MVP_SPEC.md section 9.

## Working rules for every milestone

- Small pull-request-sized steps; each milestone ends with passing tests and a short
  written summary (what changed, files, test results, known limits, next milestone).
- Real fixtures only; no milestone is complete if its tests pass only against mocks.
- A milestone is not complete if its acceptance criteria are not met. No "mostly done".
- No scope added without owner approval. New ideas go to ROADMAP.md.

## Milestones

| # | Milestone | Deliverable | Acceptance | Size |
|---|---|---|---|---|
| M0 | Project skeleton | `package.json`, strict `tsconfig`, `node:test` runner, lint/format config, CI on Linux, macOS, Windows, LICENSE, empty CLI printing version. Verify the license of every dependency before adding it (YAML parser). Decide open questions (license, name, test runner). | AC-19 skeleton passes on 3 OSes | S |
| M1 | Git layer | Resolve refs, read changed files, parse `--unified=0` hunks (old and new ranges), renames, file content at a revision; clear errors for missing ref and shallow clone. Test harness that builds real git repos from fixture snapshots. | AC-13 (git parts) | S |
| M2 | TypeScript symbol index | Load Program from tsconfig, enumerate symbols with ids and ranges, map hunks to changed symbols, cosmetic detection. | Changed-symbol parts of AC-03, AC-09 | M |
| M3 | Edge extraction + unresolved sites | `calls`, `references`, `references_type`, `extends`, `implements_member`, `declares`, `imports`; unresolved site detection with reason codes; evidence and provenance on every edge; canonical `graph.json` writer. First benchmark on a synthetic project. | AC-14, AC-20, AC-12 (graph part), AC-18 (first measurement) | L |
| **G1** | **Gate: feasibility on real code** | Run M3 on at least two real open-source TypeScript repos of different styles (license reviewed, owner approves the picks). Report resolved vs unresolved call-site shares and a hand-checked sample of edges for correctness. **Owner decides continue, change approach, or stop (Option C).** | Written G1 report | S |
| M4 | Journey format | Schema, loader (YAML and JSON), validator with codes J001 to J009, entrypoint resolution with suggestions, `journey validate`, `init`. | AC-01, AC-02 | M |
| M5 | Impact engine | Reverse propagation, path grading (4.2), step aggregation (4.3), completeness, truncation reporting, module-level cap. | AC-03 to AC-09 | L |
| M6 | Test detection and ranking | Test file and case detection, `tests` edges, mock downgrade, deterministic ranking with reasons. | AC-10, AC-11 | M |
| M7 | CLI and JSON report | `analyze`, `report`, `explain`, exit codes, `--fail-on`, error messages, versioned `report.json`, schemas under `schemas/`. | AC-12, AC-13, AC-15, AC-16 | M |
| **G2** | **Gate: usability** | Sample app plus one real repo; at least three developers other than the author define a journey and read a report (unscripted, observed). **Owner decides continue, pivot to Option B, or stop.** | Written G2 report with verbatim feedback | S |
| M8 | Text and HTML reports | Terminal summary; single-file static HTML with expandable evidence, accessible markup, escaping. | AC-17 | M |
| M9 | Sample app and CI | `examples/shop` with journeys, a pull-request scenario, GitHub Actions workflow, end-to-end test running the full nine-step workflow in a temporary repo. | Definition of done workflow; AC-16, AC-19 | M |
| M10 | Release preparation | README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, ROADMAP, CHANGELOG, issue and PR templates, contributor guide for adding a rule or fixture, npm publish dry run. Nothing is published without owner approval. | Fresh-clone install and quick start verified on 3 OSes | M |

## Dependencies between milestones

```
M0 -> M1 -> M2 -> M3 -> G1 -> M5
              \-> M4 --------/   \-> M6 -> M7 -> G2 -> M8 -> M9 -> M10
```

M4 can proceed in parallel with M3 once M2 exists, because the journey resolver needs the
symbol index but not edges.

## Fixture plan

1. `fixtures/shop` (hand-written, realistic): described in MVP_SPEC section 9. Changes for
   each acceptance case are stored as ordered commits so the harness checks out real history.
2. `fixtures/no-tests`, `fixtures/broken`: missing-evidence cases.
3. Synthetic generator for the benchmark (not committed as output; generator is).
4. Real open-source repos for G1: pinned by commit SHA, license reviewed, not vendored
   unless the license allows it; otherwise cloned in CI at a pinned SHA.

## Risks and mitigations

| Risk | Effect | Mitigation |
|---|---|---|
| Real code is mostly dynamic; most paths Unknown | Tool cannot answer | G1 measures this before the expensive milestones |
| Hand-declared journeys too costly | No adoption | G2; consider route-based entrypoint helpers in the roadmap, not the MVP |
| Edge extraction wrong (the failure Veris documents) | Loss of trust | AC-14 plus hand-checked samples at G1; no heuristic name matching |
| Windows path and line-ending bugs | Non-deterministic output | CI on 3 OSes from M0; normalize at the git and file boundary |
| Competitor adds journeys | Differentiation gone | Re-check at each gate |
| Scope creep toward UI and AI | Never finishes | Out-of-scope list in MVP_SPEC section 1; owner approval needed |

## Open questions that block M0

1. Project license (MIT or Apache-2.0).
2. Keep the name ImpactGraph.
3. `node:test` or Vitest.
4. Minimum Node version (proposal: 20).

## Stopping point

Phase 1 ends here. No product code has been written. Phase 2 (M0 to M3, up to G1) starts
only after the owner approves or amends these five documents.
