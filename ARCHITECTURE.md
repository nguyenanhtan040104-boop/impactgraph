# ARCHITECTURE

Status: Phase 1 design for review. Nothing here is implemented.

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
| Runtime | Node.js 20 or newer | Active LTS lines; avoid forcing a newer minimum than needed. To be confirmed in M0. |
| TS analysis | The `typescript` package, Compiler API (`ts.createProgram`, `TypeChecker`) | Owner decision; Apache-2.0 verified. Gives real symbol resolution. |
| YAML | One small YAML parser | License must be verified in M0 before adoption. JSON journeys need no parser. |
| CLI parsing | Node built-in `util.parseArgs` | No dependency. |
| Git access | Spawn the `git` executable, parse its output | No library; `git` is already required. |
| HTML | Static template strings with strict escaping, inline CSS, no JavaScript framework | Self-contained single file; interactive graph is out of scope. |
| Tests | `node:test` (proposal, open question) | Zero dev dependencies. |

## 3. Module layout (single package)

```
src/
  git/          diff parsing, ref resolution, file content at a revision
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
 [git]      resolve base/head -> changed files + hunks (new and old line ranges)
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

### 5.1 Change to symbol mapping

- `git diff --no-color --unified=0 <base> <head>` plus `--name-status -M` for renames.
  Each hunk yields an old range and a new range.
- A head symbol is *changed* if a new-range line lies inside its declaration span
  (including body, excluding leading comments).
- A change is **cosmetic** if every changed line inside the symbol is blank or comment-only,
  decided with the TypeScript scanner on the head text. Cosmetic changes are reported but
  do not propagate.
- Lines outside any declaration (imports, top-level statements, constants) belong to the
  module node `file:<path>`.
- Deleted and renamed symbols are listed under `limitations` (head-only analysis).

### 5.2 Edge extraction (TypeScript adapter)

For each source file in the Program, walk the AST. For each relevant node, ask the
`TypeChecker` for the symbol, follow aliases with `getAliasedSymbol`, and take its
declarations.

| Source pattern | Edge | Notes |
|---|---|---|
| `f(...)`, `obj.m(...)`, `new C(...)` resolving to exactly one declaration | `calls` | Confirmed. |
| Identifier referring to a function/class/variable used as a value (callback, assigned, returned, put in object) | `references` | Strongly Supported. |
| Type annotation, generic argument, `extends`/`implements` clause naming a declared type | `references_type` | Strongly Supported. `extends` of a class also gives `extends`. |
| Class/object member implementing an interface member or overriding a base member | `implements_member` | Unknown in propagation direction (see 5.3). |
| `import { x } from "./m"` | `imports` (file to file) | Used for module-level change propagation and test detection. |
| Declaration contained in a file | `declares` (file to symbol) | Structural; Confirmed. |

An enclosing symbol is the nearest enclosing function, method, class or module scope; the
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
| `di-resolution` | Value obtained from a container or registry by string or token (pattern list below), or a constructor parameter typed by an interface. |
| `eval-like` | `eval`, `new Function`. |
| `unresolved-symbol` | The checker returns no symbol (missing types, broken imports). |

The pattern list for `di-resolution` is conservative and explicit (documented, testable).
**An unresolved site never becomes an edge.**

**Dynamic dispatch is modeled as a hop, not as an unresolved site.** When a call's receiver
is typed as an interface, abstract class or union, the checker resolves the call to the
*declared* member (one declaration for an interface/abstract member). That `calls` edge is
true and Confirmed: the caller does call the declared member. What static analysis cannot
establish is *which implementation runs*. So the adapter also adds `implements_member`
edges (implementing or overriding member to declared member), which are **Unknown** in the
propagation direction. A union receiver that resolves to several declarations produces one
`calls` edge per candidate, each marked Unknown with reason `ambiguous-target`.
Dependency injection by interface type is covered by this same mechanism; DI by string or
token lookup is `di-resolution`.

### 5.4 Test detection

- Test files: names matching `*.test.ts`, `*.spec.ts`, `*.test.tsx`, `*.spec.tsx`, or
  located under `__tests__`; configurable globs in `.impactgraph/config`.
- Test cases: calls to `describe`, `it`, `test` with a string-literal title are recorded as
  test nodes `test:<path>::<describe path> > <title>`. Non-literal titles fall back to the
  file-level test node `test:<path>`.
- Relations (`tests` edges): from the test node to symbols called inside its callback body
  (Confirmed when resolved), and to symbols of modules the file imports (Potential, when
  no resolved call exists).
- Mocks: `jest.mock(...)`, `vi.mock(...)`, `mock.module(...)` of a module that sits on the
  path downgrade the test edge to Potential with reason `mocked-module`, because the real
  code may not run in that test.

### 5.5 Impact propagation

For each changed (non-cosmetic) symbol `c`:

1. Reverse breadth-first search over `calls`, `references`, `references_type`, `extends`
   and `implements_member` edges (callee to caller direction), recording every simple
   path and its length.
2. Module-level changes also follow reversed `imports` edges, and every edge from such a
   propagation is capped at **Potential** (module initialization effects are not call
   relationships).
3. A path that reaches a journey step entrypoint `e` is recorded as a candidate
   `(c, e, path)`.
4. Search depth is bounded by a configurable limit (default to be chosen after benchmark;
   paths cut by the bound are reported as `truncated`, never silently dropped).
5. For each journey step, the analyzer also counts unresolved sites whose enclosing symbol
   is forward-reachable from the step entrypoint (bounded depth). This is reported as the
   step's *completeness* and is never turned into an impact claim.

See MVP_SPEC.md section 4 for the exact confidence rules.

## 6. Determinism rules

- Node ids and edge ids are derived from content (see MVP_SPEC.md section 3), never counters.
- All collections are sorted by id before serialization (UTF-16 code unit order, locale
  independent).
- Paths are repo-relative, POSIX separators, on every OS.
- No timestamps, hostnames, absolute paths or usernames in outputs. Tool and schema versions
  and the resolved commit SHAs are included.
- JSON is written with two-space indent and a trailing newline, keys in a fixed order.
- A test (AC-12) runs the analysis twice, and on both Linux and Windows CI, comparing bytes.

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
