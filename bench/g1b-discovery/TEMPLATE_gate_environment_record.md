# Gate environment record: fields, sources and rules (template, DRAFT)

Written 2026-12-13 for the owner's review (lock 3.3a, 3.3b; DECISIONS row ea). The machine-readable template is `TEMPLATE_gate_environment_record.json`; one record is made **for each attempt** and is saved as `environment-record.json` in the folder `attempt-<N>`. Nothing in the template is a result. `gate-attempt.mjs close --status completed` refuses a record that differs in shape from the template, has a `<fill` left, has `inputsFromOtherAttempts` other than `[]`, has a seed other than the registered ones, or (attempt 2 and later) does not carry the lineage written by `open`.

Fields marked **(P6)** are those listed in `PROPOSAL_open_items.md` section 6. Fields marked **(added)** are mine, for the owner to accept or remove.

| Field | Source and how it is filled |
|---|---|
| `attempt`, `previousAttempt`, `inputsFromOtherAttempts` **(added)** | Folder name; for attempt 2 and later the lineage of `attempt-open.json` (folder, sha256 of the previous `attempt-closed.json`, reason code `r1-recollect-after-dist-deleted`). `inputsFromOtherAttempts` is `[]`: nothing from another attempt is read. |
| `vendure.commit`, `vendure.coreAutocrlf` **(P6)** | `git rev-parse HEAD`, `git config core.autocrlf` in the clone. The lock pins the commit; `close` refuses a record whose commit is not `13b5a596ca20c251c4e0005a091cc2d7354021e3`. |
| `cloneReuse` **(added, owner 2026-12-13)** | `null` for attempt 1. For attempt 2 and later: `reused`; if `true`, the pinned commit read again, `trackedFilesUnchanged` (true), the output of that check (file and sha256), the step 1 tree hash of the previous attempt and `srcTreeEqualsPreviousAttempt` (true, and equal to this attempt's `srcTree.beforeCoverage.treeSha256`), and `installBuildCoverageChecksRepeated` (true). A difference or a missing check stops: the attempt is closed as `stopped`, nothing is mixed. **When `reused` is true `close` does not trust these values (row ec):** it reads `src-tree-before-coverage.json` from the previous attempt's manifest and from this attempt, checks that each matches its own file list, and compares the two tree hashes (a difference names the paths); it reads `clone-check.json` (made by `clone-check.mjs`: HEAD, the status of the tracked files) and requires the pinned commit, no changed tracked file and the sha256 given; and it reads `install-record.json`, `build-record.json` and `coverage-record.json` of this attempt (`attempt` equal to this attempt, exit code 0, started after the attempt was opened, not the bytes of the previous attempt's file, equal to the install, build and `coverageOutputHashes` fields) and the S5, C1 and S4 outputs named in `stopConditionChecks` with their sha256. The runner that writes the install, build and coverage records is not written yet. |
| `tools.bun`, `tools.node`, `tools.os` **(P6)** | `bun --version`, `node --version`, the operating system and version. |
| `install` **(P6)** | The `bun install --frozen-lockfile` command, exit code, duration, package count. |
| `fileHashes` **(P6)** | sha256 of `bun.lock`, `bunfig.toml`, `package.json` before the install and after the whole attempt. |
| `build` **(P6)** | The packages built and the exact commands (3.3 step 2). |
| `srcTree` **(P6)** | Records made by `src-tree-hash.mjs hash` (3.3b point 3) before coverage (3.3a step 1) and after `dist` was deleted (step 5): file name and sha256 of each record, `treeSha256`, file count, and whether the two tree hashes are equal. |
| `verificationRun` **(P6)** | 3.3 step 4: spec files (131 expected, a different number is reported), pass, skip and fail lists; each failed spec excluded from ground truth with its reason. |
| `stepMap` **(P6)** | Writer's name, date, sha256 of the file, statement of what the writer has seen. `reviewer` **(added)**: the lock does not say who reviews the step map (OPEN item); the field exists so the answer is written down, not so that it is invented. |
| `baselineTests` **(P6)** | The tests named in 6.4f and the DECISIONS rows that approve them. |
| `i3a` **(P6)** | Seed 20261213 and the result; `recordSha256` and `decision` of the `i3a-across-roots.mjs` record **(added)**, per conversion pool and result. |
| `i3b` **(P6)** | Seed 20261214; per conversion identity count and basis, causes, classified or drawn, number needing review. |
| `uReport` **(added)** | sha256 of the u report and its `rowsSha256`, and the DECISIONS row that locks the dry-run result (lock 6.6, template `TEMPLATE_gate_dry_run_u_report.md`). `u` itself is in the report, per conversion and step. |
| `cap` **(P6)** | The id of the owner's DECISIONS row, the decision (no cap or a number) and the date it was registered. |
| `coverageOutputHashes` **(P6)** | Every coverage output file and its sha256 (3.3a step 3). |
| `distDeleted` **(P6)** | The listing deleted (file name and sha256) and the time (3.3a step 4). |
| `stopConditionChecks` **(P6)** | Output file and sha256 of S5, C1 and S4 run after the deletion (3.3a step 6). |
| `analyzer` **(P6)** | Analyzer version and its sha256. |
| `scripts` **(added)** | sha256 of the scripts the attempt used, as registered in DECISIONS (lib, converter, draw, must-reach, u report, I3a across roots, src tree hash, gate attempt, selftest). |
| `seeds` **(P6, with i3a and i3b added)** | Registered seeds with the dates of registration: 20261210 must-reach, 20261211 change draw, 20261212 review sample, 20261213 I3a, 20261214 I3b. The close check compares the values with the registered ones. |

Not in the record on purpose: any threshold, any verdict, any label. The record holds names, counts, hashes and dates, and no source text (U10).
