# ARCHITECTURE

Status: revision 2 (owner review applied; see DECISIONS.md). Nothing here is implemented.

## 1. Principles

1. **Evidence or silence.** An edge exists only if an analyzer can point to source
   locations that justify it. Otherwise it is recorded as an *unresolved site*, not guessed.
2. **Deterministic.** Same repository state and same arguments produce byte-identical
   `graph.json` and `report.json`. No wall-clock time, no random ids, no AI.
3. **Core is pure.** The engine takes a snapshot description in and returns a graph and
   report out. Git, file system and terminal are at the edges.
4. **One graph model.** Analyzers write to it; the impact engine and renderers read it.
5. **No database, no server, no network.** Everything runs in one process from files.

## 2. Stack

| Choice | Decision | Reason |
|---|---|---|
| Language | TypeScript (strict), ES modules, compiled with `tsc` | The tool analyzes TypeScript and its contributors know it. |
| Runtime | Node.js 22 or newer (owner decision) | Matches the development environment; stated in README, `engines` and CI. |
| TS analysis | The `typescript` package pinned to the 6.0 line (`~6.0.3`), classic Compiler API (`ts.createProgram`, `TypeChecker`) | Owner decision; Apache-2.0 verified. **`typescript@latest` is 7.0.2, a native port whose package exposes only an `unstable` API and no classic `createProgram`; the 6.0 line is the last with the classic JS API (checked 2026-12-06 on the npm registry).** Moving to 7.x is a future task, see DECISIONS. |
| YAML | One small YAML parser | License must be verified in M0 before adoption (pending item P4). JSON journeys need no parser. |
| CLI parsing | Node built-in `util.parseArgs` | No dependency. |
| Git access | Spawn the `git` executable, parse its output | No library; `git` is already required. |
| HTML | Static template strings with strict escaping, inline CSS, no JavaScript framework | Self-contained single file; interactive graph is out of scope. |
| Tests | `node:test` (owner decision) | Zero test dependencies. |

## 3. Module layout (single package)

```
src/
  git/          ref and merge-base resolution, status and snapshot identity, diff parsing
  ts/           TypeScript adapter: program loading, symbol index, edge extraction,
                unresolved-site detection
  tests/        test file and test case detection, test to symbol edges
  journey/      journey schema, loader, validator, entrypoint resolver
  graph/        node, edge, evidence types; builder; canonical serializer
  impact/       change to symbols mapping, reverse propagation, confidence, ranking
  report/       report model, JSON writer, text renderer, HTML renderer
  cli/          commands, argument handling, exit codes, error messages
  index.ts      public API (library use)
schemas/        journey.schema.json, graph.schema.json, report.schema.json
fixtures/       real TypeScript fixture projects (see MVP_SPEC)
examples/shop/  sample application with journeys and CI workflow
```

Dependency direction (arrows mean "may import"):

```
cli  ->  report, impact, journey, graph, git, ts, tests
impact -> graph
report -> graph, impact (types only)
journey, ts, tests -> graph
git    -> (nothing internal)
```

`graph` imports nothing internal. `impact` never touches the file system or `git`.

## 4. Extension points (interfaces only; no plugin loader in the MVP)

```ts
interface LanguageAdapter {
  id: string;                          // "typescript"
  load(root: string, opts): Promise<ProgramHandle>;
  symbols(h: ProgramHandle): SymbolRecord[];
  edges(h: ProgramHandle): { edges: Edge[]; unresolved: UnresolvedSite[] };
}

interface EvidenceProvider {           // MVP implementations are internal only
  id: string;                          // "ts-checker", "journey-file", "test-detector"
  version: string;
  provide(ctx: AnalysisContext): { nodes: Node[]; edges: Edge[]; unresolved: UnresolvedSite[] };
}
```

The MVP ships exactly one language adapter and three internal providers. A future
coverage provider (for example reading LCOV) would implement `EvidenceProvider`; it is
**not** part of the MVP.

## 5. Pipeline

```
 CLI args
   |
   v
 [git]      resolve base + merge-base, compute snapshot identity (clean or dirty),
            changed files + hunks (old and new line ranges), untracked files
   |
 [ts]       load Program from tsconfig at head -> SymbolIndex, Edges, UnresolvedSites
 [tests]    detect test files/cases, add test nodes and test->symbol edges
 [journey]  load + validate journeys, resolve entrypoints against SymbolIndex
   |
   v
 [graph]    merge into one immutable Graph (nodes, edges, unresolved sites)
   |
 [impact]   map hunks -> changed symbols (cosmetic filter)
            reverse-propagate along edges -> paths to journey steps
            grade each path, aggregate per (journey, step)
            rank tests
   |
   v
 [report]   Report object -> graph.json, report.json, report.html, text summary
```

### 5.1 Snapshot and change to symbol mapping

**Snapshot.** The TypeScript Program reads sources and `node_modules` from disk, so the tool
analyzes the files on disk and says so (MVP_SPEC 3.7). `--head` is `WORKTREE` (default) or a
ref resolving to the checked-out HEAD; a clean tree gives `kind: commit`, a dirty tree gives
`kind: worktree-dirty` with counts and a visible banner. `--head` naming any other commit
exits 3 (check it out first). A dirty tree with `--head HEAD` exits 3. `inputDigest` hashes
the analyzed content after CRLF to LF normalization, so the same snapshot hashes the same
on every OS.

**Diff.** `mergeBaseSha = git merge-base <base> HEAD`. `git diff --no-color --unified=0 -M
<mergeBaseSha>` compares the disk to the merge base for tracked files (staged and unstaged
together). Untracked, non-ignored files from `git ls-files --others --exclude-standard`
become whole-file additions. Each hunk has an old and a new range.

**Mapping.** A head symbol is *changed* if a new-range line lies inside its declaration span
(body included, leading comments excluded). A pure-deletion hunk (new length 0) attaches to
the symbol containing the line after the deletion point, or the module. Lines outside any
declaration belong to the module node `file:<path>`.

**Cosmetic.** A changed symbol is cosmetic only if every added line is blank or comment-only
in the head file and every removed line is blank or comment-only in the base file. "Comment
only" comes from the TypeScript scanner run over the whole file, so lines inside block
comments are classified correctly. Reformatting code tokens is not cosmetic (conservative).
Cosmetic changes are reported and do not propagate.

**Shape members.** Interface and enum members have no behavior of their own, so a change to a member marks the member and its parent declaration as changed (adding a field to an interface changes the interface). Class members do not mark the class; a line inside a class but outside every member (a blank line between methods, a comment above a member, a deleted whole member) marks the class itself.

**Unmapped.** Changed files outside the Program (`package.json`, lockfiles, `tsconfig*.json`,
other JSON, SQL, env files, submodules) go to `unmappedChanges` with a reason. Changes to
`tsconfig*.json`, `package.json` or a lockfile add the limitation `build-config-changed`.
Nothing is dropped silently.

**Deleted and renamed symbols** are not traced (head-only analysis); they are listed under
`limitations`.

### 5.2 Edge extraction (TypeScript adapter)

For each source file in the Program, walk the AST. For each relevant node, ask the
`TypeChecker` for the symbol, follow aliases with `getAliasedSymbol`, and take its
declarations.

| Source pattern | Edge | Notes |
|---|---|---|
| `f(...)`, `obj.m(...)`, `new C(...)` resolving to exactly one declaration | `calls` | Confirmed. |
| Identifier referring to a function/class/variable used as a value (callback, assigned, returned, put in object) | `references` | Strongly Supported. |
| Type annotation, generic argument, `typeof` query or assertion naming a declared project type | `references_type` | Strongly Supported. Not created for an `implements` clause or a class `extends` expression: `implements` yields only `implements_member` edges, `extends` yields `extends` (AC-05b requires that an interface edit does not reach implementing classes). |
| Class `extends` clause, interface `extends` clause | `extends` (derived to base) | Strongly Supported. |
| Member of a class with an explicit `implements` or `extends` clause, with the same name as a member of that interface or base | `implements_member` | Traversed along its stored direction with hop level Unknown, whatever the number of implementations (MVP_SPEC 4.1.1). Structural conformance without a clause and object-literal implementations are not linked. |
| Value import, side-effect import, re-export, `import("./literal")` resolving to a project file | `imports` (file to file) | Module-level propagation (Potential) and test detection. Type-only imports and external modules make no edge. |
| Declaration contained in a file | `declares` (file to symbol) | Flows **along** from a module node to its own symbols, Potential, `module-level-change` (MVP_SPEC 3.2.1). |

The checker's answer is mapped to project symbols through the declaration nodes recorded in the index (`declToId`). A declaration that is not indexed but lies inside an indexed symbol (object-literal member, nested function) is attributed to that symbol under the reason `owner-symbol-attribution`, with an evidence note saying the edge is to the owner, not the exact member (limitation `object-literal-method-attribution`); `require` is the CommonJS loader only when it is a global or ambient declaration (a shadowing local function, parameter or variable is an ordinary call); a literal `require()` is resolved like an import and an unresolvable one is an `unresolved-symbol` site; if it is the caller's own symbol, no edge is made. `new C()` targets `C.constructor` when declared. Call sites are classified exactly once into the counters of `graph.json.stats.callSites` (resolved, declaredMember, ambiguous, external, internal, unresolved by reason), which are the G1a counters. Module specifiers are resolved with the checker, not by string matching. MVP_SPEC 3.2.3 gives, per edge type, semantics, flow, level, evidence, omissions and the fixtures that test them.

Import and re-export specifiers are not references; aliases are followed with `getAliasedSymbol` to the original declaration. Overload signatures collapse into the implementation symbol. An enclosing symbol is the nearest enclosing top-level declaration or member (anonymous functions and inner functions are attributed to it), or the module scope; the
edge goes from that enclosing symbol to the callee or referenced symbol.

### 5.3 Unresolved sites (the Unknown mechanism)

When the analyzer meets a call or reference it cannot resolve to exactly one declaration, it
records an `UnresolvedSite { id, enclosing, location, reason }` instead of an edge.
Reason codes in the MVP:

| Code | Trigger |
|---|---|
| `computed-member-call` | `obj[expr](...)` where `expr` is not a string literal. |
| `any-typed-call` | Callee or receiver has type `any` or `unknown`. |
| `dynamic-import` | `import(expr)` or `require(expr)` with a non-literal argument. |
| `dynamic-callee` | The callee is a parameter, a mutable variable, a destructured binding or a function-typed property of a class, object literal or type literal without a function initializer. A function-valued property declared directly in an interface (one declaration, not optional, callable) is a declared member, class H, like a method signature. |
| `eval-like` | `eval`, `new Function`. |
| `unresolved-symbol` | The checker returns no symbol (missing types, broken imports). |

`di-resolution` is reserved and not emitted in the MVP: a container-lookup pattern list would need its own ground truth, so such a call is reported as the checker can prove it (`any-typed-call` for an `any` result). **An unresolved site never becomes an edge.**

**Dynamic dispatch is modeled as a hop, not as an unresolved site.** When a call's receiver
is typed as an interface, abstract class or union, the checker resolves the call to the
*declared* member (one declaration for an interface/abstract member). That `calls` edge is
true and Confirmed: the caller does call the declared member. What static analysis cannot
establish is *which implementation runs*. So the adapter also adds `implements_member`
edges (implementing or overriding member to declared member), which are **Unknown** in the
propagation direction. A union receiver that resolves to several declarations produces one
`calls` edge per candidate, each marked Unknown with reason `ambiguous-target`.
Dependency injection by interface type is covered by this same mechanism. The number of known implementations is an annotation on the hop (0, 1, or more), never an input to its level: a single statically identifiable implementation stays `unknown` (MVP_SPEC 4.1.1).

### 5.4 Test detection

- Test files: names matching `*.test.ts`, `*.spec.ts`, `*.test.tsx`, `*.spec.tsx`, or
  located under `__tests__`; configurable globs in `.impactgraph/config`.
- Test cases: calls to `describe`, `it`, `test` with a string-literal title are recorded as
  test nodes `test:<path>::<describe path> > <title>`. Non-literal titles fall back to the
  file-level test node `test:<path>`.
- Relations (`tests` edges): from the test node to symbols called inside its callback body
  (Confirmed when resolved), and to symbols of modules the file imports (Potential, when
  no resolved call exists).
- Mocks: `jest.mock(...)`, `vi.mock(...)`, `mock.module(...)` with a path resolving to a
  project file mark that module as mocked **for that test file**. Any test path that passes
  through a symbol of a mocked module, or whose changed symbol lives in one, is capped at
  Potential with reason `mocked-module`, because the real code may not run in that test.
  The cap is per test and is applied by re-running the search for tests that have mocks.

### 5.5 Impact propagation

**Direction is defined per edge type, never inferred.** The graph stores dependencies
("from depends on to"). MVP_SPEC 3.2.1 gives the flow table. In short: `calls`, `references`,
`references_type`, `extends`, `imports` (module-level changes only), `entrypoint` and `tests`
are traversed **against** the stored direction; `implements_member` is traversed **along** it
(implementation to declared member) with hop level Unknown; `declares` and `step_of` are not
traversed. Nothing flows from a declaration to its implementations or between siblings.

**Algorithm (per changed, non-cosmetic symbol).**

1. Build the flow graph: each stored edge yields one directed flow edge with a hop level.
2. Phase 1: widest-path search for the best level of every node (strongest label first, each
   node finalized once, candidate level = weaker of node level and hop level). Phase 2: for
   each of the four levels as a threshold, a breadth-first search over flow edges at or above
   the threshold gives shortest distances; a node takes its distance from the search at its
   own best level. Ordering the whole search by (level, distance) in one pass is wrong
   (see MVP_SPEC 4.2). Tie-break is canonical: adjacency sorted by flow-edge id, FIFO queue.
   Cycles are safe, there is no path enumeration, and the result is deterministic.
3. The result per (changed symbol, journey step) is the best path. Reaching a step
   entrypoint symbol continues across the `entrypoint` flow edge to the step node.
4. `analysis.maxDepth` is a reporting limit only (MVP_SPEC 4.2.1): labels are globally optimal; a best path longer than the limit is reported with its level and distance, `truncated: true` and no listed path, and is never shown as `no-evidence`.
5. Module-level changes start at the module node and flow against `imports` (to importers) and along `declares` (to the module's own symbols). Every hop out of a module is Potential, so any path through a module is Potential at best (MVP_SPEC 3.2.1, 4.5). `maxDepth` is a provisional display default (12), not tuned by benchmarks; global level and distance do not depend on it.
6. Tests are reached by the same search through `tests` edges. For tests whose file mocks
   modules, the search is re-run for that test with hops into mocked symbols capped.
7. `exercisesStep(T, S)` runs the search from S's entrypoint and checks that T is reached
   at confirmed or strongly_supported.
8. Completeness (MVP_SPEC 4.3.1): the set of distinct unresolved-site ids whose enclosing symbol is forward-reachable from the step's entrypoint (via `calls`, `references`, `extends`, and known implementations of declared members). Counted uniquely per step, never per traversal; a journey is a union; the report total is a union, never a sum. Not limited by depth; only by a symbol-count safety limit, which sets `truncated` and makes the numbers lower bounds. Reported with the reachable-symbol count and never converted into a percentage, a score or an impact claim.
9. Weak evidence (`module-level-change`, `import-only`, `mocked-module`) always yields Potential, carries a fixed explanation and is never worded as a confirmed behavior change (MVP_SPEC 4.5).

**Test and journey linking** follows MVP_SPEC 5: Test, changed symbol, Step, Journey, each
link evidenced; only links at confirmed, strongly_supported or potential count for ranking;
journey criticality is a declared value reached only through such a link.

**Known gaps (declared as limitations):** interface or abstract declaration changes do not
propagate to implementations; object-literal implementations of interfaces are not linked;
deleted and renamed symbols are not traced.

## 6. Determinism rules

- Node ids and edge ids are derived from content (MVP_SPEC 3.1 and 3.2.2: type, endpoints and a primary source location), never counters or visiting order. Edges are collected into a map by id, merged, then sorted.
- All collections are sorted by id before serialization (UTF-16 code unit order, locale
  independent).
- Paths are repo-relative, POSIX separators, on every OS.
- No timestamps, hostnames, absolute paths or usernames in outputs. Tool, schema and
  TypeScript versions, the resolved commit SHAs and the snapshot `inputDigest` are included.
- Line endings are normalized to LF before hashing and before taking excerpts, so Windows
  and Linux checkouts of the same content agree.
- The precise claim: same `inputDigest`, `dependencyFingerprint`, `mergeBaseSha`, arguments,
  tool version and TypeScript version give byte-identical `graph.json` and `report.json`.
- JSON is written with two-space indent and a trailing newline, keys in a fixed order.
- Tests AC-12 and AC-22 run the analysis twice and across Linux, macOS and Windows CI, comparing bytes.

## 7. Error handling

- Configuration, journey and usage problems produce one message per problem, with the file,
  line when known, a stable error code, and a hint. Exit code 2.
- Analysis problems (tsconfig cannot load, git ref missing, shallow clone without base)
  exit 3 with a message naming the cause and the fix.
- The engine never throws on unresolvable code; it records unresolved sites.

## 8. Security and privacy

- The tool reads files and runs local `git`. It makes no network calls and has no telemetry.
- It does not execute project code or tests. It does not run `tsc` emit.
- HTML output escapes all repository-derived strings and loads no external resources.

## 9. Performance posture

No performance numbers are claimed. The design avoids obvious traps: one `Program` per
run, symbol index keyed by declaration, edges extracted in a single AST pass per file.
Budgets will be set from measured results in milestone M3 (benchmark on generated and
real repositories) and recorded in the repository.

## 10. What is deliberately not here

Interactive graph UI, server, database, AI summarization, runtime tracing, coverage
ingestion, languages other than TypeScript, running tests, plugin discovery, multi-repo
analysis.
