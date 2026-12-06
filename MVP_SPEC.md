# MVP_SPEC

Status: Phase 1 specification for review. Nothing here is implemented. Schema version `0.1`
(all schemas are draft until Phase 2 ships and are expected to change).

## 1. Goal and non-goals

**Goal.** Given a TypeScript repository, a set of declared user journeys and two Git
revisions, report which journey steps a change may affect, how strong the evidence is, the
chain of edges that supports it, and which tests relate to the change.

**Non-goals (MVP).** Other languages, interactive graph, dashboard, AI summaries, database,
running tests, coverage or runtime data, historical failures, deleted/renamed symbol
tracing, multi-repository analysis, plugin loading.

## 2. Terms

- **Symbol:** function, method, class, interface, type alias, enum, or module-level variable.
- **Node:** an entity in the graph (see 3.1).
- **Edge:** a directed, typed relationship between two nodes, with confidence and evidence.
- **Unresolved site:** a place where a relationship may exist but cannot be established
  statically. It is not an edge.
- **Journey step:** a named step bound to one entrypoint symbol.
- **Path:** a chain of edges from a changed symbol to a step entrypoint, read in
  the caller direction.

## 3. Data model

### 3.1 Node

```json
{
  "id": "sym:src/pricing/pricing-service.ts#PricingService.calculate",
  "kind": "function | method | class | interface | type | enum | variable | module | test | journey | step",
  "name": "PricingService.calculate",
  "file": "src/pricing/pricing-service.ts",
  "range": { "start": { "line": 12, "col": 3 }, "end": { "line": 30, "col": 4 } },
  "provenance": { "provider": "ts-checker", "providerVersion": "0.1.0" }
}
```

Id formats (stable, content-derived, no counters):

| Kind | Format |
|---|---|
| Symbol | `sym:<repo-relative-posix-path>#<QualifiedName>` ; overload or duplicate names get `~<n>` by declaration order |
| Module | `file:<path>` |
| Test case | `test:<path>::<describe titles joined by " > ">` ; file-level fallback `test:<path>` |
| Journey | `journey:<name>` |
| Step | `step:<journey>/<step>` |

`range` is 1-based line and column, inclusive start, exclusive end.

### 3.2 Edge

```json
{
  "id": "e:calls:sym:src/pricing/pricing-service.ts#PricingService.calculate>sym:src/util/money.ts#roundCurrency@12:18",
  "type": "calls",
  "from": "sym:src/pricing/pricing-service.ts#PricingService.calculate",
  "to": "sym:src/util/money.ts#roundCurrency",
  "confidence": "confirmed",
  "reason": "resolved-single-declaration",
  "evidence": [ { "...": "see 3.3" } ],
  "provenance": { "provider": "ts-checker", "providerVersion": "0.1.0", "method": "TypeChecker.getSymbolAtLocation" }
}
```

Edge id = `e:<type>:<from>><to>@<line>:<col>` of the first evidence location; deterministic.
Multiple call sites between the same pair produce multiple edges (one per site).

Edge types:

| Type | From to | Meaning | Default confidence |
|---|---|---|---|
| `declares` | module to symbol | file contains the declaration | confirmed |
| `calls` | symbol to symbol | call or `new` resolved to one declaration | confirmed (unknown if several candidates) |
| `references` | symbol to symbol | function/class/variable used as a value (callback, assigned, returned) | strongly_supported |
| `references_type` | symbol to symbol | declared type used in annotation or generic argument | strongly_supported |
| `extends` | class/interface to class/interface | inheritance clause | strongly_supported |
| `implements_member` | implementing member to declared member | interface/abstract/override relation, read in the caller direction | unknown |
| `imports` | module to module | import declaration | potential (as a propagation edge) |
| `tests` | test to symbol | test body calls the symbol (confirmed) or its file imports the module (potential) | confirmed or potential |
| `entrypoint` | step to symbol | journey declaration bound to a resolved symbol | confirmed |
| `step_of` | step to journey | structural | confirmed |

### 3.3 Evidence

```json
{
  "kind": "call-site | reference | type-reference | declaration | import | journey-declaration | test-body | mock | diff-hunk",
  "file": "src/pricing/pricing-service.ts",
  "range": { "start": { "line": 21, "col": 14 }, "end": { "line": 21, "col": 40 } },
  "excerpt": "roundCurrency(subtotal * rate)",
  "excerptSha256": "ab12...",
  "note": "callee resolved to src/util/money.ts:3"
}
```

Rules: at least one evidence item per edge; `file` and `range` always present; `excerpt`
is the source text (truncated to 200 characters); the hash lets a reader detect that the
file changed since the report. Journey evidence points to the journey file and line.

### 3.4 Provenance

`{ provider, providerVersion, method }` per node and edge. The report also records
`tool`, `toolVersion`, `schemaVersion`, `baseSha`, `headSha`, `typescriptVersion`.
No timestamps, hostnames, or absolute paths.

### 3.5 Unresolved site

```json
{
  "id": "u:di-resolution:src/order/order-service.ts@40:12",
  "enclosing": "sym:src/order/order-service.ts#OrderService.confirm",
  "reason": "computed-member-call | any-typed-call | dynamic-import | di-resolution | eval-like | unresolved-symbol",
  "evidence": [ { "kind": "call-site", "file": "...", "range": {}, "excerpt": "..." } ],
  "provenance": { "provider": "ts-checker", "providerVersion": "0.1.0" }
}
```

### 3.6 Graph file (`graph.json`)

```json
{
  "schemaVersion": "0.1",
  "meta": { "tool": "impactgraph", "toolVersion": "0.1.0", "typescriptVersion": "5.x", "headSha": "..." },
  "nodes": [], "edges": [], "unresolved": []
}
```

All arrays sorted by `id`. The graph describes the head revision. It is the
machine-readable graph representation.

## 4. Confidence model

Four levels, ordered from strongest to weakest:

1. `confirmed`
2. `strongly_supported`
3. `potential`
4. `unknown`

### 4.1 Edge level (assigned by the analyzer, never by heuristics outside this table)

| Situation | Level | Reason code |
|---|---|---|
| Call or `new` resolved by the checker to exactly one declaration | confirmed | `resolved-single-declaration` |
| Journey entrypoint resolved to one declared symbol | confirmed | `declared-and-resolved` |
| Function/class/variable used as a value, resolved to one declaration | strongly_supported | `value-reference` |
| Declared type used in annotation, generic argument, or `extends` | strongly_supported | `type-reference` |
| Edge produced by module-level change propagation through `imports` | potential | `module-level-change` |
| Test file imports the module but no resolved call exists | potential | `import-only` |
| Test calls a symbol whose module is mocked in that test file | potential | `mocked-module` |
| Receiver typed as interface/abstract/union and relation goes implementation to declaration | unknown | `dynamic-dispatch` |
| Union receiver resolves to several declarations | unknown (one per candidate) | `ambiguous-target` |

Anything the analyzer cannot place in this table is **not an edge**; it becomes an
unresolved site or is omitted.

### 4.2 Path level

A path's level is the **weakest** level of its edges (`confirmed` is strongest, `unknown`
weakest). Distance is the number of edges.

### 4.3 Step impact level

For a changed symbol `c` and a journey step `s`:

- If one or more paths exist, the level is the **strongest** path level. The report lists
  all paths (up to a configurable cap, reporting the number omitted).
- If no path exists, the status is `no-evidence`. This is **not** a claim of no impact.
  The report always shows the step's *completeness*: the number of unresolved sites
  forward-reachable from the step, with their reasons.
- A step whose strongest path is `unknown` is reported as `unknown`: static analysis found
  a candidate relationship through dynamic dispatch and cannot confirm or exclude it.

Level wording in output:

| Level | Plain meaning shown to users |
|---|---|
| confirmed | A direct, resolved call chain connects the change to this step. |
| strongly_supported | A resolved reference or type relationship connects them; behavior depends on usage. |
| potential | A weaker relationship (module-level, import-only, mocked) connects them. |
| unknown | A path exists only through dynamic dispatch or ambiguous targets. Needs human review. |
| no-evidence | No static path found. See completeness before concluding anything. |

### 4.4 What is explicitly never done

No numeric risk score. No raising a level because a name looks similar. No lowering or
raising a level from machine-learning output. No guessing a dispatch target.

## 5. Test prioritization

Deterministic and explainable. For each test that has at least one `tests` path to a
non-cosmetic changed symbol, compute a sort key (lexicographic, earlier wins):

1. Strongest `tests`-path confidence (confirmed before strongly_supported before potential).
2. Highest `criticality` among journeys the test's changed symbols reach
   (`high`, `medium`, `low`, none).
3. Smallest dependency distance between test and changed symbol.
4. Test id in UTF-16 order (tie-break).

Each recommendation lists its reasons (the chain and the sort key components). No history
and no coverage input in the MVP; the report states `coverage: "not provided"` and
`history: "not used"`. The tool never says a test does or does not cover a branch.

## 6. Journey format

Files live in `.impactgraph/journeys/*.yml`, `*.yaml` or `*.json`. One journey per file.

```yaml
version: 1
journey: checkout
description: Customer pays for the items in the cart.
criticality: high          # high | medium | low ; default medium
steps:
  - name: add_to_cart
    entrypoint: CartService.addItem
  - name: calculate_total
    entrypoint: PricingService.calculate
  - name: process_payment
    entrypoint: PaymentService.charge
    file: src/payment/payment-service.ts    # optional, required only if the name is ambiguous
  - name: confirm_order
    entrypoint: OrderService.confirm
```

Validation rules and error codes:

| Code | Condition |
|---|---|
| `J001` | File is not valid YAML/JSON (reports line and column). |
| `J002` | Unsupported or missing `version`. |
| `J003` | Unknown field (strict: typos are errors). |
| `J004` | Missing or empty `journey` or `steps`. |
| `J005` | Duplicate step name or duplicate journey name. |
| `J006` | Invalid `criticality` or step/journey name (must match `^[a-z][a-z0-9_]*$`). |
| `J007` | `entrypoint` does not resolve to any symbol (message lists closest matches). |
| `J008` | `entrypoint` resolves to several symbols and `file` is missing or does not disambiguate. |
| `J009` | `file` does not exist or contains no such symbol. |

`schemas/journey.schema.json` is published for editor completion.

### Configuration (`.impactgraph/config.yml`, optional)

```yaml
version: 1
tsconfig: tsconfig.json
tests:
  include: ["**/*.test.ts", "**/*.spec.ts", "**/__tests__/**/*.ts"]
analysis:
  maxDepth: 12            # placeholder; real default set after benchmark
```

## 7. CLI

```
impactgraph init [--dir <path>]
impactgraph journey validate [<file>...]
impactgraph analyze --base <ref> [--head <ref>] [--out <dir>] [--format text|json|html]...
                    [--fail-on confirmed|strongly_supported|potential|unknown]
impactgraph report [--from <report.json>] [--format text|html] [--out <file>]
impactgraph explain <id> [--from <report.json>]
```

| Command | Behavior |
|---|---|
| `init` | Creates `.impactgraph/config.yml` and `.impactgraph/journeys/example.yml` (commented). Never overwrites existing files; reports what it skipped. |
| `journey validate` | Validates journey files and resolves entrypoints against the head revision's symbol index. Prints one error per problem with code, file, line, hint. |
| `analyze` | Runs the full pipeline. `--head` defaults to the working tree. Writes `graph.json`, `report.json`, `report.html` into `--out` (default `.impactgraph/out`); prints the text summary. |
| `report` | Re-renders a saved `report.json` without re-analyzing (useful in CI). |
| `explain` | Prints the evidence chain for a node, edge, journey step or test id, with `file:line` and excerpts. |

Exit codes: `0` success and nothing at or above `--fail-on`; `1` findings at or above the
`--fail-on` level; `2` usage, configuration or journey error; `3` analysis error (git ref
missing, shallow clone without base, tsconfig cannot load). `--fail-on` unset means exit 0
on findings.

Messages follow the form `error[J007] .impactgraph/journeys/checkout.yml:9: entrypoint
"PaymentSvc.charge" not found. Did you mean "PaymentService.charge"?`.

## 8. Report (`report.json`)

```json
{
  "schemaVersion": "0.1",
  "meta": { "tool": "impactgraph", "toolVersion": "0.1.0", "baseSha": "...", "headSha": "..." },
  "summary": { "changedSymbols": 2, "cosmeticChanges": 1,
               "journeyImpacts": { "confirmed": 1, "strongly_supported": 0, "potential": 0, "unknown": 1, "no-evidence": 6 },
               "testsRecommended": 3, "unresolvedSites": 4 },
  "changes": [ { "symbol": "sym:...", "cosmetic": false, "evidence": [] } ],
  "journeyImpacts": [
    { "journey": "checkout", "step": "calculate_total", "criticality": "high",
      "changedSymbol": "sym:...#roundCurrency", "level": "confirmed",
      "paths": [ { "level": "confirmed", "distance": 1, "edges": ["e:calls:..."] } ],
      "pathsOmitted": 0, "completeness": { "unresolvedDownstream": 0, "reasons": {} } }
  ],
  "tests": [ { "id": "test:...", "rank": 1, "sortKey": ["confirmed", "high", 1], "reasons": ["e:tests:..."] } ],
  "limitations": [ "deleted-and-renamed-symbols-not-traced", "coverage-not-provided", "history-not-used" ],
  "graph": "graph.json"
}
```

Every id in the report resolves in `graph.json`. `limitations` is always present and never
empty in the MVP.

## 9. Acceptance criteria

Each criterion is checked by an automated test against **real TypeScript fixtures** in
`fixtures/` (actual `.ts` files compiled by the real TypeScript checker, with real Git
history created by the test harness). No criterion is satisfied by mocking the analyzer.

### Fixture project `fixtures/shop` (the sample domain)

`CartService`, `PricingService` (calls `roundCurrency` in `util/money.ts`), `PaymentService`
(calls `this.gateway.charge` where `gateway: PaymentGateway`, an interface implemented by
`StripeGateway` and `FakeGateway`), `OrderService` (uses `registry.get("mailer")` and
`handlers[kind]()`), an `onConfirm(handler)` callback registration, a `CartItem`
interface used in signatures, `checkout` journey with four steps, and test files:
`pricing.test.ts`, `payment.test.ts`, `checkout.e2e.test.ts` (which mocks the payment
module), `cart.test.ts`. A second fixture, `fixtures/no-tests`, has sources and no tests.
A third, `fixtures/broken`, has an unresolved import.

| ID | Scenario (change made in the fixture) | Expected result |
|---|---|---|
| AC-01 | Run `init` twice in an empty git repo. | Files created first time; second run creates nothing and says what it skipped. |
| AC-02 | `journey validate` on one valid and eight invalid journey files, one per code J001 to J009. | Valid exits 0. Each invalid file yields exactly its code, with line number where applicable, exit 2. |
| AC-03 | Edit the body of `PaymentService.charge`. | `checkout/process_payment` is `confirmed`, distance 0. Other steps are `no-evidence`. No step reports a stronger level than its path supports. |
| AC-04 | Edit `roundCurrency` in `util/money.ts`. | `calculate_total` is `confirmed`, distance 1; the edge's evidence points to the exact call-site line in `pricing-service.ts`. |
| AC-05 | Edit `StripeGateway.charge`. | `process_payment` is `unknown`, path contains an `implements_member` edge with reason `dynamic-dispatch`. It is **not** `confirmed`. |
| AC-06 | Edit the function registered under `registry.get("mailer")`. | No impact on `confirm_order` is claimed; `confirm_order` shows `no-evidence` with completeness listing `di-resolution` and `computed-member-call` sites. |
| AC-07 | Edit the function passed to `onConfirm(handler)`. | The registering symbol is reached with `strongly_supported`, reason `value-reference`. |
| AC-08 | Add a required field to interface `CartItem`. | Functions with `CartItem` in their signatures are reached with `strongly_supported`, reason `type-reference`. |
| AC-09 | Change only comments or whitespace inside `PricingService.calculate`. | Change is listed as cosmetic; zero journey impacts; `--fail-on potential` exits 0. |
| AC-10 | Edit `PricingService.calculate`. | `pricing.test.ts` is ranked before `checkout.e2e.test.ts`; the e2e test's edge to the payment module is `potential` with `mocked-module`; each recommendation lists its edge chain. |
| AC-11 | Any change. | Report contains `coverage-not-provided` in `limitations` and never states that a branch is covered or uncovered. |
| AC-12 | Run `analyze` twice on the same commits, and on Linux and Windows CI. | `graph.json` and `report.json` are byte-identical across runs and platforms; outputs contain no absolute path or timestamp. |
| AC-13 | `fixtures/no-tests`; no tsconfig; invalid base ref; shallow clone lacking the base. | No-tests: report succeeds with `testsRecommended: 0` and a note. Others: exit 3 with a message naming the cause and fix. |
| AC-14 | Property check over every fixture graph. | Every edge has at least one evidence item with `file` and `range`, a provenance, and a confidence in the four allowed values. No edge exists without an evidence excerpt that matches the source file at that range. |
| AC-15 | `explain` on an edge id, a step, and a test. | Prints the chain with `file:line` and excerpts; ids from `report.json` all resolve. |
| AC-16 | `--fail-on confirmed` on the AC-03 change and the AC-09 change. | Exit 1 and exit 0 respectively. The sample app's GitHub Actions workflow runs the same command. |
| AC-17 | `report.html` for AC-03. | One file, no external URLs or scripts loaded, every impact row expandable to its evidence (`<details>`), headings and landmarks present, level shown by text and not by color alone, repository strings escaped (test injects `<script>` in a symbol name). |
| AC-18 | Generate a synthetic TypeScript project (size chosen in M3) and a real open-source repository chosen at G1. | The run completes; wall time and memory are **recorded** in the repository. Budgets are set afterward by the owner; no budget is claimed in this document. |
| AC-19 | Run the full suite on Windows, macOS and Linux CI. | All pass; paths in outputs are POSIX and repo-relative. |
| AC-20 | Unresolvable construct in a fixture (`any`-typed call, `eval`). | Recorded as unresolved site with reason; no edge created; analysis does not throw. |

Definition of done for the MVP is the nine-step workflow in the original brief (install,
init, define journey, analyze a diff, see affected journeys, inspect evidence, see
relevant tests, export a report, run in CI), demonstrated end to end by `examples/shop`
and automated as one test that executes those CLI commands in a temporary Git repo.

## 10. Risks that the spec cannot remove

- Journeys must be declared by hand. If that is too costly, the tool has no value (G2).
- Static analysis will mark a large share of real framework-driven code Unknown or
  `no-evidence`. If the share is too high, the tool cannot answer its question (G1).
- A confident-looking `confirmed` still means "a resolved call chain exists", not "the
  behavior changes". The wording in reports must keep that distinction.
