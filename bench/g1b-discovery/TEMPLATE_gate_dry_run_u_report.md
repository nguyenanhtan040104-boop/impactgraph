# Gate dry run: u report and mandatory stop (template, DRAFT)

Written 2026-12-13 for the owner's review (lock 6.6, 6.3b; DECISIONS row dy). It is a template: nothing in it has been measured, no gate coverage has been taken and no value below is a result. Only identifiers, counts and hashes go into the filled report, no source text (U10).

## 1. Order of events and the mandatory stop

1. Gate coverage is taken (three runs of each journey, each converted once per root) and converted with `coverage-to-functions.mjs --mode gate` (I3a seed 20261213, I3b seed 20261214).
2. `i3a-across-roots.mjs --mode gate` writes the I3a record of the run (row dw). If it stops the run, the run ends here; no u decision is asked for.
3. `u-report.mjs --mode gate --i3a-record <step 2 record> --inputs <label=path ...> --out <report.json> --md <report.md>` writes the u report. It computes nothing but a hash of its rows. It refuses unless the I3a record is the output of `i3a-across-roots.mjs`, says that the run continues (and its own conversions agree), lists exactly the conversions given as inputs (none missing, none extra) and gives for each the sha256 of the file given. A run that I3a stopped therefore gets no u report and no cap decision (row dz).
4. The u report, the I3a record and every conversion are hashed and locked in one DECISIONS row ("locked result"), written with the analyzer author's hands but containing only hashes, counts and file names.
5. **STOP.** Nothing after this line runs, in any mode that touches the gate, until the owner writes the decision row of section 4. `must-reach.mjs --mode gate` and `draw.mjs` for the gate must-reach draw read that row and refuse without it (selftest cases in row dy).
6. The owner reads the filled report (section 3) and writes one DECISIONS row, with a reason: a cap or "no cap".
7. Only then are the must-reach candidates built (`must-reach.mjs --mode gate`, the cap from the row only) and drawn (`draw.mjs`, seed 20261210).

The analyzer author never writes the decision row, never proposes a number in the report and never sets a cap to match a value already seen.

## 2. What the report must contain, and what it must not

Must: one row per conversion (spec, run, root) and step with mapped count, unmapped in-scope count and u exactly as the converter wrote it, **including 1 and null (null means no function at all, no data, not zero)**; for each conversion the I3a pool, applicability and result, and the I3b summary (identity count and its basis, cause counts, whether all were classified or 100 were drawn, how many need review, how many files hold unmapped functions written in the source); the sha256 of every conversion and of the I3a record; `rowsSha256`.

Must not: a maximum over roots, runs or steps; a share over steps; a cap, a threshold or a pass or fail on u; the exploratory 2%; any statement that a root with pool 0 was mapped well; any use of `unmappedShare_u` of the merged dry-run files (it is a maximum, 6.3b point 2).

## 3. Filled report (to be written after the gate dry run)

Environment record hash: `<hash>`. Gate coverage taken on: `<date>`. Locked-result DECISIONS row: `<row id>`. Hashes: u report `<sha256>`, I3a record `<sha256>`, `rowsSha256` `<sha256>`.

### 3.1 u per conversion and step (copy of `report.md`, no edit)

| conversion (spec, run, root) | step | mapped | unmapped in scope | u |
|---|---|---|---|---|
| `<...>` | `<...>` | `<n>` | `<n>` | `<value as written, 1 and null kept>` |

### 3.2 I3a and I3b per conversion

| conversion | I3a pool | I3a result | I3b identities (basis) | causes | all classified or 100 drawn | selected | needs review | files written in source |
|---|---|---|---|---|---|---|---|---|
| `<...>` | `<n>` | `<not-applicable / pass-30-of-30>` | `<n (V8 identity)>` | `<counts>` | `<...>` | `<n>` | `<n>` | `<n>` |

### 3.3 Facts the owner needs, stated without a recommendation

- Which conversions have u of 1, null or above 0, listed by label and step (a list copied from 3.1, no rule applied).
- Which roots had pool 0 (I3a not applicable) and what their u and I3b show next to it.
- The cause of every unmapped in-scope function class, by identity count (3.2), and which classes need human review.
- Whether any step has fewer than 3 candidates expected is **not** part of this report (it is a must-reach matter).

## 4. Decision row (written by the owner only)

One row in `docs/DECISIONS.md`, with an id of the owner's choice, containing as plain text:

- `u-report-sha256: <sha256 of the u report file>`: binds the decision to this report.
- exactly one of `u-decision: no cap` or `u-decision: cap <number>`.
- if a cap: `u-application: <how it applies to each root, to a root of pool 0 and to a null u>` (6.3b point 3). **A cap cannot be used by the scripts until a script step that applies it to two roots is registered with its selftest**; `must-reach.mjs --mode gate` and `draw.mjs` refuse a cap row until then.
- the reason, in the owner's words.

The row must be **committed**: the scripts read it from the file on disk and then from the commit HEAD of the repository that holds the file, and stop unless the row is in HEAD with exactly the text on disk. A row only on disk, only staged, or edited after the commit unlocks nothing (row dz).

## 5. After the decision

Record the decision row id and hashes in the must-reach candidate summary (the scripts do this) and in the draw record. If the decision is "no cap", u stays reported per root and step and is never used as a correction factor (U15). The decision applies from that point on and does not change any earlier record.
