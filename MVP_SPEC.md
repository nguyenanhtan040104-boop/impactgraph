# MVP_SPEC

Status: revision 2. Phase 1 specification with the owner's review applied (see
DECISIONS.md). Nothing here is implemented. Schema version `0.1`; all schemas are draft
until Phase 2 ships and are expected to change.

Revision 2.2: `analysis.maxDepth` semantics (4.2.1), stable edge ids (3.2.2), AC-26 and AC-27 added. AC-25 remains mandatory on the real engine.

Revision 2.1: the search algorithm in 4.2 was corrected (the first version of revision 2 chose wrong distances in some graphs) and AC-25 added.

Changes from revision 1: explicit impact-flow direction per edge type (section 3.2.1),
widest-path search instead of path enumeration (4.2), snapshot identity for committed and
dirty working trees (3.7), test-to-journey relationship and ranking rewritten (5), unmapped
changes reported (8), acceptance criteria AC-05, AC-10, AC-12, AC-13 revised and AC-21 to
AC-24 added, validation gates moved to IMPLEMENTATION_PLAN.md.

## 1. Goal, non-goals, and the one thing it must do well

**Goal.** Given a TypeScript repository, declared user journeys and a Git base, report which
journey steps a change may affect, how strong the evidence is, the chain of edges that
supports it, and which tests relate to the change.

**Non-goals (MVP).** Other languages, interactive graph, dashboard, AI summaries, database,
running tests, coverage or runtime data, historical failures, deleted or renamed symbol
tracing, multi-repository or multi-tsconfig analysis, plugin loading.

### 1.1 The one output that must be good

A developer reads this after changing one helper function and should be able to say
"that told me something the diff did not":

```
ImpactGraph 0.1.0
base origin/main (merge-base 3f2a9c1)   head 8be41d0 (commit)

Changed: src/util/money.ts#roundCurrency

JOURNEY IMPACT
  checkout / calculate_total   CONFIRMED   journey criticality: high
      roundCurrency <- PricingService.calculate   call at src/pricing/pricing-service.ts:21
  checkout / process_payment   NO-EVIDENCE
      no static path found; 2 unresolved sites downstream (di-resolution, computed-member-call)

TESTS TO RUN FIRST
  1  pricing.test.ts > calculates tax       confirmed, distance 2; reaches checkout/calculate_total (high)
  2  checkout.e2e.test.ts > places order    confirmed, distance 3; reaches checkout/calculate_total (high)

Not analyzed: coverage not provided; deleted or renamed symbols not traced.
```

Every line in that output must be traceable with `impactgraph explain`. If a command in the
MVP does not help produce an output like this, it is out of scope.

## 2. Terms

- **Symbol:** function, method, class, interface, type alias, enum or module-level variable.
- **Node:** an entity in the graph (3.1). **Edge:** a typed, directed relationship with
  confidence and evidence (3.2). **Unresolved site:** a place where a relationship may exist
  but cannot be established statically; it is not an edge (3.5).
- **Journey step:** a named step bound to one entrypoint symbol.
- **Impact flow:** the direction in which a change travels along a stored edge (3.2.1).
- **Impact path:** a chain of flow steps from a changed symbol to a journey step.
- **Snapshot:** the exact set of files analyzed (3.7).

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

| Kind | Id format |
|---|---|
| Symbol | `sym:<repo-relative-posix-path>#<QualifiedName>`. Overload signatures collapse into the one symbol of the implementation. Two different declarations that would get the same id get `~<n>` by declaration order. |
| Module | `file:<path>` |
| Test case | `test:<path>::<describe titles joined by " > ">`; file-level fallback `test:<path>` |
| Journey | `journey:<name>` |
| Step | `step:<journey>/<step>` |

Only top-level declarations and class, interface and enum members are symbols. A constructor is a member named `constructor`; a `new C()` edge targets the constructor symbol if one is declared, else the class symbol. Named or
anonymous inner functions and callbacks are attributed to their nearest enclosing symbol,
or to the module for top-level code. `range` is 1-based, start inclusive, end exclusive.

### 3.2 Edge

```json
{
  "id": "e:calls:sym:src/pricing/pricing-service.ts#PricingService.calculate>sym:src/util/money.ts#roundCurrency@src/pricing/pricing-service.ts:21:14",
  "type": "calls",
  "from": "sym:src/pricing/pricing-service.ts#PricingService.calculate",
  "to": "sym:src/util/money.ts#roundCurrency",
  "confidence": "confirmed",
  "reason": "resolved-single-declaration",
  "evidence": [ { "...": "see 3.3" } ],
  "provenance": { "provider": "ts-checker", "providerVersion": "0.1.0", "method": "TypeChecker.getSymbolAtLocation" }
}
```

The stored direction of an edge always means "`from` depends on `to`" (or "`from` is
declared in / implements / enters `to`" where noted). Edge id: see 3.2.2.

| Type | Stored as | Meaning | Edge confidence |
|---|---|---|---|
| `declares` | module to symbol | file contains the declaration | confirmed |
| `calls` | caller to callee | call or `new` resolved to one declaration | confirmed (unknown per candidate if several) |
| `references` | user to referenced | function, class or variable used as a value (callback, assigned, returned). Import and re-export specifiers are not references. | strongly_supported |
| `references_type` | user to type | declared type in an annotation or generic argument | strongly_supported |
| `extends` | derived to base | inheritance clause | strongly_supported |
| `implements_member` | implementing or overriding member to declared member | the member satisfies an interface or abstract member, or overrides a base member | unknown |
| `imports` | importer module to imported module | import declaration | potential when used for propagation |
| `tests` | test to symbol | test body contains a resolved call to the symbol, or the test file imports the symbol's module with no resolved call | confirmed, or potential for import-only |
| `entrypoint` | step to symbol | journey declaration bound to a resolved symbol | confirmed |
| `step_of` | step to journey | structural | confirmed |

#### 3.2.1 Impact flow: how a change travels along each edge type

The graph stores dependencies. A change usually flows **against** the stored direction
(a changed callee affects its callers). One edge type flows **along** its direction. The
engine does not infer direction; it applies this table. Each stored edge becomes at most
one directed *flow edge* with a *hop level*.

| Edge type | Flow | From changed node to affected node | Hop level |
|---|---|---|---|
| `calls` | against | callee to caller | the edge's own level |
| `references` | against | referenced symbol to user | strongly_supported |
| `references_type` | against | type to user | strongly_supported |
| `extends` | against | base to derived | strongly_supported |
| **`implements_member`** | **along** | **implementing member to declared member** | **unknown** |
| `imports` | against, only for module-level changes | imported module to importer | potential |
| `entrypoint` | against | entrypoint symbol to step | confirmed |
| `tests` | against | symbol to test | confirmed, or potential for import-only |
| `declares`, `step_of` | none | not traversed | none |

`implements_member` is the only edge traversed along its stored direction. After crossing
it, the search continues against `calls` edges from the declared member to its callers.
Nothing flows from a declared member to its implementations, and nothing flows between
sibling implementations. Consequences, all covered by tests (AC-05, AC-23):

- A changed implementation reaches the callers of the declared member, with level unknown.
- A changed interface or abstract declaration reaches its callers (by `calls`, confirmed)
  but not its implementations (limitation `interface-change-not-propagated-to-implementations`).
  Whenever a changed symbol is an interface or abstract member, the report adds a
  **contextual warning** naming it and its known implementations (from `implements_member`
  edges), and the text and HTML output print it next to the results, so the report cannot be
  read as covering polymorphic impact.
- A changed implementation does not reach tests that only call a sibling implementation.

Worked example (AC-05). `StripeGateway.charge` implements `PaymentGateway.charge`;
`PaymentService.charge` calls `PaymentGateway.charge` through a field typed as the interface:

```
changed:  StripeGateway.charge
  --implements_member (along, unknown)-->       PaymentGateway.charge
  --calls (against, confirmed)-->               PaymentService.charge
  --entrypoint (against, confirmed)-->          step checkout/process_payment

path level = weakest hop = unknown      distance = 2
```

#### 3.2.2 Stable edge ids

An edge id must not depend on file system traversal, AST visiting order, extraction order,
or the order of anything else. It is

```
e:<type>:<from>><to>@<file>:<line>:<col>
```

where `<file>:<line>:<col>` is the edge's **primary location**, a pure function of the source
text and the semantic result, defined per type:

| Type | Primary location |
|---|---|
| `calls`, `references`, `references_type` | the callee or referenced identifier (for `a.b.c()`, the `c` token), in the source file of the `from` symbol |
| `extends` | the base name in the heritage clause |
| `implements_member` | the member name in the implementing or overriding declaration |
| `imports` | the module specifier of the import declaration |
| `declares` | the declaration name |
| `tests` | the callee identifier in the test body, or the import specifier for import-only |
| `entrypoint` | the `entrypoint` value in the journey file |
| `step_of` | the step `name` value in the journey file |

`line` and `col` are 1-based; `col` counts UTF-16 code units; line breaks are counted after
CRLF normalization. Edges are collected into a map keyed by id. Two extractions of the same
relationship produce the same id and are merged (evidence unioned). Evidence inside an edge
is sorted by (file, line, col, kind), and edges, nodes and unresolved sites are sorted by id
in UTF-16 code unit order. A flow edge id is `<edge id>#against` or `<edge id>#along`, and
all search tie-breaks use these ids. Two relationships can share an id only if they have the
same type, endpoints and primary location, in which case they are the same relationship.
AC-27 verifies this with shuffled extraction.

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

At least one evidence item per edge; `file` and `range` always present; `excerpt` is the
source text at the range with line endings normalized to LF, truncated to 200 characters;
the hash covers the normalized text. Journey evidence points to the journey file and line.

### 3.4 Provenance

`{ provider, providerVersion, method }` on every node and edge. The report records `tool`,
`toolVersion`, `schemaVersion`, `typescriptVersion` and the snapshot (3.7). No timestamps,
hostnames or absolute paths anywhere.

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
  "meta": { "tool": "impactgraph", "toolVersion": "0.1.0", "typescriptVersion": "5.x" },
  "snapshot": { "...": "see 3.7" },
  "nodes": [], "edges": [], "unresolved": []
}
```

Arrays sorted by `id`. This is the machine-readable graph of the analyzed snapshot.

### 3.7 Snapshot identity

The TypeScript Program reads source files and `node_modules` from disk, so the tool analyzes
**the files on disk**. The identity of an analysis must make clear exactly which files those were.

**Inputs.**
- `--base <ref>`: any ref resolving to a commit. The diff base is `mergeBaseSha =
  git merge-base <ref> HEAD`. No merge base exits 3. The report records `baseRef`, `baseSha`
  and `mergeBaseSha`.
- `--head`: `WORKTREE` (default), or `HEAD`, or a ref or SHA that resolves to the
  **currently checked-out commit**. A ref resolving to a different commit exits 3 with the
  message "check out that ref first; the MVP analyzes the files on disk". This keeps
  `node_modules` and sources consistent and removes the need for a blob-backed compiler host.

**Dirty tree rules** (dirty means `git status --porcelain=v2 --untracked-files=all` is not
empty; ignored files are never counted):

| State | Behavior |
|---|---|
| Clean tree, `--head WORKTREE`, `HEAD` or the HEAD SHA | Analyzed. `snapshot.kind = "commit"`. |
| Tracked files modified, unstaged, staged or both | Analyzed using the **disk content**. `snapshot.kind = "worktree-dirty"`. Counts of modified and staged files are reported. If a path's staged content differs from its disk content, the report carries warning `index-differs-from-disk` for that path. |
| Deleted or renamed tracked files | Analyzed from disk (the file is absent or at the new path). Counted. |
| Untracked, non-ignored files | Included as whole-file additions. Counted. Non-TypeScript untracked files appear in `unmappedChanges`. |
| Ignored files | Not part of the diff and not part of the digest. They can still be read by the Program if the tsconfig includes them; such files are listed in `snapshot.ignoredInputs` count. |
| `--head HEAD` (or a SHA) with a dirty tree | Exit 3: "working tree has N uncommitted changes; use --head WORKTREE or commit or stash". A dirty analysis is never labeled as a commit. |
| Submodules | Not analyzed; changes inside are reported as unmapped. |

**Record.**

```json
"snapshot": {
  "kind": "commit | worktree-dirty",
  "baseRef": "origin/main", "baseSha": "...", "mergeBaseSha": "...", "headSha": "...",
  "dirty": false,
  "dirtySummary": { "modified": 0, "staged": 0, "deleted": 0, "renamed": 0, "untracked": 0, "ignoredInputs": 0 },
  "inputDigest": "sha256:...",
  "dependencyFingerprint": "sha256:... | null"
}
```

`dirtySummary` is present only when dirty. A clean tree always yields `kind: "commit"`,
even when `--head WORKTREE` was given.

**inputDigest.** SHA-256 over newline-separated records `<path>\0<sha256 of content>` for every
source file of the loaded Program (excluding `node_modules` and TypeScript default libs),
the selected tsconfig, the config file and all journey files, sorted by path in UTF-16 order.
Content hashes are computed after normalizing CRLF to LF. `dependencyFingerprint` is the
SHA-256 of the lockfile (`package-lock.json`, `pnpm-lock.yaml` or `yarn.lock`) or null; it
is a proxy for the installed dependency types, which are not hashed.

**Determinism claim (precise).** Two runs with the same `inputDigest`, `dependencyFingerprint`,
`mergeBaseSha`, arguments, tool version and TypeScript version produce byte-identical
`graph.json` and `report.json`. Text and HTML output show a visible banner "Analyzed
uncommitted changes" whenever `kind` is `worktree-dirty`.

## 4. Confidence model

Four levels, strongest to weakest: `confirmed`, `strongly_supported`, `potential`, `unknown`.
`no-evidence` is a result status, not a level (4.3).

### 4.1 Hop level (assigned by the analyzer from this table only)

| Situation | Level | Reason code |
|---|---|---|
| Call or `new` resolved to exactly one declaration | confirmed | `resolved-single-declaration` |
| Journey entrypoint resolved to one declared symbol | confirmed | `declared-and-resolved` |
| Function, class or variable used as a value, one declaration | strongly_supported | `value-reference` |
| Declared type used in annotation, generic argument or `extends` | strongly_supported | `type-reference` |
| Flow through `imports` after a module-level change | potential | `module-level-change` |
| Test file imports the module but no resolved call exists | potential | `import-only` |
| Flow along `implements_member` | unknown | `dynamic-dispatch` |
| Union receiver resolving to several declarations, one edge per candidate | unknown | `ambiguous-target` |
| Test-specific cap: the test's path passes through (or the changed symbol is in) a module that the test file mocks (`jest.mock`, `vi.mock`, `mock.module` with a path resolving to a project file) | caps the whole test path at potential | `mocked-module` |

Anything not in this table is not an edge: it becomes an unresolved site or is omitted.

### 4.2 Path level and the search algorithm

Path level = weakest hop level on the path (order: confirmed, strongly_supported,
potential, unknown; unknown is the weakest). A path's level can only stay equal or get
weaker as hops are added; it is never raised. Distance = number of flow steps from the
changed symbol to the entrypoint symbol (the final `entrypoint` step is not counted).

The **best path** to a node is the path with the strongest level; among paths with that
level, the shortest. Impact paths are found per changed symbol in two phases (a single
search ordered by level and then distance is *not* correct, because a weak hop later on a
path makes the level of earlier nodes irrelevant, so the shortest best-level path can use a
weaker sub-path; this was found by brute-force checking, see DECISIONS.md):

1. Build the flow graph by applying table 3.2.1 to every stored edge.
2. **Phase 1, best level.** Widest-path search: label the changed symbol confirmed; repeatedly
   finalize the unfinalized node with the strongest label (ties by node id); relax outgoing
   flow edges with candidate level = weaker of (node level, hop level). Each node is
   finalized once, so cycles and recursion terminate. This gives `L*(n)` for every
   reachable node. A node with no label has no path (status `no-evidence`); a node labeled
   `unknown` has a path whose best level is unknown.
3. **Phase 2, shortest distance at that level.** For each threshold `t` in (confirmed,
   strongly_supported, potential, unknown), run a breadth-first search from the changed
   symbol that uses only flow edges with hop level at least `t`. A node `n` takes its distance
   and path from the search with `t = L*(n)`. Tie-break: adjacency sorted by flow-edge id,
   FIFO queue, first discovery wins (canonical and deterministic, not claimed to be the
   lexicographic minimum).
4. Neither phase is bounded by `analysis.maxDepth`. Labels are globally optimal (4.2.1).

#### 4.2.1 `analysis.maxDepth` semantics (policy B)

`maxDepth` is a **reporting limit**. It never changes which path is best. Both phases run
without a depth bound (they are linear in graph size), so every label is globally optimal.

For a result (a step, or a test) whose best path has distance `D`:

| Case | Reported |
|---|---|
| `D <= maxDepth` | Level, distance and the full path (`flow`), as usual. |
| `D > maxDepth` | Level `L*` and distance `D` are still reported. `truncated: true`, `flow: null`, `flowOmittedReason: "distance-exceeds-maxDepth"`. The text and HTML output say, in words, that an impact path of `D` steps exists beyond the limit and how to see it. The result is **never** shown as `no-evidence`. |
| `D > maxDepth` and a weaker path of length at most `maxDepth` exists | In addition, `bestWithinLimit` carries the strongest-level path within the limit, with its full `flow`. It is derived from the phase 2 searches: the strongest threshold `t` whose distance is at most `maxDepth`. |

Counting rules: `stepSummary`, test ranking and `--fail-on` use the global level `L*`, not the
within-limit level, so a truncated confirmed impact still counts as confirmed and can fail
a build. `impactgraph explain` re-derives paths from `graph.json` and ignores `maxDepth`, so
the full chain is always available on request. The default `maxDepth` (placeholder 12) is a
display default and is set from the first benchmark.

The result per (changed symbol, step) is the best path. Behavior in the cases a reviewer
should check:

- A confirmed path and an unknown path to the same node: the node is `confirmed`; the
  unknown path is not listed in the MVP.
- Level never rises: a path crossing `implements_member` (unknown) stays unknown whatever
  the later hops are.
- Cycles and recursion: each node is finalized once in phase 1 and BFS visits each node once.
- No path versus unknown path: no label means `no-evidence`; a label of `unknown` means a
  path exists but only through unknown hops.

### 4.3 Step impact level

- If a best path exists, the step's level is that path's level.
- If a best path is `unknown`, the step is reported `unknown`: a candidate relationship
  exists only through dynamic dispatch or ambiguous targets and static analysis can neither
  confirm nor exclude it.
- If no path exists, the status is `no-evidence`. This is **not** a claim of no impact. The
  report always includes the step's *completeness*: the number and reasons of unresolved
  sites forward-reachable from the entrypoint (bounded depth).
- `stepSummary` gives, per step, the strongest level across all changed symbols.

| Level or status | Plain meaning shown to users |
|---|---|
| confirmed | A resolved call chain connects the change to this step. |
| strongly_supported | A resolved reference or type relationship connects them; effect depends on usage. |
| potential | A weaker relationship (module-level, import-only, mocked) connects them. |
| unknown | A path exists only through dynamic dispatch or ambiguous targets. Needs human review. |
| no-evidence | No static path found. Read the completeness before concluding anything. |

### 4.4 Never done

No numeric risk score. No raising a level because names look alike. No machine-learning
adjustment. No guessing a dispatch target. No claim that a test covers or misses a branch.

## 5. Tests, journeys and ranking

### 5.1 The relationship, exactly

A test is linked to a journey only through a changed symbol, in this chain:

```
Test  --(tests path, level Lt)-->  changed symbol c  --(impact path, level Li)-->  Step S  --(step_of)-->  Journey J
```

Each link is an edge or path in the graph with evidence. If any link is missing there is no
relationship, and the test receives no journey criticality.

- **tests path.** From the search of 4.2 started at `c`, the flow reaches test `T` through
  `tests` edges. Level `Lt` includes the mock cap of 4.1, computed per test: for a test file
  that mocks modules, the search for that test is re-run with hops into mocked-module symbols
  capped at potential. Distance `dt` is the number of flow steps from `c` to `T`.
- **impact path.** The best path from `c` to step `S` (4.2). Only links with level
  `confirmed`, `strongly_supported` or `potential` are *journey links*. Links at `unknown`
  are displayed but **never used for ranking**.
- **Criticality.** A journey's `criticality` is a value declared in its journey file. It is
  attached to a test only through a journey link. The recorded evidence includes the journey
  file line that declares it. A journey without a declared value has criticality
  `unspecified`; there is no default of medium.
- **exercisesStep(T, S).** True when the search started at the entrypoint of `S` reaches `T`
  with level confirmed or strongly_supported (the test executes the step's entrypoint
  through resolved calls). A mock that cuts the chain makes it false.

### 5.2 Ranking (deterministic, lexicographic, earlier wins)

For each test `T` with at least one tests path to a non-cosmetic changed symbol:

1. Strongest `Lt` over its changed symbols (confirmed before strongly_supported before potential).
2. Highest criticality among T's journey links: `high`, `medium`, `low`, `unspecified`, `none`
   (no journey link).
3. `exercisesStep` true before false (over T's journey links).
4. Smallest `dt`.
5. Test id in UTF-16 order.

The report records, for every ranked test, the sort key components and `journeyLinks`
(journey, step, criticality with source line, impact level, and the edge ids of both
chains). No history and no coverage are used; the report states `coverage: not provided`
and `history: not used`.

## 6. Journey format

Files live in `.impactgraph/journeys/*.yml`, `*.yaml` or `*.json`. One journey per file.

```yaml
version: 1
journey: checkout
description: Customer pays for the items in the cart.
criticality: high          # high | medium | low ; optional, absent means "unspecified"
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

| Code | Condition |
|---|---|
| `J001` | Not valid YAML/JSON (line and column reported). |
| `J002` | Unsupported or missing `version`. |
| `J003` | Unknown field (strict: typos are errors). |
| `J004` | Missing or empty `journey` or `steps`. |
| `J005` | Duplicate step name or duplicate journey name. |
| `J006` | Invalid `criticality`, or step or journey name not matching `^[a-z][a-z0-9_]*$`. |
| `J007` | `entrypoint` resolves to no symbol (message lists closest matches). |
| `J008` | `entrypoint` resolves to several symbols and `file` is missing or does not disambiguate. |
| `J009` | `file` does not exist or contains no such symbol. |

`schemas/journey.schema.json` is published for editor completion.

### Configuration (`.impactgraph/config.yml`, optional)

```yaml
version: 1
tsconfig: tsconfig.json     # exactly one tsconfig per analysis
tests:
  include: ["**/*.test.ts", "**/*.spec.ts", "**/__tests__/**/*.ts"]
analysis:
  maxDepth: 12              # reporting limit only (4.2.1); placeholder, set after the first benchmark
```

## 7. CLI

```
impactgraph init [--dir <path>]
impactgraph journey validate [<file>...]
impactgraph analyze --base <ref> [--head WORKTREE|HEAD|<sha>] [--out <dir>]
                    [--format text|json|html]... [--fail-on confirmed|strongly_supported|potential|unknown]
impactgraph report [--from <report.json>] [--format text|html] [--out <file>]
impactgraph explain <id> [--from <report.json>]
```

| Command | Behavior |
|---|---|
| `init` | Creates `.impactgraph/config.yml` and a commented `.impactgraph/journeys/example.yml`. Never overwrites; reports what it skipped. |
| `journey validate` | Validates journey files and resolves entrypoints against the snapshot's symbol index. One error per problem with code, file, line and hint. |
| `analyze` | Full pipeline over the snapshot rules of 3.7. Writes `graph.json`, `report.json`, `report.html` into `--out` (default `.impactgraph/out`) and prints the text summary. |
| `report` | Re-renders a saved `report.json` without re-analyzing. |
| `explain` | Prints the evidence chain for a node, edge, step or test id, with `file:line` and excerpts. |

Exit codes: `0` success and nothing at or above `--fail-on`; `1` findings at or above the
`--fail-on` level; `2` usage, configuration or journey error; `3` analysis or snapshot error
(missing ref, no merge base, shallow clone, unsupported `--head`, dirty tree with
`--head HEAD`, tsconfig cannot load). `--fail-on` unset means exit 0 on findings.
`--fail-on` counts only `Li` levels of journey impacts, never `no-evidence`.

Message form: `error[J007] .impactgraph/journeys/checkout.yml:9: entrypoint "PaymentSvc.charge" not found. Did you mean "PaymentService.charge"?`

## 8. Report (`report.json`)

```json
{
  "schemaVersion": "0.1",
  "meta": { "tool": "impactgraph", "toolVersion": "0.1.0", "typescriptVersion": "5.x" },
  "snapshot": { "...": "see 3.7" },
  "summary": { "changedSymbols": 2, "cosmeticChanges": 1,
               "stepSummary": { "confirmed": 1, "strongly_supported": 0, "potential": 0, "unknown": 1, "no-evidence": 6 },
               "testsRecommended": 3, "unresolvedSites": 4 },
  "changes": [ { "symbol": "sym:...", "cosmetic": false, "evidence": [] } ],
  "unmappedChanges": [ { "file": "package.json", "reason": "not-typescript-source" } ],
  "journeyImpacts": [
    { "journey": "checkout", "step": "calculate_total", "criticality": "high",
      "changedSymbol": "sym:...#roundCurrency", "level": "confirmed",
      "distance": 1,
      "bestPath": { "level": "confirmed", "distance": 1, "flow": [ { "edge": "e:calls:...#against", "hop": "confirmed" } ] },
      "truncated": false,
      "bestWithinLimit": null,
      "completeness": { "unresolvedDownstream": 0, "reasons": {} } }
  ],
  "tests": [ { "id": "test:...", "rank": 1,
               "sortKey": { "level": "confirmed", "criticality": "high", "exercisesStep": false, "distance": 2 },
               "testPath": { "level": "confirmed", "distance": 2, "flow": [] },
               "journeyLinks": [ { "journey": "checkout", "step": "calculate_total", "criticality": "high",
                                   "criticalityEvidence": { "file": ".impactgraph/journeys/checkout.yml", "line": 3 },
                                   "impactLevel": "confirmed", "impactEdges": [ "e:calls:..." ] } ] } ],
  "limitations": [ "deleted-and-renamed-symbols-not-traced", "coverage-not-provided", "history-not-used",
                   "interface-change-not-propagated-to-implementations",
                   "object-literal-implementations-not-linked", "single-tsconfig" ],
  "graph": "graph.json"
}
```

Every id in the report resolves in `graph.json`. `limitations` is always present and never
empty in the MVP. `unmappedChanges` lists every changed file that is not part of the
TypeScript Program, with a reason; a change to `tsconfig*.json`, `package.json` or a lockfile
adds the limitation `build-config-changed`. Nothing changed is dropped silently.

## 9. Acceptance criteria

Each criterion is automated against **real TypeScript fixtures** compiled by the real
checker, with real Git history created by the test harness. No criterion is satisfied by
mocking the analyzer.

### Fixture project `fixtures/shop`

`CartService`, `PricingService.calculate` (calls `roundCurrency` in `util/money.ts`),
`PaymentService.charge` (calls `this.gateway.charge`, `gateway: PaymentGateway`, an interface
implemented by `StripeGateway` and `FakeGateway`), `OrderService` (uses
`registry.get("mailer")` and `handlers[kind]()`), an `onConfirm(handler)` callback registration,
a `CartItem` interface used in signatures, an orchestrator `Checkout.run` that calls the four
services, a `ReportService.render` that calls `formatReceipt`. Journeys: `checkout`
(criticality high, four steps) and `reports` (criticality low, one step `render_receipt`).
Tests: `pricing.test.ts`, `payment.test.ts`, `fake-gateway.test.ts` (calls `FakeGateway.charge`
directly), `receipt.test.ts` (calls `ReportService.render`), `cart.test.ts`,
`checkout.e2e.test.ts` (calls `Checkout.run`, and mocks the payment module).
`fixtures/no-tests` has sources and no tests. `fixtures/broken` has an unresolved import.
`fixtures/flow/*` has one minimal project per edge type for AC-23.

| ID | Scenario | Expected result |
|---|---|---|
| AC-01 | `init` twice in an empty git repo. | Created once; second run creates nothing and names what it skipped. |
| AC-02 | `journey validate` on one valid and nine invalid files, one per code J001 to J009. | Valid exits 0. Each invalid file yields exactly its code (with line where applicable), exit 2. |
| AC-03 | Edit the body of `PaymentService.charge`. | `checkout/process_payment` is `confirmed`, distance 0. Other steps `no-evidence`. |
| AC-04 | Edit `roundCurrency`. | `calculate_total` is `confirmed`, distance 1; the edge evidence points to the exact call-site line. |
| AC-05 | Edit `StripeGateway.charge`. | `process_payment` is `unknown`; best path is exactly `implements_member` (along, unknown), `calls` (against, confirmed), `entrypoint`; distance 2; reason `dynamic-dispatch`. **Never** `confirmed`. |
| AC-05b | Same edit, then check siblings and tests. | `fake-gateway.test.ts` is **not** recommended (no flow between siblings). Editing the `PaymentGateway.charge` declaration instead reaches `PaymentService.charge` as `confirmed` and does **not** reach `StripeGateway` or `FakeGateway`; limitation `interface-change-not-propagated-to-implementations` is present, and a contextual warning lists `StripeGateway` and `FakeGateway` as implementations that were not analyzed for this change. |
| AC-06 | Edit the function registered through `registry.get("mailer")`. | No impact claimed on `confirm_order`; it shows `no-evidence` with completeness listing `di-resolution` and `computed-member-call` sites. |
| AC-07 | Edit the function passed to `onConfirm(handler)`. | The registering symbol is reached `strongly_supported`, reason `value-reference`. |
| AC-08 | Add a required field to `CartItem`. | Symbols with `CartItem` in their signatures are reached `strongly_supported`, reason `type-reference`. |
| AC-09 | Change only comments or blank lines (added or removed, including inside a block comment) in `PricingService.calculate`. | Listed as cosmetic; zero journey impacts; `--fail-on potential` exits 0. Reformatting code tokens is **not** cosmetic and is reported. |
| AC-10a | Edit `PricingService.calculate`. | `pricing.test.ts` (distance 1) ranks before `checkout.e2e.test.ts` (distance 2), both `confirmed`; each recommendation lists its edge chain. |
| AC-10b | Edit `PaymentService.charge`. | `payment.test.ts` is `confirmed`. `checkout.e2e.test.ts` is `potential` with reason `mocked-module`, ranks second, and `exercisesStep` is false for it. |
| AC-11 | Any change. | `limitations` contains `coverage-not-provided`; no output states a branch is covered or uncovered. |
| AC-12 | Run `analyze` twice on the same snapshot, and on Linux, macOS and Windows CI (including a checkout with CRLF line endings). | `graph.json` and `report.json` are byte-identical across runs and platforms; no absolute path or timestamp appears. |
| AC-13 | `fixtures/no-tests`; no tsconfig; invalid base ref; shallow clone lacking the base; no merge base. | No tests: succeeds with `testsRecommended: 0` and a note. Others exit 3 naming cause and fix. |
| AC-14 | Property check over every fixture graph. | Every edge has at least one evidence item with `file` and `range`, a provenance, a confidence in the four allowed values, and an excerpt equal to the source text at that range. |
| AC-15 | `explain` on an edge id, a step and a test. | Prints the chain with `file:line` and excerpts; every id in `report.json` resolves. |
| AC-16 | `--fail-on confirmed` on the AC-03 change and on the AC-09 change. | Exit 1 and exit 0. The sample app's GitHub Actions workflow runs the same command. |
| AC-17 | `report.html` for AC-03 and for a dirty tree. | One file, no external URLs or scripts, every impact row expandable (`<details>`) to its evidence, headings and landmarks present, level shown in text and not by color alone, repository strings escaped (a symbol named with `<script>` is inert). A dirty tree shows the visible "Analyzed uncommitted changes" banner. |
| AC-18 | Synthetic TypeScript project plus the real repositories of G1a. | Wall time and peak memory are **recorded** in the repository. No budget is claimed in this document. |
| AC-19 | Full suite on Windows, macOS and Linux CI. | All pass; output paths are POSIX and repo-relative. |
| AC-20 | `any`-typed call, `eval`, computed member call in a fixture. | Recorded as unresolved sites with reason; no edge created; no exception. |
| AC-21 | Change `package.json`, `tsconfig.json`, a lockfile, a `.json` config and a `.sql` file together with a TypeScript edit. | Each non-TypeScript file appears in `unmappedChanges` with a reason; `build-config-changed` appears for the config and lockfile files; the TypeScript edit is still analyzed. |
| AC-22 | Snapshot identity matrix: clean; unstaged edit; staged edit; edit staged then changed again on disk; untracked `.ts` file; untracked file ignored by `.gitignore`; CRLF versus LF copy of the same tree; `--head HEAD` on a dirty tree; `--head <other sha>`. | Clean gives `kind: commit`, and `--head WORKTREE` on a clean tree also gives `commit`. Unstaged and staged edits give `worktree-dirty` with the right counts and the same `inputDigest` when disk content is equal. Staged-then-changed adds `index-differs-from-disk`. Untracked `.ts` is included and changes the digest; the ignored file does not. CRLF and LF give the same digest. `--head HEAD` on dirty and `--head <other sha>` exit 3. A dirty report is never labeled `commit`, and its text and HTML show the banner. |
| AC-23 | One minimal fixture per edge type in `fixtures/flow`. | Table-driven test asserts the flow direction of 3.2.1 for each type: `calls`, `references`, `references_type`, `extends` against; `implements_member` along (and not against); `imports` against with the potential cap; `entrypoint` against; `tests` against. A deliberately wrong direction in the engine makes the matching case fail. |
| AC-24 | Two changed symbols in one commit: `roundCurrency` (reaches `checkout`, high) and `formatReceipt` (reaches `reports`, low), tests `pricing.test.ts` and `receipt.test.ts` at equal level and distance. Variants: (a) `roundCurrency` reaches the journey only through an unknown hop; (b) `reports` has no `criticality`. | Base case: `pricing.test.ts` ranks first because of criticality, and its `journeyLinks` list the full chain with the criticality source line. (a): the unknown link is displayed but not used, ranking falls to the next key, and the report says so. (b): criticality shows `unspecified`, ranking below `low`. A test with no journey link shows `none` and no invented criticality. |
| AC-25 | Algorithm properties on the flow graph. (a) Diamond: a confirmed path and an unknown path reach the same step. (b) Bottleneck distance: node P reachable at confirmed distance 3 and at strongly_supported distance 1, then a strongly_supported hop to X. (c) Cycle: mutual recursion between two symbols on the path. (d) Brute-force cross-check: random small graphs (at least 5,000, fixed seed) comparing the engine's (level, distance) per node with exhaustive simple-path enumeration. | (a) step is `confirmed`; the unknown path is not reported. (b) X has level strongly_supported and distance 2, not 4. (c) terminates, same result under any edge order. (d) zero mismatches. Also: a path through `implements_member` is never reported stronger than unknown. **Mandatory on the real engine for the life of the project; the prototype result (20,000 random graphs) is evidence about the algorithm only.** |
| AC-26 | `maxDepth` policy. Fixture `fixtures/depth`: changed symbol `c`; step `S` is reached by a confirmed chain of 5 calls and also by a strongly_supported path of 2 steps; run with `maxDepth: 3`. Variant: a second step reachable only by a 5-step confirmed chain. Variant: `maxDepth: 12`. | With `maxDepth: 3`: level `confirmed`, distance 5, `truncated: true`, `flow: null` with the omitted reason, and `bestWithinLimit` is the strongly_supported 2-step path with its full flow; text and HTML state in words that a longer impact path exists; `stepSummary` counts it as confirmed and `--fail-on confirmed` exits 1; `explain` prints the full 5-step path. Second step: still `confirmed`, truncated, **never** `no-evidence`. With `maxDepth: 12`: full path, `truncated: false`. |
| AC-27 | Stable ids under shuffled extraction. Run extraction on `fixtures/shop` and every `fixtures/flow/*` project with at least 20 seeds that randomize file order, the order in which AST children are visited, edge insertion order and adjacency order (a test-only seam, not a user option). | `graph.json` and `report.json` are byte-identical for every seed; every edge id equals the id recomputed from its type, endpoints and primary location; two extractions of one relationship produce one edge with merged evidence. |

Definition of done for the MVP is the nine-step workflow of the original brief, demonstrated
by `examples/shop` and automated as one test that runs those CLI commands in a temporary
Git repo.

## 10. Validation beyond acceptance criteria

Passing the criteria above proves the tool does what this document says. It does not prove
the tool is accurate on real code or useful. Those claims are tested by gates G1a, G1b and
G2 in IMPLEMENTATION_PLAN.md, with thresholds fixed before the measurements.

## 11. Risks the spec cannot remove

- Journeys must be declared by hand. If that is too costly, the tool has no value (G2).
- Static analysis will leave a share of real framework-driven code Unknown or `no-evidence`.
  If the share is too high, the tool cannot answer its question (G1a, G1b).
- `confirmed` means "a resolved call chain exists", not "behavior changes". Report wording
  must keep that distinction.
- The tool author also writes fixtures and labels; independent labelers are required for the
  gates to be credible (IMPLEMENTATION_PLAN.md, section 3).
