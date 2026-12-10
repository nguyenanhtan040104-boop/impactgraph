# DISCOVERY

Status: revision 2 (owner review applied; see DECISIONS.md). Date: 2026-12-06. No product code exists yet.

## 1. Current state of the repository

- `<repo>` was created empty for this phase (`git init`,
  branch `main`, no commits). It contains only the five Phase 1 documents.
- There is no existing codebase to inspect. Everything is greenfield.
- Environment seen: Node v22.20.0, npm 10.9.3, git 2.51.0, Windows 10. The author works on
  Windows, so Windows path handling must be tested from day one.

## 2. Scope fixed by the owner (approved constraints)

TypeScript only. TypeScript Compiler API for AST and symbols. CLI only. JSON plus static
HTML output. Journeys in YAML or JSON. Every relationship has evidence and provenance.
Confidence is one of Confirmed, Strongly Supported, Potential, Unknown. Dynamic dispatch,
dependency injection and dynamic calls are marked Unknown, never guessed. No interactive
graph, dashboard, AI agent or database in the MVP.

## 3. Research conclusion

Full detail with URLs is in COMPETITOR_ANALYSIS.md.

- **Not defensible:** "diff to impacted tests for TypeScript". At least four active
  open-source tools do this (semctx, DiffCI, testless, pelican).
- **Possibly defensible:** "declared user journeys in, graded explainable answers per
  journey step out, with Unknown as an honest result". No mature tool found does this.
  Two zero-star prototypes (RippleGuard, Counterfactual CI) touch the idea.
- **Honest strength of the difference:** narrow. It is a contract and trust model, not a
  technology advantage. A mature tool could add journeys with modest effort.

## 4. Decision options

| Option | Description | Risk | Recommendation |
|---|---|---|---|
| A | **Approved by the owner.** Build the journey-centric MVP as specified, with test recommendation kept minimal and secondary, behind the go/no-go gates G1a, G1b and G2. | Value may prove too thin or journeys too costly to maintain. | **Recommended** |
| B | Narrow further: no test recommendation at all; emit journey impact only and let testless/DiffCI handle tests. | Smaller, but loses the "which tests" question the owner asked for. | Fallback if gate G2 shows test ranking adds nothing |
| C | Stop. Competitors already cover the practical need. | Forgoes a possibly useful framing. | Take this if gate G1a or G1b fails |

Recommendation is Option A, because the cost to learn the answer is small (about three
milestones before the first gate) and the downside is bounded by the gates.

## 5. Kill and pivot criteria (fixed before building)

The gates are defined with numeric thresholds in IMPLEMENTATION_PLAN.md section 4, fixed
before any measurement and changeable only under its section 5 policy.

- **G1a, after M3, analysis accuracy.** Call-target resolution rate, unresolved rate by
  reason, and manually checked edge precision on two real repositories. Fail means redesign
  or stop.
- **G1b, after M5, ground truth and product value.** At least 30 labeled changes on a real
  application, compared with runtime-coverage ground truth and with a file-level import
  baseline. Fail means stop or pivot to Option B.
- **G2, after M7, developer usefulness.** At least three developers write a journey and use
  the report on labeled changes. Fail means stop or pivot to Option B.
- **External trigger.** If a mature tool adds declared journeys during the build, re-run the
  competitor check and reconsider.

## 6. Assumptions

1. Most useful journeys can be expressed as a list of entry-point symbols (functions or
   methods). Some real journeys start at a route, UI event or message queue consumer. In
   the MVP the developer names the entry symbol by hand. This is an **unvalidated**
   assumption and the main product risk.
2. A project's tsconfig loads cleanly with the TypeScript Program API. Projects with
   unusual setups (project references, path aliases, generated code) may need extra work.
3. Test files can be recognized by common naming and by `describe`/`it`/`test` calls
   (Jest, Vitest, `node:test`). Other frameworks are out of scope.
4. A change is mapped to symbols through line overlap between diff hunks and declaration
   spans. Changes outside declarations map to the module.
5. Developers will accept a report that says Unknown rather than a confident score.
   Unvalidated; part of G2.

## 7. Known limitations accepted for the MVP

- Only the analyzed snapshot (files on disk) is analyzed. **Deleted and renamed symbols are
  not traced** through the base revision. The report lists them under `limitations`.
- Interface or abstract declaration changes do not propagate to implementations, and
  object-literal implementations are not linked (MVP_SPEC section 8 `limitations`).
- Changes to files outside the TypeScript Program are listed as unmapped, not analyzed.
- No runtime or coverage data. The report must state "coverage evidence: not provided"
  and never claim a branch is or is not tested.
- No historical failure data. Test ranking does not use history in the MVP.
- One tsconfig per analysis (owner decision). No automatic multi-project graph merging.
- Frameworks that call user code by convention (routing by file name, decorators,
  message handlers) are Unknown unless the journey names the handler directly.

## 8. Open questions

The four earlier questions were answered by the owner (DECISIONS.md section 1): Apache-2.0,
keep the name ImpactGraph, `node:test`, Node 22 or newer, and one tsconfig per analysis.

Still open (DECISIONS.md section 5): ratify thresholds (P1), approve the real repositories
and application for the gates (P2), name independent labelers (P3), YAML parser license check
(P4, in M0), recruit three G2 participants (P5).

Name note, unchanged: the npm name `impactgraph` was free on 2026-12-06 and about 27 small
GitHub repositories already use the name, so search results will be noisy.

## 9. What I did not do

- Did not read competitor source code, only READMEs and documentation.
- Did not run any competitor tool.
- Did not measure any performance. Performance budgets are **to be set after the first
  benchmark** and are not stated in this phase.

## 10. Next step

Stop here. After the owner approves the revised documents, Phase 2 starts with milestone M0
in IMPLEMENTATION_PLAN.md.
