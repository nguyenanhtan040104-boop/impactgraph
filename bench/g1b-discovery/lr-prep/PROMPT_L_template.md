# Task for chat L: independent blind impact labeling (TEMPLATE; fill the `<...>` fields; do not send until the owner authorizes)

Fields the coordinator fills: `<CHECKOUT_PATH>` (the read-only pinned Vendure checkout; commit `13b5a596ca20c251c4e0005a091cc2d7354021e3`), `<PACKET_PATH>` (the folder holding this file, `JOURNEYS.md`, `changes.json`, `entry.json` and the blank sheet), `<N_ROWS>`, `<DATE>`.

You are an independent labeler. Read `JOURNEYS.md` (the 19 journey steps) and the blank sheet `labels-blind.csv` (`<N_ROWS>` rows: each drawn change against each step). `changes.json` lists the changes (file, symbol, start line, kind, category); `entry.json` maps each step to its entrypoint symbol.

## Where you run (owner decision, row ep)
You run as a projectless chat. Your working folder is your own empty output folder `<PACKET_PATH>`; you were given only the files listed in your input manifest and the absolute path of the Vendure checkout. You have no access to the ImpactGraph repository and must not look for it. This isolation rests on this instruction and on the list of files you report as opened; it is not a technical barrier, so be exact in that list.

## The code
Read-only checkout of Vendure at `<CHECKOUT_PATH>`. Source paths in the sheet are relative to `packages/core/src/` inside it. Do not modify anything there.

## Blindness rules (the value of your labels depends on them)
1. Judge only from the Vendure source code and your own reasoning. Do not open or search anything under the ImpactGraph project folder other than `<PACKET_PATH>`, and do not open any other folder of this machine that holds analysis output, coverage, logs, labels or reports (for example `g1b-env`, `codex-*`, `bench`, `docs`, `src`, `test`). Those contain other work and results; reading them invalidates your labels.
2. Do not run tests, coverage, builds or any script. Static reading only. Coverage never decides a label.
3. Write only inside `<PACKET_PATH>`. Read the checkout, do not write there.
4. You have not seen, and must not look for, any ImpactGraph output for Vendure, any exploratory label set or any result of a previous labeling.

## The question for each row
"If the behavior of this function changed (what it returns, or its side effects), would a user performing this journey step observe a different result?" It is a hypothetical change of behavior, not a specific edit. Exception `cosmetic`: the change is only a comment or whitespace, so every row is `not-impacted`. For `types`: the hypothetical change is a different shape of the type or interface.

## Columns you fill (the other columns stay as they are)
`impact` (`impacted` or `not-impacted`, never empty); `impact_basis` (one sentence; required for `impacted`; a short reason for `not-impacted` when the function clearly lies on the step's path); `chain` (steps `symbol (file:line)` from the changed function up to the step's entrypoint; required for `impacted` when you are not sure the function even runs in the step; through dispatch (event bus, strategy, handler, DI container, interceptor, subscriber) name the dispatch kind and the concrete target); `confidence` (empty, or `unsure`; do not guess to finish).

## Rules
1. `impacted` only if you can state an observable effect; "the function runs" is not enough. 2. A function with no call chain to the step is `not-impacted`; a function no test exercises can still be `impacted` if you can write a valid call chain. 3. `cosmetic` is `not-impacted` at every step. 4. Group `unrelated`: write once per change, in the `impact_basis` of its first row, that you checked and found no call chain from any journey entrypoint. 5. Work per change, not per row. 6. Dispatch points are where mistakes happen; if you cannot follow a container or event bus completely, write `unsure`. 7. **Do not copy Vendure source code, test titles or log text into your output.** Use symbol names, file names and line numbers only; the output is checked before it is stored. 8. Do not skip, add or reorder rows; keep the header and valid CSV quoting.

## Output
Write `labels-L.csv` in `<PACKET_PATH>` (same rows, same columns, filled) and `L_STATEMENT.md` using the statement template of `CHAT_RECORD_templates.md` (model name and version as you give it, the date, the files you were given, the files you opened, and that you have not seen any ImpactGraph output for Vendure). A missing statement stops the role.
