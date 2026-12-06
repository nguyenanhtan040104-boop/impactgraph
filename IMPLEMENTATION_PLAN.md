# IMPLEMENTATION_PLAN

Status: revision 2 (owner review applied; see DECISIONS.md). Sizes are relative effort
(S, M, L), not calendar estimates. Acceptance IDs refer to MVP_SPEC.md section 9.

## 1. Working rules for every milestone

- Small steps; each milestone ends with passing tests and a short written summary (what
  changed, files, test results, known limits, next milestone).
- Real fixtures only. A milestone whose tests pass only against mocks is not complete.
- A milestone is not complete if its acceptance criteria are not met.
- No scope added without owner approval. New ideas go to ROADMAP.md.
- Owner constraints: Apache-2.0, Node 22 or newer, `node:test`, one tsconfig per analysis,
  no UI, no AI, no database in the MVP.

## 2. Milestones

| # | Milestone | Deliverable | Acceptance | Size |
|---|---|---|---|---|
| M0 | Skeleton | `package.json` (engines node >=22), strict `tsconfig`, `node:test` runner, format and lint config, Apache-2.0 LICENSE and NOTICE, CI on Linux, macOS, Windows, CLI printing its version. License check of every dependency, including the YAML parser, before adoption. | AC-19 skeleton | S |
| M1 | Git and snapshot layer | Ref and merge-base resolution, `git status` parsing, snapshot identity and dirty rules (MVP_SPEC 3.7), hunk parsing (old and new ranges, renames, pure deletions), untracked files as additions, `inputDigest` with CRLF normalization, unmapped-change classification. Harness that builds real git repos from fixture snapshots. | AC-13 (git parts), AC-21, AC-22 | M |
| M2 | TypeScript symbol index | Program from the single tsconfig, symbols and ids, hunk to changed-symbol mapping, cosmetic detection with the scanner on head and base files. | Changed-symbol parts of AC-03, AC-09 | M |
| M3 | Edges, unresolved sites, flow engine core | `calls`, `references`, `references_type`, `extends`, `implements_member`, `declares`, `imports`; unresolved sites with reason codes; call-site statistics for G1a; evidence and provenance on every edge; canonical `graph.json` with stable edge ids; the flow search (3.2.1, 4.2), view limit (4.2.1) and completeness (4.3.1), run against programmatically bound journey steps. The `bench/` sampling tool for G1a is **not** part of this step and remains pending before G1a. | AC-14, AC-20, AC-12 (graph part), AC-23, AC-25, AC-26, AC-27, AC-28 (M3 part), AC-29, AC-30 | L |
| **G1a** | **Gate: analysis accuracy on real code** | Section 4.1. Owner decides continue, redesign, or stop. | Written G1a report | S |
| M4 | Journey format | Schema, loader (YAML and JSON), validator J001 to J009, entrypoint resolution with suggestions, `journey validate`, `init`. | AC-01, AC-02 | M |
| M5 | Impact report | Wire the M3 engine to the YAML journeys of M4: step aggregation, `bestWithinLimit` and truncation in the report, completeness and weak-evidence wording in text and HTML. The search itself already exists and is not reimplemented. | AC-03 to AC-09, AC-28 report wording | M |
| **G1b** | **Gate: ground truth and product value** | Section 4.2. Owner decides continue, pivot to Option B, or stop. | Written G1b report | M |
| M6 | Tests and ranking | Test detection, `tests` edges, per-test mock cap, journey links, `exercisesStep`, ranking with criticality evidence. | AC-10a, AC-10b, AC-11, AC-24 | M |
| M7 | CLI and JSON report | `analyze`, `report`, `explain`, exit codes, `--fail-on`, error messages, versioned `report.json`, schemas under `schemas/`. | AC-12, AC-13, AC-15, AC-16 | M |
| **G2** | **Gate: developer usefulness** | Section 4.3. | Written G2 report with verbatim feedback | S |
| M8 | Text and HTML reports | Terminal summary matching section 1.1 of the spec; single-file static HTML with expandable evidence, accessible markup, escaping, dirty-tree banner. | AC-17 | M |
| M9 | Sample app and CI | `examples/shop`, pull-request scenario, GitHub Actions workflow, end-to-end test of the nine-step workflow in a temporary repo. | Definition of done; AC-16, AC-19 | M |
| M10 | Release preparation | README, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, ROADMAP, CHANGELOG, issue and PR templates, contributor guide. Nothing is published without owner approval. | Fresh-clone install and quick start verified on three OSes | M |

Order: M0, M1, M2, M3, **G1a**, M4, M5, **G1b**, M6, M7, **G2**, M8, M9, M10. Work on labels
and ground-truth drivers for G1b may start during M3 to M5, but only by people who do not
see tool output (section 3).

## 3. Validation protocol (applies to G1a, G1b and G2)

1. **Pre-registration.** Targets (repositories and commit SHAs), the sampling seed, metric
   definitions and thresholds are written down and committed **before the first measurement
   run**. The commit hash is recorded in DECISIONS.md. Labels for G1b are committed with
   their content hash before the tool runs on them.
2. **Independence.** The tool's author must not be the only labeler or reviewer. At least
   half of the labeled changes and all manual edge reviews in G1a are done by someone else
   (the owner or another developer). The author's labels, if any, are marked as such.
3. **No post-hoc thresholds.** Thresholds are not changed after results are seen, except as
   section 5 allows, with the original result still published.
4. **Failure is publishable.** A failed gate produces a report in `docs/gates/` stating
   which metrics failed. The owner then decides: redesign, pivot to Option B, or stop.
5. **Honest scope.** Results describe the repositories and changes tested. They are not
   claimed to generalize.

## 4. Gates

### 4.1 G1a: analysis accuracy (after M3)

**Targets.** Two TypeScript repositories chosen and recorded in `bench/targets.md` (name,
URL, commit SHA, license, reason) and approved by the owner **before** any run. Criteria:
at least 90% TypeScript by file count; 50 to 500 non-test source files; has a test suite;
permissive license; not written by us; one mainly functional or module style and one
mainly class based with interface injection; commit pinned. Selection must not be adjusted
after seeing results.

**Definitions.** A call site is a call or `new` expression in a non-test, non-declaration
source file of the project. Each is classified by the extractor as exactly one of:

| Class | Meaning |
|---|---|
| R | resolved to exactly one concrete project declaration |
| H | resolved to an interface or abstract member (dispatch hop; resolved but not concrete) |
| A | ambiguous target (several declarations) |
| U(reason) | unresolved, by reason code from MVP_SPEC 3.5 |
| E | resolved to a declaration outside the project (`node_modules`, default libs); excluded from rates, reported as a count |

N = R + H + A + U.

**Metrics and thresholds (per repository; all must pass in both).**

| ID | Metric | Pass |
|---|---|---|
| G1a-1 | Unique resolution rate = R / N | at least 70% |
| G1a-2 | `unresolved-symbol` rate = U(unresolved-symbol) / N | at most 5% (higher means the analysis environment is broken, not that code is dynamic) |
| G1a-3 | Unresolved plus ambiguous rate = (A + U) / N | at most 15% |
| G1a-4 | Precision of resolved edges: a seeded random sample of 100 `calls` and `references` edges per repository, each judged correct, wrong target, or fabricated (evidence excerpt lacks the claimed call or reference) by a reviewer who is not the author | at least 98 correct and zero fabricated; the report also states the 95% Wilson lower bound (about 93% when 98 of 100) |
| G1a-5 | Classification check: 50 sampled H, A and U sites per repository, reviewer judges whether the reason code is accurate | at least 90% accurate |
| info | H rate, per-reason U distribution, E count | reported, no threshold; the owner is alerted if H exceeds 30% |

**Why these numbers.** They are judgments made before seeing data, not derived from it.
Below about 70% unique resolution, more than a third of call chains pass through dispatch
or unknown hops and the tool would mostly answer unknown. A fabricated edge is a trust
failure, hence zero tolerance. The thresholds are ratified or amended by the owner before
the first run (DECISIONS.md, pending item P1).

### 4.2 G1b: ground truth and product value (after M5)

**Question.** Does the report identify the journey steps a change really affects, better
than a plain file-level import graph?

**Setup.**
- At least one real TypeScript application **not written by us** (chosen with the same
  pre-registration rules; may be one of the G1a repositories if it has identifiable
  user-facing flows) with at least 3 journeys of at least 3 steps, declared by someone who
  knows the application.
- For each step, at least 3 **must-reach** symbols, verified by running the step's scenario
  (an existing test or a small driver) under function-level V8 coverage (for example with
  `c8`) and mapping to source through source maps.
- At least 30 labeled changes, committed with their content hash before the tool runs:
  at least 8 edits to leaf utilities, 6 to middle-layer services, 4 to interface
  implementations, 4 to types or interfaces, 4 cosmetic (comments or blanks only), 4
  unrelated to any journey. Each label states which (journey, step) pairs are truly
  impacted. A pair is **impacted** if the changed symbol executes in the step's scenario or
  the labeler documents a resolved call chain the scenario does not exercise. Everything
  else is **not impacted**.

**Metrics and thresholds (all must pass).**

| ID | Metric | Pass |
|---|---|---|
| G1b-1 | Strict recall: share of must-reach symbols reported at `strongly_supported` or `confirmed` for their step | at least 75% |
| G1b-2 | False-negative rate: labeled impacted pairs reported `no-evidence` | at most 5% |
| G1b-3 | Precision at `confirmed`: reported `confirmed` pairs that are labeled impacted | at least 95% |
| G1b-4 | False alarms: cosmetic changes with any journey impact reported; unrelated changes reported at `confirmed` or `strongly_supported`; unrelated changes reported at `potential` or `unknown` | cosmetic 0; unrelated at confirmed or strongly_supported 0; unrelated at potential or unknown at most 25% of the unrelated changes |
| G1b-5 | Unknown share: labeled impacted pairs reported only as `unknown` | at most 30% |
| G1b-6 | Baseline comparison. Baseline B marks step S affected by change c iff the file declaring S's entrypoint is, or transitively imports, the changed file (same TypeScript Program). ImpactGraph "reported" means any level. Compare precision and recall over all labeled changes | ImpactGraph precision at least baseline precision plus 15 percentage points, and ImpactGraph recall at least baseline recall minus 2 percentage points |

The report also lists every false positive and false negative with its evidence chain, so
the cause can be classified (extractor defect, true static limit, labeling error).

### 4.3 G2: developer usefulness (after M7)

Three or more developers who are not the author. Each is observed; interventions are logged.

| ID | Task | Pass |
|---|---|---|
| G2-1 | Write a journey file for an application they know, using only the README, within 30 minutes | at least 2 of 3 produce a file that validates with at least 3 resolved steps and no more than 2 interventions |
| G2-2 | For 6 labeled changes from G1b, name the journey steps that might break: 3 with the diff only, 3 with the diff plus the report (assignment counterbalanced across participants) | accuracy with the report at least 20 percentage points above diff only, or equal accuracy with a lower median time |
| G2-3 | Exit questions: "Would you run this on your next pull request?" and "What did it tell you that the diff did not?" Answers recorded verbatim | at least 2 of 3 answer yes unprompted. Any answer that says it only restates the diff triggers owner review before continuing |

With three participants these are signals, not statistics, and are reported that way.

## 5. Threshold change policy

A threshold may change only if (a) the owner approves in writing, (b) the reason is recorded
in the DECISIONS.md change log with the date and the results already seen (if any), and
(c) the result under the original threshold is still published. A defect in the tool or in
the benchmark environment may justify a re-run (never a lower threshold); the original run
stays in the report.

## 6. Fixture plan

1. `fixtures/shop`, hand-written and realistic (MVP_SPEC section 9), with ordered commits for
   every acceptance case so the harness checks out real history.
2. `fixtures/no-tests`, `fixtures/broken`, `fixtures/flow/*` (one minimal project per edge type).
3. A synthetic project generator for the first benchmark (the generator is committed, not its output).
4. Real repositories for G1a and G1b pinned by commit SHA, license reviewed, cloned by
   `bench/` at the pinned SHA. Not vendored unless the license allows it.

## 7. Risks and mitigations

| Risk | Effect | Mitigation |
|---|---|---|
| Real code is mostly dynamic; most paths Unknown | Tool cannot answer | G1a and G1b-5 measure this early |
| Hand-declared journeys too costly | No adoption | G2-1; route-based entrypoint helpers go to ROADMAP, not the MVP |
| Edge extraction wrong (the failure Veris documents in its own README) | Loss of trust | AC-14, G1a-4 with zero tolerance for fabricated edges, no name-based heuristics |
| Author bias in fixtures and labels | Inflated results | Section 3: pre-registration and independent labelers |
| Windows path and line-ending bugs | Non-deterministic output | CI on three OSes from M0; CRLF normalization in digests and excerpts; AC-12, AC-22 |
| Competitor adds journeys | Differentiation gone | Re-run the competitor check at each gate |
| Scope creep toward UI and AI | Never finishes | Non-goals in MVP_SPEC section 1; owner approval needed |

## 8. Remaining blockers before the first measurement

| ID | Blocker | Needed by |
|---|---|---|
| P1 | Owner ratifies or amends the G1a, G1b and G2 thresholds | Before the first G1a run (M3 end). Not required to start M0. |
| P2 | Owner approves the two G1a repositories and the G1b application, from candidates and data I will present | Before the first G1a run |
| P3 | At least one independent labeler (owner or another developer) for G1a edge review and G1b labels | Before G1a sampling and before G1b |
| P4 | YAML parser license check | M0 |
| P5 | Three participants for G2 | Before G2 |

Nothing above blocks starting M0 to M2 once the owner approves these documents.

## 9. Stopping point

Phase 1 revision 2 ends here. No product code exists. Phase 2 starts only after the owner
approves the revised documents.
