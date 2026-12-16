# G2 Developer Usefulness Protocol (DRAFT — NOT RUN)

**Status:** DRAFT for owner approval. **Not run.** No human participant has completed G2, and **no simulated or AI participant may be substituted** for the external developers required by `docs/IMPLEMENTATION_PLAN.md` section 4.3.

**Scope note & required owner amendment:** `docs/IMPLEMENTATION_PLAN.md` section 4.3 specifies "6 labeled changes from G1b" for G2-2. Because the G1b `run-2` attempt on Vendure stopped at S10 (`bench/g1b-discovery/GATE_RUN2_FINAL_REPORT.md`) and owner policy U18 (`docs/DECISIONS.md` row `em`) restricts sharing Vendure materials externally, using a non-Vendure change set for G2-2 requires an explicit owner amendment recorded in `docs/DECISIONS.md` before recruiting participants. Vendure materials are excluded from participant packets unless the owner explicitly authorizes them under U18.

---

## 1. Participants and Ethics

- **Count:** At least 3 developers who are **not** the author (signals only, not statistical proof, per `IMPLEMENTATION_PLAN.md` §4.3).
- **Eligibility:** Comfortable reading TypeScript and Git diffs; have not seen ImpactGraph's internal codebase or G2-2 ground-truth labels.
- **Consent & privacy:** Participants give informed consent for timing, screen/note observation, and anonymized verbatim quotes in the G2 report; no personal attribution without explicit opt-in.

---

## 2. Task G2-1 — Journey Authoring (<= 30 minutes)

- **Input:** Only `README.md` (and `impactgraph --help` / `journey validate` error messages) plus an application the participant knows. No verbal walkthrough beforehand.
- **Goal:** Write a journey file under `.impactgraph/journeys/` with at least 3 resolved steps and validate it via `impactgraph journey validate`.
- **Intervention definition:** Anything beyond pointing the participant to a section of `README.md` counts as 1 intervention. Every intervention is logged verbatim with a timestamp.
- **Pass rule (from `IMPLEMENTATION_PLAN.md` §4.3):** At least 2 of 3 participants produce a valid file with >= 3 resolved steps in <= 30 minutes and <= 2 interventions.

---

## 3. Task G2-2 — Change Impact Identification (6 Labeled Changes)

### 3.1 Proposed 6-Change Set (Pending Owner Amendment)

- **3 changes from `examples/shop`** (clearly tagged `author-labeled, not independent`).
- **3 changes from one small, permissively licensed (MIT or Apache-2.0) open-source TypeScript application** (not Vendure), pre-labeled using the two-pass G1b protocol and hashed in the repository **before** any participant session begins.
- **Difficulty mix (2 + 2 + 2):**
  - 2 changes straightforward from the diff alone (1 shop, 1 OSS).
  - 2 changes requiring cross-file call-chain reasoning (1 shop, 1 OSS).
  - 2 changes touching a static-analysis boundary (e.g., DI/ORM/dynamic dispatch) where ImpactGraph reports `potential` or `no-evidence` with downstream unresolved sites (1 shop, 1 OSS).

### 3.2 Counterbalanced Assignment (3 Participants, 2 Conditions)

Group the 6 changes into 3 difficulty-matched pairs `A = (C1, C2)`, `B = (C3, C4)`, `C = (C5, C6)` (each pair has 1 shop + 1 OSS change). Each participant evaluates 3 changes **Diff-only (D)** and 3 changes **Diff + ImpactGraph Report (R)**:

| Participant | Diff-only (D) | Diff + Report (R) |
|---|---|---|
| P1 | C1, C3, C5 | C2, C4, C6 |
| P2 | C2, C4, C5 | C1, C3, C6 |
| P3 | C1, C4, C6 | C2, C3, C5 |

- Every change is seen under both `D` and `R` across the 3 participants.
- Presentation order within each condition is fixed by a pre-registered seed recorded in `docs/DECISIONS.md` before the first session.
- **Honest limit:** With 3 participants, order and difficulty cannot be fully balanced; results are reported as qualitative/directional signals only.

### 3.3 Blinding and Scoring Rubric (Frozen Before Session 1)

- **Blinding:** Participants know which condition they are in; **scorers are blinded** by stripping condition labels (`D`/`R`) from answer sheets before scoring against the frozen ground-truth hash. Participants are not told about expected FN boundaries beforehand.
- **Step matching:** A named `(journey, step)` is correct iff it is in the pre-registered impacted set for that change. No partial credit for neighbouring steps.
- **Primary per-change accuracy metric:** F1 score (also reporting precision and recall separately). Must be locked in `DECISIONS.md` before Session 1.
- **Timing:** Wall-clock seconds per change recorded from prompt reveal to final submitted step list.
- **Pass rule (from `IMPLEMENTATION_PLAN.md` §4.3):** Accuracy with the report is at least 20 percentage points above diff-only, **or** equal accuracy with a lower median time.

---

## 4. Task G2-3 — Exit Questions (Verbatim)

Ask both questions immediately after G2-2 and record answers verbatim:
1. *"Would you run this on your next pull request?"*
2. *"What did it tell you that the diff did not?"*

Pre-registered scoring definitions:
- **Unprompted yes:** Clear affirmative ("yes", "definitely", "I would") without leading follow-up. Conditional answers ("only if it supported X") are recorded as conditional, not unprompted yes.
- **Only restates the diff:** Any answer stating the report added no information beyond reading the diff triggers mandatory owner review before continuing (`IMPLEMENTATION_PLAN.md` §4.3).
- **Pass rule:** At least 2 of 3 answer yes unprompted and zero unresolved "only restates the diff" triggers.

---

## 5. Pre-Run Checklist (Owner Sign-Off Required)

1. Owner approves this draft and records the G2-2 change-set amendment in `docs/DECISIONS.md`.
2. Select and pre-label the MIT/Apache OSS app (3 changes) + `examples/shop` (3 changes); commit frozen labels and SHA-256 hash before Session 1.
3. Register the presentation-order seed in `docs/DECISIONS.md`.
4. Recruit >= 3 external developers and record verbatim logs in `docs/gates/G2_REPORT.md` (pass or fail — failure is publishable per `IMPLEMENTATION_PLAN.md` §3.4).
