# Records for chats L and R (TEMPLATES; no values filled)

## 1. Statement each chat writes at the end of its work (lock 8.5 rule 8)
- Model name and version, exactly as the chat gives them: `<fill>`
- Date: `<fill>`
- Files given to the chat (names): `<fill>`
- Files the chat opened (names; Vendure files as paths relative to the checkout): `<fill>`
- It has not seen any ImpactGraph output for Vendure, and (for L and for R pass 1) no exploratory label set or result; for R pass 3 "before the analyzer paths it was given": `<fill: yes or no, with what it saw if no>`
- Anything it wants to report about doubts or limits: `<fill>`

The coordinating session records the statement **as stated and unverified**, because it cannot be checked from the files. A missing statement stops the role (S3).

## 2. Role record of a chat (lock 8.5, closing U3a for a run held under A1)
| Field | Value |
|---|---|
| Role (L, R pass 1, R pass 2, R pass 3) | `<fill>` |
| Record name (owner, row eo) | `G1b-L-gate` for L, `G1b-R-gate` for R |
| Chat identifier or conversation reference as the owner has it | `<fill>` |
| Model and provider as configured by the owner | `<fill>` |
| Model as the chat states it | `<fill>` |
| Started new for the gate run (yes or no) | `<fill>` |
| Was it ever used for exploratory labels, exploratory results, analyzer output or analysis of them (must be no) | `<fill>` |
| Conflict check against the matrix of 8.3 (not the analyzer author, not the other role, not the coordinating session) | `<fill>` |
| Chat started as projectless, folder it ran in (must be its own empty output folder, not the ImpactGraph repository) | `<fill>` |
| Provider terms | not checked (row em); `<fill if the owner reads them>` |

## 3. Input manifest of a pass (lock 8.5 rule 11)
For every file handed to the chat: relative name and SHA-256, written before the pass starts; for the Vendure checkout: the commit `13b5a596ca20c251c4e0005a091cc2d7354021e3` and the statement that it is read in place (form F1), no copy made. After the pass: the SHA-256 of each output file and of the manifest are recorded in a DECISIONS row **before the next pass starts**; an output file is not edited afterwards.

## 4. Check of each returned file before it is committed (proposed; the owner approves or changes it)
`labels.mjs validate` where it applies; `title-guard.mjs` (titles added); `overlap-scan.mjs` (lines of 30 or more characters shared with the checkout; any match is read by a person); a person reads the first rows. None of these is a certificate.
