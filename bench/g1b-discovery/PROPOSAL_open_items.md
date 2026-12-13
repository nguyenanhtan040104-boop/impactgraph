# Options for the remaining G1b OPEN items (DRAFT, prepared for the owner's review; nothing is decided)

Status: options written by the analyzer author on 2026-12-12 after the owner's instruction to prepare them. Nothing here changes the lock, any threshold or any seed. No coverage, no analyzer run, no draw. Items are those of the OPEN row in lock 13.2 (DECISIONS row bx) that are not settled by rows bz and ca: baseline tests, the cap on `u`, the seed of the 20-pair review sample, U18, and two items that came up while writing 3.3a (coverage collected again after `dist` is deleted; the environment record template). Thresholds are deliberately not prepared: they stay as adopted from the plan until the owner ratifies them, and I do not propose changes to them.

## 1. Baseline tests (lock 6.4a, U24, U24a)

Fixed already (accepted 2026-12-10): the excluded set is the boot entry plus the delta of one named read-only baseline test with no step logic; the baseline test of each spec is named before measuring and the owner approves it. U24a: a spec with no read-only test (`order-promotion`) may borrow the baseline from another spec (`baselineFrom`), or the owner may require a read-only test added to a copy of the spec outside the Vendure tree.

Open: who proposes the test for each spec, and whether the exploratory choices are reused.

| Option | Meaning | Note |
|---|---|---|
| B1 | The step-map writer (5.2a) also names the baseline test of each spec from the same neutral list, before coverage. | Same blindness as the step map. The writer would need a short definition of "read-only, no step logic" that can be judged from a title. The title alone may not show whether the body calls a step entrypoint; this cannot be checked without running or reading the test body. |
| B2 | The analyzer author proposes, the owner approves (as U24 already says). | Nothing new to write. The exploratory choices were made by me and approved by nobody beyond the acceptance of U24; they are not independent. |
| B3 | Reuse the exploratory baseline choices unchanged. | Cheapest; I do not recommend it as a default, because the choices were made while the data was being looked at. |

For `order-promotion`: the two routes of U24a stay as written; which one is used is for the owner.

## 2. Cap on the unmapped share `u` (lock 6.6)

Fixed already: 6.6 says the 2% cap of row ac was decided for the exploratory runs only; for a gate run the owner sets a numeric cap (or none) after seeing that run's own measurements and records it before the must-reach draw. I3a and I3b are unchanged.

Exploratory facts, for reference only: `u` was 0 in 17 of 19 steps, maximum 0.59% (J4-S1 and J4-S4); the cap was not reached.

| Option | Meaning | Note |
|---|---|---|
| P1 | Register the cap (a value, or "none, rely on I3b") before gate coverage is collected. | The value cannot depend on gate data, so it cannot be set to just pass. It rests on the exploratory data only. This departs from 6.6 as written ("after seeing that run's own measurements"), so it needs the owner to change that sentence. |
| P2 | As 6.6 now says: look at the gate-run `u` per step, then register the cap before the draw. | Follows the lock. The value is chosen after seeing `u`, so the reason must be written in the same record, and "none" stays a valid answer. |
| P3 | No numeric cap; the gate rule is I3b only (every unmapped in-scope function written in `src` is classified; files with one are excluded from must-reach and the unrelated pool). | Consistent with option C of 6.6. Reports `u` per step next to G1b-1 with the worst-case bound. |

## 3. Seed of the 20-pair review sample (lock 8.1, 8.2, 8.5, S10)

Correction (2026-12-12, DECISIONS row cc): the first version of this section wrote that a gate run needs new seeds and wrongly applied it to the two reserved gate draws. The lock (8.4, "Contamination"; "Seeds"; U21) says the opposite for them: they were not used in exploratory mode, so they stay valid.

Three kinds of seed, kept apart (reserved gate draws, which take two rows; exploratory draws; the review sample):

| Kind | Value | State |
|---|---|---|
| Gate must-reach draw | 20261210 (U7) | Reserved and registered for the gate; not used in exploratory mode. Not a value to choose again. |
| Gate labeled-change draw | 20261211 (U7) | Same. |
| Exploratory draws | 20270101 (must-reach), 20270102 (changes) (U21) | Registered 2026-12-10, used in exploratory mode only; burned for the gate (8.4). |
| Seed of the 20-pair review sample | none | The only seed of this item that is not registered. The lock says only "seed fixed before review" (8.1, 8.2, 8.5). |

Whether the review-sample seed must differ from 20261210 and 20261211 is a choice for the owner, not something the lock says. Reusing a reserved value for a different purpose would make that draw share a seed with another one; a separate value avoids that. This is written as an option and not as a rule.

Not in the owner's list but seen while correcting this: the lock also says "seed fixed before running" for the I3a sample of 30 functions (I3) and a seeded sample of 100 for I3b when more than 200 functions are unmapped (6.6, option C). I found no gate value registered for either; the exploratory I3a runs used seed 7, a dry-run seed that is not a gate seed (6.3a). Whether these two are registered with the others is for the owner.

Fixed already for the sample itself: the second reviewer reviews a seeded sample of 20 labeled pairs; more than 2 disagreements (unsure counts) is S10.

Open: the seed value, the sampling frame and the algorithm. No script exists for this sample (`draw.mjs` handles the must-reach and change draws only).

| Question | Options |
|---|---|
| Sampling frame | F1: all labeled (change, step) pairs. F2: stratified by label (impacted and not-impacted) so that both kinds are in the 20. The lock says only "20 labeled pairs". |
| Algorithm | The same ordinal sort and seeded shuffle as 7.2, applied to the frame sorted by (change id, step id). Written down and hashed before use. |
| Seed value | One value for this sample, chosen and registered by the owner before labeling starts. Whether it may equal a reserved gate seed is the owner's choice (see the table above). I do not propose a value. |
| When drawn | After the label freeze (the frame is the labeled pairs), with the seed registered before the labels exist. |

## 4. U18 (lock 13.2, U10): license review and what "distribution" covers

I give no legal assessment. Facts from the lock: U10 keeps Vendure source text out of the repository and says a license review (GPLv3, as written in the lock) precedes any redistribution. What is not defined: who performs the review, and what counts as distribution.

New point from S-B: the neutral list of test titles (343 titles from seven spec files, outside the repository) would be given to another person. Options for the definition and the handling:

| Option | Meaning |
|---|---|
| U18-a | "Distribution" means publishing text from the Vendure source (a push of this repository or release of an artifact). Giving a person the pinned commit and the file paths to read themselves is not distribution by us. The writer receives file paths and line numbers plus the template, and reads the titles from the pinned source themselves. |
| U18-b | "Distribution" also covers copies of Vendure text that we make for reviewers, including the title list. The review is then needed before the list is shared. |
| Who reviews | Not for me to say. The owner decides who is competent and whether a review is needed for a private worksheet. |

## 5. Coverage collected again after `dist` is deleted (lock 3.3a)

**Decided 2026-12-13: R1 (owner; DECISIONS row ea; written in lock 3.3b).**

3.3a deletes `dist` after coverage and before the analyzer. If step 6 fails for an environment reason and the fix needs a rebuild, coverage would have to be collected again.

| Option | Meaning | Note |
|---|---|---|
| R1 | Never in the same run directory. A new run directory, full rebuild, all gate coverage collected again, new record; the failed attempt is kept and reported. | Clean and expensive. |
| R2 | Allowed only before the analyzer's first output exists: rebuild, repeat steps 2 to 6 of 3.3a in full, record the reason and both attempts. | Consistent with S6, which forbids changes after the first analyzer output. |
| R3 | Allowed for the failed step only. | I do not recommend it: a partial re-collection mixes states. |

## 6. Environment record template for a gate run (lock 3.3a)

**Written 2026-12-13 as `TEMPLATE_gate_environment_record.json` and `.md` (row ea); fields added to the list below are marked there. Approved by the owner on 2026-12-13 with the added fields kept (row eb); `stepMap.reviewer` stays undecided.**

Fields proposed, for the owner to accept or change; the file is not created: Vendure commit; `core.autocrlf`; Bun version; Node version; OS; `bun install --frozen-lockfile` exit code, duration and package count; hashes of `bun.lock`, `bunfig.toml`, `package.json` before and after; packages built and commands; hash of the file tree of `packages/core/src` (before coverage, and after the delete); verification run result (131 spec files; pass, skip, fail lists; failed specs excluded from ground truth with reasons); signed step map (writer's name, date, hash, statement of what the writer has seen); baseline tests named and approved; I3a seed and result; I3b classification and `u` per step; the cap (if any) and the date it was registered; coverage output hashes; `dist` listing deleted and time; S5, C1 and S4 outputs and hashes; analyzer version and hash; seeds registered with dates (must-reach, change draw, review sample).

## Not prepared on purpose

Thresholds (all of them). The exploratory results are not used here to argue for any value.
