# DISCOVERY

Status: Phase 1 draft for review. Date: 2026-12-06. No product code exists yet.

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
| A | Build the journey-centric MVP as specified, with test recommendation kept minimal and secondary, behind two go/no-go gates. | Value may prove too thin or journeys too costly to maintain. | **Recommended** |
| B | Narrow further: no test recommendation at all; emit journey impact only and let testless/DiffCI handle tests. | Smaller, but loses the "which tests" question the owner asked for. | Fallback if gate G2 shows test ranking adds nothing |
| C | Stop. Competitors already cover the practical need. | Forgoes a possibly useful framing. | Take this if gate G1 fails |

Recommendation is Option A, because the cost to learn the answer is small (about three
milestones before the first gate) and the downside is bounded by the gates.

## 5. Kill and pivot criteria (decided before building, to avoid sunk-cost bias)

- **G1, after milestone M3 (feasibility of static evidence).** Run the symbol and edge
  extractor on at least two real open-source TypeScript repositories of different styles
  (for example one functional, one class and DI heavy). Measure the share of call sites
  resolved to exactly one declaration versus marked unresolved. The pass threshold is to
  be fixed by the owner at review of M3 results; I will not invent one now. If most real
  call paths end in Unknown, the tool cannot answer its own question. Stop (Option C) or
  change the approach.
- **G2, after milestone M7 (end-to-end CLI on the sample app plus one real repo).** Ask at
  least three developers (not the author) to define a journey and read a report. If they
  cannot do it without help, or report the output tells them nothing the diff did not,
  stop or pivot to Option B.
- **External trigger.** If a mature tool adds declared journeys during the build, re-run
  the competitor check and reconsider.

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

- Only the head revision is analyzed. **Deleted and renamed symbols are not traced**
  through the base revision. The report lists them under `limitations`.
- No runtime or coverage data. The report must state "coverage evidence: not provided"
  and never claim a branch is or is not tested.
- No historical failure data. Test ranking does not use history in the MVP.
- Cross-package monorepo edges that cross tsconfig boundaries are only as good as the
  TypeScript Program loaded; multi-project setups are an open question (see below).
- Frameworks that call user code by convention (routing by file name, decorators,
  message handlers) are Unknown unless the journey names the handler directly.

## 8. Open questions for the owner

1. **License of the project:** MIT or Apache-2.0? Both are compatible with the TypeScript
   dependency (Apache-2.0, verified). Apache-2.0 adds a patent grant.
2. **Name:** the npm name `impactgraph` is free (checked 2026-12-06), but the GitHub
   search found about 27 small repositories already named ImpactGraph (all with 0 to 1
   stars, in various languages, including one in TypeScript described as a
   "system dependency and blast-radius explorer"). No collision of consequence, but
   search results will be noisy. Keep the name or choose another?
3. **Test runner for the project's own tests:** Vitest (adds a dev dependency) or the
   built-in `node:test` (none)? Default proposal is `node:test`; see ARCHITECTURE.md.
4. **Monorepos:** is a single `tsconfig.json` per analysis acceptable for the MVP?
5. **Real-repo fixtures for G1:** which two open-source repositories? I propose choosing
   after license review in M3, and will ask before cloning anything large.

## 9. What I did not do

- Did not read competitor source code, only READMEs and documentation.
- Did not run any competitor tool.
- Did not measure any performance. Performance budgets are **to be set after the first
  benchmark** and are not stated in this phase.

## 10. Next step

Stop here. After the owner reviews and approves (or changes) this phase, Phase 2 starts
with milestone M0 in IMPLEMENTATION_PLAN.md.
