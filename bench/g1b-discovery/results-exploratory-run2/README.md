# Results of EXPLORATORY run 2 (Codex labels): pair table and metrics

Files: `pair-table.csv` (570 rows: change, step, reported level, distance, label) and `metrics.json` (counts), both written by `../scripts/pair-table.mjs`.

- `pair-table.csv` SHA-256 `6ff1f352d187a54a791e9aba0d8b3ef4c23b763172fa84a54ff027f56cfe5230`
- `metrics.json` SHA-256 `81a098d918eae8b845a0a52d1deddb10cf53eb7655a0692e7d3cb1b9f0318063`
- Labels: `bench/codex-labels-2026-12-11/g1b/EXPLORATORY-labels-CODEX.csv`, SHA-256 `8597cbcdd04d39c22fe3f9ca0f032901af1340cb25eac85174d6729b0c878204` (frozen in DECISIONS row bn before the run).
- `metrics.json` was regenerated once (DECISIONS row bq): the first version carried the fixed text "CLAUDE-AUTHORED labels" in its `status` field, which is wrong for these labels. `pair-table.mjs` now takes `--label-source`, and the `status` field reads: EXPLORATORY, labels by a Codex chat (AI, model version not verified), values only, not gate evidence, no verdict. The only difference between the two versions is that line; `pair-table.csv` is unchanged.
