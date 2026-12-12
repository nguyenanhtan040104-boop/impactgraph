# Options after the investigation of the workspace root (for the owner; nothing decided, nothing changed)

Facts: `REPORT_ws_root_unmapped_investigation.md`. The I3a rule 30 of 30 (6.3a, H1) is untouched. Three things are open: what I3a means when the run has two roots, what step u means then, and whether the 12 vite-node-loaded files matter.

## Question 1: I3a with two roots

- **Q1a. Pool over both roots (merged mapped keys).** One pool, one sample of 30. Today it would be the clone root's pool, because the workspace root maps nothing. Needs a rule text change before the gate run saying that the pool is the union of the roots' mapped functions, and a new separately registered conversion of stored coverage (no new test run); the sample would differ from attempt1's per-root samples, which stay as they are. Risk: it looks like choosing a pool after seeing that one root is empty; the owner's H1 rule forbids drawing again to avoid a failure, and this would be a rule change made on stated grounds, not a redraw after a failure (attempt1's clone-root samples were 30 of 30 in all six runs).
- **Q1b. Per root, and a root without mapped functions has no I3a.** Keep per-root samples; write that an empty pool is "not applicable", not pass, not fail; the gate requires 30 of 30 on every root that has a pool of at least 30, and reports roots without one. Smallest change; the workspace root then carries no I3a evidence at all, which is the truth.
- **Q1c. Do not use two roots at the gate.** Take gate coverage in the clone in place (as exploratory runs did) with the five baseline tests added in a separate workspace used only to get the delta, or keep tests as they are. This moves the question to the copy design (P2b) and needs the owner's decision on how baseline tests enter the gate run; it is the biggest change.
- Recommendation if one is wanted: Q1b, because it changes nothing already measured and states what the data show; Q1a only if the owner wants one number.

## Question 2: u

- **Q2a. u per root, as reported; the merge hands must-reach nothing for u** (u only reported, no cap used at the gate, as now). Nothing changes in candidates; the table E6u in `tables.json` stays with its note.
- **Q2b. Define a combined u (like D1 in the report) for the gate**: unmapped functions of all roots over mapped plus unmapped of all roots. Gives 0.0055 to 0.0074 here; matches the exploratory value. Needs a rule text and a change to the merge script (a new registered tool version); it must not be introduced to pass a cap that does not exist (the owner has not set one).
- **Q2c. Remove the maximum-of-roots from the merge** so that no 1.0 is ever handed on; only a registered script change.
- Whatever is chosen: u = 1.0 from attempt1 is not used for any decision.

## Question 3: the 12 files loaded without source map

- **Q3a. Leave as a documented class.** They are in the I3b exclusion already and are the same as exploratory; they cannot be candidates anyway.
- **Q3b. Registered converter extension** to map vite-node-loaded files by file name when no map exists (the file is its own source; positions would need the transformer's map, which is not recorded). Large, risks mapping wrongly; not recommended before the gate.
- **Q3c. Ask whether the specs' relative imports should be left as they are.** They are the reason two roots exist. Changing them changes the test files and breaks P2b; not proposed.

## Question 4: dry run attempt1

- Keep attempt1 and its tables as recorded (status: exploratory dry run, results reported as found). If Q1 and Q2 are decided, a re-reading of the stored coverage under the new definitions is a new registered analysis, not a new run; no test needs to run again for that.

## Not proposed

No change to thresholds, seeds, the five tests or the baselines; no gate draw; no push.
