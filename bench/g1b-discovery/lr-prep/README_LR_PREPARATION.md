# Preparation of chats L and R for the gate run (DRAFT for the owner; nothing started)

Status 2026-12-13 (items 1 to 4 of section 3 decided, rows eo and ep). **Nothing here starts a chat, draws a sample, runs coverage or the analyzer.** The owner's instruction was to continue preparing L and R after U18 was taken off the gate blockers (DECISIONS row em). This file lists what is ready, what is blocked until the owner authorizes gate steps, and what only the owner can decide. The templates in this folder hold placeholders, identifiers and rules; no Vendure text.

Authority: lock 8.5 (amendment A1: labeler L and reviewer R as two new AI chats, three passes of R), 7.4 (label columns), 8.2 (order), 9.2 and 9.3 (dispatch catalog and G1b-D). Under the U18 policy of row em, L and R read the pinned Vendure checkout only (form F1: a pointer, no packet, no copy) and every gate report states the exception and that the review behind it was done by AI.

## 1. Order of the gate run (lock 8.2 and 8.5) and what each step needs

| # | Step | Needs, before it can start | Status |
|---|---|---|---|
| 1 | Coverage lists, pools, must-reach (8.2 step 1) | A gate environment attempt (3.3a, 3.3b), the gate dry run, the `u` report and the owner's cap decision (6.6), then the must-reach draw (seed 20261210), I3a and I3b | **Blocked: each needs the owner's explicit permission; not started** |
| 2 | Change draw (seed 20261211), change list and recipes committed (7.2) | Step 1 | Blocked |
| 3 | Chat L fills the blind sheet | Step 2; `labels.mjs blind` builds the sheet with no coverage column (U3b, section 3); chat L chosen and its role record filled | Blocked by 2; the sheet tool and the prompt template exist (this folder) |
| 4 | Pass 1: chat R labels the 20 sampled pairs blind | L's file finished and hashed; the sample drawn with seed 20261212 from L's file (fewer than 20 pairs stops the run) | Blocked by 3; template exists |
| 5 | Agreement check: at most 2 disagreements of 20 (`unsure` counts) | Pass 1 file hashed and committed | Rule fixed; `evaluate-g1b.mjs` covers metrics; no change |
| 6 | Pass 2: R compares with L, with `reachable` and mechanical evidence | Pass 1 committed; `labels.mjs join` run | Template exists, file format proposed (section 4) |
| 7 | Label freeze, hash; analyzer run (owner authorization, S8 and S11) | Steps 3 to 6 done | Blocked; not mine to start |
| 8 | Pass 3: R's post-run dispatch check | Analyzer run done; evidence paths as ids and hops, no source text | Template exists, format proposed |

Every gate report that uses A1 carries the statement of lock 8.5 rule 12, and (row em) also states the U18 exception and that the review behind it was done by AI.

After each pass the coordinating session records the output hash and the input manifest hash in a DECISIONS row before the next pass starts (8.5 rule 11).

## 2. What is ready now (this folder)

- `PROMPT_L_template.md`: the task for chat L.
- `PROMPT_R_template.md`: the task for chat R, passes 1, 2 and 3.
- `CHAT_RECORD_templates.md`: the statement each chat must write (8.5 rule 8), the role record, and the input manifest of a pass (rule 11).
- Existing tools: `labels.mjs` (blind sheet, `validate`, `join`), `draw.mjs`, `evaluate-g1b.mjs`, `title-guard.mjs`, `overlap-scan.mjs`.

## 3. What only the owner decides (items 1 to 4 decided 2026-12-13; items 5 to 7 still open and must be settled before any chat is given its task)

1. **Chats L and R: DECIDED by the owner on 2026-12-13 (row eo).** L and R are two completely new chats, opened only after the gate template and the locked input package exist. Not reused: the exploratory labeling chat, the step-map chat `gpt-6.1-sol`, this coordinating session, or any Claude session (all have prior context). Record names: `G1b-L-gate` and `G1b-R-gate`. The role record holds the model actually configured when each chat is created and each chat's own statement (unverified). Two AI chats are still not two people under the old rule (8.5 rule 12).
2. **U3b: DECIDED by the owner on 2026-12-13 (row eo), option 2.** L labels blind and never sees `reachable`. L's sheet is locked and hashed first; only then is `reachable` joined by the mechanical step (`labels.mjs join`) for R in pass 2 (A1 rule 5). The column is not handed to L while it labels.
3. **U3c: DECIDED by the owner on 2026-12-13 (row ep).** For this gate run the owner is the project owner and decision maker and a journey owner who has seen analyzer results; so the owner holds none of the roles L, R or labeler. No statement is made about whether the owner wrote analyzer code. Journey revision R3 stays; no step is edited because of gate results.
4. **Where each chat runs: DECIDED by the owner on 2026-12-13 (row ep).** Two new **projectless** chats, each with its own empty output folder. Each receives only the locked blind input package and the absolute path of the pinned Vendure checkout, to be read only by instruction (form F1). No chat is opened in the ImpactGraph repository folder and no further copy of Vendure is made. R in pass 1 receives no file of L. **This is isolation by instruction and by a record of the files opened, not a technical barrier:** blindness is declared by each chat and checked only against the traces that exist (the chat's own list of opened files, the contents of its output folder and the input manifest). It is not claimed as an absolute guarantee, and the reports say so.
5. **File formats for passes 2 and 3** (section 4) and for the chat statement: the lock describes the content, not the columns.
6. **Output check before anything is committed.** I propose that every file returned by L or R is checked with `labels.mjs validate` where it applies, then with `title-guard.mjs` (titles) and `overlap-scan.mjs` (lines of 30 or more characters shared with the checkout; any match is read by a person) before it is committed, so no Vendure text enters the repository (U10, row em). A match is a prompt for a human look, not a certificate.
7. **Provider terms** of the chosen services stay unchecked under row em; the owner may read them before the chats start.

## 4. Proposed file formats (not in the lock; for the owner to approve or change)

- **L sheet:** exactly the sheet from `labels.mjs blind` (columns `change_id, category, file, symbol, journey, step, impact, impact_basis, chain, confidence`).
- **Pass 1 (R):** the same columns for the 20 sampled pairs only.
- **Pass 2 (R), one row per pair in the sample and per pair with a dispatch hop or `not-executed` reachability:** `change_id, step, selection (sample | dispatch | not-executed), l_impact, r_pass1_impact (sample rows only), verdict (agree | disagree | unsure), reason (one sentence), chain_check (verified | not-verified | not-applicable)`.
- **Pass 3 (R), one row per pair or triple reported above `no-evidence`:** `pair_id, level, dispatch_kind (id from the catalog of 9.2, or none), hops_verified (yes | no | unsure | not-applicable), note (one sentence)`.
- All files are CSV, UTF-8, with the header fixed by the coordinator; no Vendure source, test title or log line in any cell (symbol names, file names and line numbers only).

## 5. Limits

The statements chats make about what they opened or saw cannot be checked from the files and are recorded as unverified (8.5 rule 8). This preparation is not a step of the gate and no part of it is gate evidence.
