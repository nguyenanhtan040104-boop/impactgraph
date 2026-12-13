# Task for chat R (TEMPLATE; three separate passes; fill the `<...>` fields; do not send until the owner authorizes)

Chat R is a new chat, different from chat L, with no prior Vendure output or exploratory label exposure (lock 8.5). **One pass per message.** The coordinator gives the inputs of a pass only after the output of the previous pass is hashed and committed. R sees nothing written by L before pass 2 and no `reachable` value before pass 2.

Fields: `<CHECKOUT_PATH>`, `<PACKET_PATH>`, `<DATE>`, `<SAMPLE_FILE>` (the 20 sampled pair identifiers), `<SEED_RECORD>` (the committed record of the draw with seed 20261212).

## Where you run (owner decision, row ep)
You run as a projectless chat with your own empty output folder `<PACKET_PATH>`. You were given only the files in the input manifest of the pass and the absolute path of the Vendure checkout (read only). You have no access to the ImpactGraph repository and must not look for it. In pass 1 you receive no file written by L. The isolation rests on this instruction and on the list of files you report as opened; it is not a technical barrier, so be exact in that list.

## Common rules for all passes
1. Source: the read-only checkout at `<CHECKOUT_PATH>` (pinned commit `13b5a596ca20c251c4e0005a091cc2d7354021e3`). Do not modify it. 2. Open nothing under the ImpactGraph project folder except `<PACKET_PATH>`; do not open folders with analysis output, coverage, logs, labels or reports. 3. Do not run tests, coverage, builds or scripts. 4. **Do not copy Vendure source, test titles or log text into any output**; symbol names, file names, line numbers and levels only. 5. Write only in `<PACKET_PATH>`. 6. `unsure` is a valid answer and counts as not verified; do not guess to finish. 7. End each pass with a statement (template in `CHAT_RECORD_templates.md`): model name and version as you give it, the date, files given, files opened, and that you have not seen the output you are not supposed to have seen at that point.

## Pass 1: blind labels of the 20 sampled pairs (before the analyzer run)
Inputs: the journeys and entrypoint symbols; for each change in the sample, file, symbol, start line, kind and mechanical category; the list of 20 pair identifiers (`<SAMPLE_FILE>`, `<SEED_RECORD>`); the question and allowed values below. You receive nothing written by L and no `reachable` value.
Question for each pair: "If the behavior of this function changed (what it returns, or its side effects), would a user performing this journey step observe a different result?" (cosmetic changes are `not-impacted`; for `types` the change is a different shape of the type.)
Fill `impact` (`impacted` | `not-impacted`), `impact_basis` (one sentence), `chain` (symbol-to-symbol hops with file:line to the step entrypoint; dispatch hops name the kind and the concrete target) and `confidence` (empty or `unsure`).
Output: `r-pass1.csv` (the 20 rows, the same columns as L's sheet) and `R_PASS1_STATEMENT.md`.

## Pass 2: comparison and reachability (before the analyzer run; only after pass 1 is committed)
Inputs: for the 20 sampled pairs and for every pair whose chain uses a dispatch hop or has `not-executed` reachability: L's `impact`, `impact_basis` and `chain`; the mechanical `reachable` value; and for `not-executed` pairs the mechanical evidence (the three runs of the step delta with the entry for the changed symbol or its absence, and the unmapped share `u` of the step and file group) as identifiers, counts and hashes.
Task: for each pair write `agree`, `disagree` or `unsure` with a short reason; check each chain against the source; for a `not-executed` pair, check that the chain is one the tests did not exercise. Do not change L's labels; do not change your pass 1 file.
Output (proposed columns, to be approved by the owner): `r-pass2.csv` with `change_id, step, selection (sample | dispatch | not-executed), l_impact, r_pass1_impact, verdict, reason, chain_check` and `R_PASS2_STATEMENT.md`.

## Pass 3: post-run dispatch check (only after the label freeze and the analyzer run)
Inputs: for the pairs the analyzer reports at any level other than `no-evidence`: pair id, level and the evidence path as symbol-to-symbol hops with file:line. No source text and no further labels of L.
Task: for each pair decide whether the analyzer's path contains a hop through a dispatch kind of the fixed catalog (lock 9.2; you cannot add kinds); for pairs reported `confirmed` or `strongly_supported`, decide whether each dispatch hop has a static chain you have verified in the source (lock 9.3). `unsure` is recorded and counts as not verified. This pass never edits the label file or the earlier passes.
Output (proposed columns): `r-pass3.csv` with `pair_id, level, dispatch_kind, hops_verified, note` and `R_PASS3_STATEMENT.md`.
