# Proposed amendment of U18: owner proceeds without a licensing reviewer (draft for the owner's approval; not applied)

**Approved and applied by the owner on 2026-12-13 (DECISIONS row em).** The owner's final choices differ from the defaults below in these points: U18 is removed from the list of gate blockers but keeps the status "legal position unverified" (it is not "closed"); the M-c hold ends for F1 only; the four triggers are kept; the unpushed file with titles is changed to file and line before the next push; a literal title check for new or changed files was added (`scripts/title-guard.mjs`, not a certificate); the providers' terms are recorded as not checked; Vendure GmbH is not contacted; every gate report states the exception and that the review was by AI. The text below is the draft as it was shown to the owner and is kept as history; the applied wording is in lock U18 and row em.

Status 2026-12-13: **the draft as shown before approval. Nothing in the lock, the readiness table or the decision log has been changed by this file.** The owner said they will not hire a reviewer and will proceed on their own ("tự túc"). The independent AI responses (DECISIONS rows ei and ek) both say that this can change the project's workflow gate and cannot be written as legal clearance. This draft is worded to say exactly that. Every item marked **[owner]** is the owner's choice; I have put a default that follows what the owner has already decided, and the owner can change any of it.

This is not legal advice and says nothing about whether any file breaches a licence. The preparer is an AI.

## 1. What the amendment would say (text for the lock, 13.2, row U18)

> **U18, status 2026-12-13 (owner decision, DECISIONS row `<next id>`).** Closed as a **project policy under owner-accepted risk**, not as a licensing review. (a) **No person competent in copyright or software licensing has reviewed** the 24 files with matching titles, the copies given to AI chats, the raw analyzer outputs or the reach of "distribution". (b) What exists instead is an **AI-assisted internal risk review**: the inventory (`PROPOSAL_U18_inventory_and_minimal_sharing.md`, row eg), an independent AI read-only review (row ei) and an AI response to a briefing package (row ek; package manifest `u18-consultant-package/PACKAGE_MANIFEST.md`). None is a lawyer's opinion or a finding of compliance or infringement. (c) **Legal compliance is unverified.** The owner accepts the risk of that, as the owner, for this project. (d) Jurisdiction is **not resolved**; the owner has stated to an AI session that they live in Viet Nam and publish worldwide, and no analysis of any law was made. (e) The policy below applies from the date of the decision row and is not retroactive: it records no finding about files already public.
>
> **Policy.** (1) *Gate chats L and R* read the pinned Vendure commit in the existing read-only checkout (form F1: a pointer; no packet, no spec copy, no title list). The recipients' provider terms have not been reviewed (the owner accepts this); each pass manifest (8.5 rule 11) names the chat and the provider as stated by the chat. (2) *New committed or pushed artifacts* hold only paths, symbol names, line numbers, counts and hashes; no Vendure test title, source line, log line or excerpt. (3) *Files already public* (the 23 pushed paths and all history) and the one unpushed file with titles are **left as they are**; nothing is deleted, rewritten or force-pushed under this policy. (4) *Local material* (checkouts, workspace copies, logs, coverage, raw `graph.json`) stays outside the repository and is not shared; sharing any of it later is a new decision. (5) *Stated triggers to look again:* [owner] a notice or request from Vendure GmbH, GitHub or any other party; any plan to publish gate results, a new release or a public announcement; any wish to share local material; any change in the law or terms the owner learns of. (6) *The M-c hold of row eh ends* on the date of the decision row, for form F1 only; it does not allow any other form of sharing.
>
> **What this does not do.** It does not say the files are licensed, fair, or permitted. It does not satisfy the lock's earlier requirement of a person competent in licensing or law; it replaces that requirement for this project by the owner's decision, and says so in every report that relies on it.

## 2. Wording every gate report would carry [owner]

"Chats L and R read the pinned Vendure checkout under the owner's risk-accepted policy (DECISIONS row `<id>`, lock U18). No person competent in licensing or law has reviewed this project's use of Vendure material; legal compliance is unverified; the review behind the policy was done by AI."

## 3. Choices that are the owner's [owner]

| # | Choice | Default in this draft |
|---|---|---|
| 1 | Is U18 "closed under owner-accepted risk" or left "open, policy in force"? | **Closed under owner-accepted risk** (as the owner's "tự túc" suggests); I would not call it "reviewed". |
| 2 | Triggers to look again (policy item 5). | The four listed; the owner may add or remove. In particular the owner may or may not want "any plan to promote the project" as a trigger. |
| 3 | The one unpushed file with titles (`bench/g1b-discovery/PROPOSAL_baseline_copy_P1_P7.md`, 2 titles). | Not pushed until its titles are replaced by file and line; replacing is a small edit I would make only when told. |
| 4 | A mechanical check that new files hold no Vendure title (the helper `scripts/overlap-scan.mjs` already counts). | Not added; it would be a new script needing the owner's approval, and it finds only literal matches. |
| 5 | Provider terms for chats L and R. | Not reviewed; accepted as stated in section 1. The owner may want to read the terms of the service used before starting L and R. |
| 6 | Whether to contact Vendure GmbH. | Not decided and not part of this amendment. |

## 4. What I would change if the owner approves (nothing yet)

1. Lock 13.2, row U18: replace the status sentence of 2026-12-13 (row eh) by the text of section 1, keeping the earlier sentence in git history.
2. `docs/G1B_GATE_READINESS.md`, row U18: the same status in short form, and the step map and baseline rows unchanged.
3. `docs/DECISIONS.md`: one new row recording the owner's decision, the six choices of section 3 as the owner states them, hashes of the changed files, and "no reviewer named; legal compliance unverified".
4. Commit locally; no push; no chat L or R opened; no gate step run.

## 5. Facts the owner should have in view before approving (from the records; not a legal assessment)

- 24 tracked files hold exact Vendure test titles; 23 are public; 756 of the 833 matches are one log. Three of the 24 may be ordinary phrases (rows eg, ej).
- Full copies of seven Vendure spec files were given to AI chat services; their providers' terms are not recorded in the project.
- The published npm `impactgraph@0.1.1` is reported by another AI session to hold no Vendure material; I did not check it myself.
- The repository is public and carries the owner's GitHub identity as author of all commits; the owner is the person who bears the decision.
- The independent AI reviews both advise keeping the public files unchanged until a qualified person advises, and both say they cannot be that person. This draft goes the other way only because the owner chose to proceed without one, and it records that as the owner's choice.
