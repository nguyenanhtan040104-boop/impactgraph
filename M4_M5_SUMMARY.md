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
