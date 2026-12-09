# M4 and M5 summary (2026-12-10)

Started on the owner's explicit instruction (DECISIONS row ad). Test run: 156 of 156 pass (`npm test`).

## M4 journey format (AC-01, AC-02)
- `src/journey/load.ts`: YAML and JSON through one parser (`yaml` 2.9.1, ISC, no dependencies; P4 resolved). J001 to J006 per file, J005 across files, J007 to J009 against the symbol index. Every problem is its own error with file, line and hint; `closestMatches` gives deterministic "did you mean".
- `src/journey/config.ts`: `.impactgraph/config.yml`, strict (unknown fields are CONFIG errors, exit 2).
- `src/journey/init.ts`, CLI `init [--dir]` and `journey validate [<file>...]`; `schemas/journey.schema.json`.
- Tests: `test/journey.test.ts` (one valid and nine invalid files through the real CLI, init twice, JSON, J008 fixed by `file`).

## M5 impact report (AC-03 to AC-09, AC-26, AC-28 and AC-30 wording)
- `src/report/impact.ts`: `analyzeRepository` (snapshot, project, graph, diff, change mapping, YAML journeys, flow search) and the pure `computeImpact`; `renderText`, `renderHtml`. The search itself is the M3 engine, not reimplemented.
- Every declared step is in the report; no path gives `no-evidence`. Cosmetic changes are listed and not searched. Truncated results keep their global level and are described in words; `bestWithinLimit` is carried.
- Tests: `test/report.test.ts` on real git repos with `fixtures/shop` and `fixtures/depth`.

## Choices made without the owner (review them)
1. A journey file with only comments is skipped with a note, not J004 (so the generated example validates). An empty or whitespace-only file is still J004.
2. When the entrypoint name exists nowhere, J007 wins even if `file` is wrong; J009 applies when the symbol exists but not in that file.
3. Completeness uses the 4.3.1 shape (`unresolvedSites`, `byReason`, `reachableSymbols`, `truncated`, `limit`, `notCounted`), not the shorter shape in the section 8 example. Section 8 and 4.3.1 disagree; the spec should be amended.
4. Journey errors stop `analyzeRepository` with exit 2, never a partial report.
5. The report omits `tests`, `testsRecommended` and `inputDigest` (M6, M7). The text and HTML are functional, not the final layout of M8.

## Known limits
- There is no `analyze` CLI command yet (M7), so M5 is reachable through the library only.
- AC-07 (value-reference at step level) is covered by the M3 engine tests, not repeated here.
- Entrypoint resolution uses the working tree's symbols, not the base commit's.
- Running the analyzer on Vendure is a separate authorization and has not been done.

# M7 summary (2026-12-10)
- CLI: `analyze --base [--head] [--out] [--format]... [--fail-on]`, `report [--from] [--format] [--out]`, `explain <id> [--from]`. Exit codes 0, 1 (findings at or above `--fail-on`, never counting no-evidence), 2 (usage, config, journey), 3 (git and tsconfig errors).
- `analyze` always writes `graph.json`, `report.json`, `report.html` (sorted keys, no timestamp, no absolute path); `--format` chooses what is printed.
- `inputDigest` and `dependencyFingerprint` (MVP_SPEC 3.7) are now in the snapshot. `.impactgraph/out` and a custom in-repo `--out` are excluded from status and untracked diffs, otherwise a second run would see its own output as a dirty tree.
- `explain` re-derives step chains from `graph.json` ignoring `maxDepth`; edge and node ids print evidence with `file:line` and excerpts. Test ids answer "not implemented (M6)".
- `schemas/report.schema.json` is NOT written yet (see below).
- Tests: `test/cli-analyze.test.ts`, 17 tests through the real CLI (AC-12 same-platform and CRLF, AC-13, AC-15, AC-16). AC-12 across Linux and macOS is not claimed: CI has not run there.
- Known limits: `report.json` carries a `display` block (names for renderers) that is not in the spec's example; `tests` and `exercisesStep` wait for M6; `explain` for a truncated step shows the full chain but not a per-test chain.
