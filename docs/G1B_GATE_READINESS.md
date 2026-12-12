# G1b gate readiness (draft, 2026-12-12)

The Vendure scope lock remains DRAFT. Exploratory runs 1 and 2, their AI labels, and their analyzer outputs are not gate evidence. Amendment A1 approves a two-chat AI labeling and review method only; it does not ratify the rest of the lock, thresholds, a draw, or an analyzer run.

## Decisions and evidence required before a gate draw

| Item | Current position | Required record |
|---|---|---|
| Step map | The owner chose the AI exception of lock 5.2b after S-B: a new chat with a different configured model will select one test per step. This is not a human or an S-B person. | Blind input manifest, completed 19-step map, statement, exact-title check and SHA-256 before coverage. The run must explicitly declare the 5.2b exception and disclose its weaker independence. |
| Baseline tests | The exploratory choices were made by the analyzer author. | Select and approve one read-only baseline test per spec before coverage. A blind step-map writer could also propose these after inspecting the pinned test bodies, but the owner must approve. |
| Environment / S5 | O2 is written for review: build for coverage, delete only `packages/core/dist`, then rerun S5, C1 and S4 before analysis. | A gate environment record with exact commands, inputs, output hashes, and the three check results. No gate environment step has been authorized. |
| Recollection after deletion | No recovery rule. | Prefer a new run directory and complete repeated coverage collection; preserve and report the failed attempt. Do not combine coverage from different attempts. |
| Source-map unmapped share `u` | The exploratory 2% cap does not apply to the gate. | Decide a cap or none under 6.6 after the gate dry run and before the must-reach draw; record the observed `u` and rationale. I3a and I3b remain mandatory. |
| Seeds and sampling | Must-reach 20261210 and change draw 20261211 are reserved and unused. The 20-pair review seed, sampling frame and algorithm, and I3a/I3b seeds are unset. | Register the missing values and sampling algorithms before the relevant draws. A simple review frame is every unique labeled pair, sorted by change ID and step ID, with a deterministic seeded shuffle; no label-based stratification. |
| Roles under A1 | L and R must be separate new AI chats with no prior Vendure output or exploratory label exposure. | Record chat identifiers, input manifests, statements and hashes in the sequence of lock 8.5. This does not satisfy the original two-person requirement and is not human review. |
| U18 / source distribution | Vendure source excerpts must stay out of the repository. The boundary for sharing the test-title worksheet privately is unresolved. | Decide the handoff format and obtain a competent license review before distributing copied Vendure text; the step-map writer can instead read titles in the pinned source directly. |
| Thresholds | The owner approved keeping the written G1a and G1b thresholds unchanged on 2026-12-12, after seeing exploratory results (DECISIONS row ce). This does not satisfy the original before-measurement timing requirement retrospectively. | Keep the original values and disclose the late approval in any gate report; do not reinterpret past runs as prospectively ratified. |
| Scope lock and authorization | DRAFT; no gate draw or run. | Owner approves a complete fixed version and separately authorizes the draw and later analyzer execution. The draw record must say it uses A1, identify L and R, list seeds and sample sizes, and reference committed hashes. |

The current plan cannot be called a completed gate without the step map and the owner records above. If the AI writer cannot produce a usable map, the honest terminal status is **G1b not evaluated as a gate**; the exploratory results remain publishable only with their stated limits.
