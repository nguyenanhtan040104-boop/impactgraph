# U18 inventory of Vendure text and proposal for minimal sharing (draft for the owner's review, 2026-12-13)

**Update 2026-12-13 (DECISIONS row eh):** the owner chose M-c for the gate for now (no further checkout to chats L or R until the review is finished; afterwards M/F1), confirmed the repository is public, asked for a review by a person competent in licensing or law, and had `bench/g1b-discovery/local/` added to `.gitignore`. The pushed files and the history are untouched. The text below is the version written before that decision and is kept as it was.

Status: **proposal and inventory only. U18 is not decided.** No legal conclusion is drawn anywhere in this file, and nothing was copied, moved, deleted, shared or pushed to make it. Facts are what I read or counted on this machine today; where I could not check something it is written as "not checked". The owner decides who performs the licence review (U10, U18), what "distribution" covers, and what is done about the findings in section 5. This file contains paths, counts and hashes only; it quotes no Vendure source or test title (U10).

## 1. How the inventory was made, and what it cannot see

- **Corpus:** the tracked text files of the pinned clone `C:\Users\TAN\Downloads\g1b-env\vendure` (HEAD `13b5a596ca20c251c4e0005a091cc2d7354021e3`; 4,574 files, 190,521 distinct lines of 30 or more characters, 8,664 distinct test titles of 12 or more characters taken from `describe`, `it` and `test` string literals).
- **Targets:** all 341 tracked files of this repository; every file under the Vendure-related folders outside the repository (1,680 files, section 4); the 7 spec copies were also compared by hash with the pinned blobs.
- **Tool:** `bench/g1b-discovery/scripts/overlap-scan.mjs` (new, read-only, prints and writes counts and paths only; not covered by the selftest). My first runs wrote the matched titles into JSON files in the session scratchpad (Vendure text, outside the repository); I delete those files at the end of this step and the repository version does not write titles.
- **What a count means:** a "title match" is a title of 3 or more words and 15 or more characters found as exact text in the file; a "short match" is a shorter title or a one-word name (these are mostly method names, which are also used as `describe` titles). A match is a **candidate for a human look**: an ordinary phrase can match by chance (section 3 names three such cases I saw), and a match is not a finding about what the law requires.
- **Not found by this method:** paraphrase, titles in template literals or built from variables, lines shorter than 30 characters, code quoted in prose that I did not search by hand, binary files, and files over 8 MiB (the 60 `graph.json` files under `run1` and `run2`, 1,437 MiB each, were not scanned; section 4 says what they hold from a direct look at one).
- **Not checked at all:** the content of `g1b-env\cov` (5.1 GB, 1,991 JSON files; 400 of them were searched only for the word `sourcesContent`, which was absent), the `node_modules` and build outputs inside the clone, and any copy of Vendure text on machines or services I cannot see.

## 2. Licence sources in the pinned checkout (facts, no conclusion)

All paths are inside the pinned commit (dated 2026-12-05). SHA-256 values are of the blobs at that commit.

| Path | SHA-256 | What it is |
|---|---|---|
| `LICENSE.md` | `b78a9d11922dff7b00efee72d40381bc3765e220fd31c575e2d39ffd42883013` | Copyright line "Vendure GmbH". States two licences: GPL version 3 ("Vendure Community Edition") or the Vendure Commercial License (VCL, a separate written agreement). Says the default without such an agreement is GPLv3. Points to `license/license-faq.md` and `license/gpl-3.0.txt`, and to an additional permission under GPL section 7 in `plugin-exception.txt`. |
| `license/gpl-3.0.txt` | `8ceb4b9ee5adedde47b31e975c1d90c73ad27b6b165a1dcd80c7c545eb65b903` | The GPL v3 text. |
| `license/plugin-exception.txt` | `641f6b0631fd38a2ac8fe4d785475fe8483935c3c769ac6312c54b9157ba5ef7` | Additional permission for "Plugins" distributed separately from the framework. It defines a Plugin as a module that uses the framework's APIs and contains no framework source; it says the GPL restrictions still apply in other respects. |
| `license/license-faq.md` | `6716f2487f1cfc1bf8311d9da9ab9cd8060ce3bb4e5299d99ef07a821cbaa79d` | The project's own FAQ on GPLv3. It says all files of the repository (TypeScript, CSS, HTML) that are not bundled third-party libraries are under GPLv3, that contributors keep copyright, and that for a specific case one should consult a copyright attorney; the project says it does not give legal advice. |
| `license/CLA.md` | `c175c0f86511de0993748aca203903110838c5479509fa3ab29aa1b0c098b775` | Contributor licence agreement (not read for this inventory). |

Other facts from the checkout: `packages/core/package.json` has `"license": "GPL-3.0-or-later"`; across all `package.json` files 18 carry that value and one (`packages/ui-devkit/scaffold/package.json`) carries `UNLICENSED`; no tracked file has an `SPDX-License` line, and no `.ts` file under `packages/` contains the phrase "GNU General Public License" (both searched with `git grep`; other file types were not searched for a header). The spec files named in this inventory live under `packages/core/e2e/` and are tracked files of that repository.

For comparison, facts about this repository: its `LICENSE` is Apache-2.0, `package.json` says `Apache-2.0`, `NOTICE` lists TypeScript and yaml and does not mention Vendure. The npm package lists `files`: `dist/src`, `schemas`, `LICENSE`, `NOTICE`; a local `npm pack --dry-run` lists 75 files, none outside those paths (the already published 0.1.1 was not downloaded or checked). How the two licences relate for the files in section 3 is exactly the question for the reviewer; I make no statement on it.

## 3. Inside this repository (tracked files)

**3.1 Files with test-title text.** 24 of 341 tracked files contain at least one title of 3 or more words. "Pushed" means the path exists on `origin/main` (commit `2a1a9283d9e1e5c3ad19f9b2bb31460aff3edc97`, confirmed with `git ls-remote origin main` today). Whether the GitHub repository is public was **not re-checked** in this session (`gh` is not installed); my earlier notes record it as public and the owner should confirm it in the GitHub settings.

| File | Title matches | Short matches | Pushed |
|---|---|---|---|
| `bench/g1b-discovery/env-record/full-e2e-log.txt` | 767 | 178 | yes |
| `bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md` | 12 | 25 | yes |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J2.json` | 9 | 2 | yes |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J1.json` | 8 | 4 | yes |
| `bench/g1b-discovery/env-record/stepmap-J1.json` | 8 | 4 | yes |
| `bench/g1b-discovery/env-record/stepmap-shopauth.json` | 8 | 2 | yes |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J3.json` | 5 | 3 | yes |
| `bench/g1b-discovery/env-record/stepmap-J3.json` | 5 | 2 | yes |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J4.json` | 3 | 1 | yes |
| `bench/g1b-discovery/env-record/stepmap-J4.json` | 3 | 1 | yes |
| `bench/g1b-discovery/ENVIRONMENT_RECORD_vendure.md` | 2 | 2 | yes |
| `bench/g1b-discovery/PROPOSAL_baseline_copy_P1_P7.md` | 2 | 4 | no |
| `bench/g1b-discovery/JOURNEY_OWNER_ANSWERS.md` | 1 | 20 | yes |
| `bench/g1b-discovery/env-record/predraw/must-reach-summary-J1.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw/must-reach-summary-J2.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw/must-reach-summary-J4.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw2/must-reach-summary-J1.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw2/must-reach-summary-J2.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw2/must-reach-summary-J4.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw3/must-reach-summary-J1.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw3/must-reach-summary-J2.json` | 1 | 0 | yes |
| `bench/g1b-discovery/env-record/predraw3/must-reach-summary-J4.json` | 1 | 0 | yes |
| `src/graph/journeys.ts` | 1 | 0 | yes |
| `src/ts/tests.ts` | 1 | 0 | yes |

Notes on the table:

- `full-e2e-log.txt` is the recorded output of the full core e2e run (commit `26c687e`, 2026-12-10); it lists test titles per spec file with timings.
- The `stepmap*.json` files (exploratory step maps, `env-record/` and `env-record/predraw2/`) key each step by `describe > describe > test` title paths; `must-reach-summary-J*.json` (nine files) each hold one title.
- `G1B_SCOPE_LOCK_vendure.md`, `ENVIRONMENT_RECORD_vendure.md` and `PROPOSAL_baseline_copy_P1_P7.md` mention titles in prose. `PROPOSAL_baseline_copy_P1_P7.md` is the only file of the 24 that is not on `origin/main`.
- Three of the 24 look like ordinary phrases and may be coincidence: `src/graph/journeys.ts` and `src/ts/tests.ts` (one title each, a three-word phrase that any code could contain) and `bench/g1b-discovery/JOURNEY_OWNER_ANSWERS.md` (one three-word phrase). I did not exclude them; the owner or reviewer can.
- The string "U10" first appears in the lock in commit `051fcf3` (2026-12-06, the commit that created the lock). The journey-owner answers were added on 2026-12-09 (`9649242`); the environment record, the step maps, the must-reach summaries and the full e2e log on 2026-12-10 (`68ce498`, `b8e46f9`, `26c687e`). When titles first entered the lock text itself was not checked. The owner decided U10 for source excerpts (no excerpts, hashes and identifiers only); whether test titles count as "source text" there is the owner's reading; the lock's own text on the step map says the full map "contains Vendure test-title text" and keeps it outside the repository.

**3.2 Files with short matches only.** 41 further tracked files match only short titles or one-word names (method and class names that are also `describe` titles, and some two-word phrases). I looked at the matched strings of the exploratory Codex label sheet, `CANDIDATES.md`, `G1B_SCOPE_LOCK_vendure.md`, `JOURNEY_OWNER_ANSWERS.md`, `ENVIRONMENT_RECORD_vendure.md` and `DECISIONS.md`: they were method names, class names or two-word phrases. The other files of this group I did not read string by string. Some of them (for example the G1a sample CSVs of mikro-orm) do not concern Vendure, so their matches are coincidences of common names. U10 allows symbol names, file names, line numbers, counts and hashes.

**3.3 Line matches.** Twelve tracked files share a line of 30 or more characters with the clone (`src/ts/edges.ts`, `src/git/diff.ts`, `src/graph/model.ts`, `src/report/output.ts`, `tools/demo.mjs`, `tsconfig.json`, `examples/shop/tsconfig.json`, `fixtures/*/tsconfig.json`, `.github/workflows/ci.yml`, `bench/scripts/g1a.mjs`, `bench/g1b-discovery/scripts/i3a-unresolved-investigation.mjs`). I looked at each matched line: all are one-line idioms (a `for` loop header, `mkdirSync(..., { recursive: true })`, a tsconfig option, a CI matrix line). None is Vendure-specific; I list them for completeness and make no claim about them.

**3.4 The ignore rules.** `.gitignore` ignores `bench/g1b-discovery/work/` and `bench/work/` and the `graph.json` of the G1a repositories. The lock (U10, section 11) names `bench/g1b-discovery/local/` as the git-ignored place for raw excerpts, but **no rule ignores `local/`** (`git check-ignore` returns nothing) and the folder does not exist. Nothing is exposed by this today; it would be if raw excerpts were written there.

## 4. Outside the tracked files

| Place | Contents | Vendure text? | Counts from the scan |
|---|---|---|---|
| `bench/g1b-discovery/work/vendure` (inside this repository folder, ignored) | A complete checkout at the pinned commit (origin `github.com/vendurehq/vendure`, partial clone filter `blob:none`); other ignored clones (`docmost`, `immich`, `rallly`, `realworld`) are not Vendure and not covered here. | The whole source | Not scanned (it is the corpus). This is the path given to the exploratory labeler chat (section 5). |
| `g1b-env\vendure` | Second full checkout at the same commit, with `node_modules`, builds and coverage output. Used for runs. | The whole source | The corpus. |
| `g1b-ai-stepmap\for-writer`, `baseline-request`, `p4-request` | The packets given to the AI chat of 2026-12-12: 7 spec files (`order`, `shop-order`, `order-promotion`, `shop-auth`, `payment-process`, `order-fulfillment`, `fulfillment-process`), each **byte-identical to the pinned blob** (hash-compared today), once in `for-writer` and `baseline-request` and, for two of them, again in `p4-request`; plus step definitions, instructions, the chat's outputs. | Yes, full spec files (about 425 KB per full set) | 22 of 32 files have title matches; 16 have line matches |
| `g1b-env\stepmap-worksheet` | `TEST_TITLES.txt` (describe and test titles of the 7 specs, 343 tests), the worksheet and an owner template. | Yes, the title list | 1 of 3 files, 322 title matches |
| `g1b-env\baseline-workspace` (+ `-attempt1-void`, `-attempt2-c7failed`, `-diff`, `-check`, `-preflight`) | The workspace copy for the baseline: 536 files on disk, of which 529 are byte copies of pinned files, 2 are the order-promotion and shop-auth specs with the AI-written tests inserted, 2 are SQLite artefacts and 3 are records (its manifest says 538 files; the difference of 2 was not investigated). | Yes (copied source plus AI-written test text) | not scanned file by file; hash-compared (529 identical, 2 differ) |
| `g1b-env\logs`, `cov2` to `cov6`, `hook-borrow-check`, `baseline-dryrun`, `baseline-workspace-preflight`, `baseline-dryrun-investigation` | E2E logs and run conversions that record test titles and function names with coverage ranges. | Test titles | titles in 5 of 6 log files (up to 767 per file); the large `run-*.json` conversions each hold up to 107 titles; counts per folder are in the table of section 8 |
| `g1b-env\run1`, `run2` | Analyzer outputs for 30 changes each. The one `graph.json` I opened has 36,448 `excerpt` fields (1,003,450 characters in total), which is source text by the lock's own wording (section 11: "evidence excerpts ... are treated as local"). | Source excerpts | Not scanned (files over 8 MiB); `report.json` and `report.html` not scanned for the same reason |
| `g1b-env\cov` | V8 coverage dumps (2,018 files, 5.1 GB). | Function names and ranges; I found no embedded source in the 400 files I searched | Not scanned |
| `g1b-env\records`, `labeling2`, `draws2`, `draws3`, `superseded`, `probe-hook` | Helper scripts, drafts of the DECISIONS rows, label drafts, draw files, a probe spec. | Title matches only in `records` (12 files, up to 9 titles each); `probe-hook` has 0 matches | see section 8 |
| `codex-g1b-labeling` | The exploratory labeling packet and the chat's output (570 rows). | No title match, no line match (rule 7 of its prompt: symbol names, files and line numbers only) | 0 of 7 files |
| `codex-g1a-review` | G1a review packet for **fp-ts and mikro-orm**, not Vendure. | Not applicable to this question (their licences were not checked) | 0 of 11 |

## 5. Who received Vendure text (from the records and the files; the chats' own statements are unverified)

"Received" below means the file or path was handed to the chat; it does not say what the chat opened or kept. An AI chat is a service run by its provider, so whatever it reads or is sent is processed there; the records contain no terms of any service and I did not look for them.

| Recipient | When, and the row that records it | What it was given | Output kept |
|---|---|---|---|
| Codex chat (GPT-6), exploratory labeler | 2026-12-11, rows bn to bp; the prompt file is in `codex-g1b-labeling` | Read access to the whole checkout at `bench/g1b-discovery/work/vendure` (pinned commit), the journeys, the change list and the blank sheet; the prompt forbids opening the rest of this repository | In the repository: `EXPLORATORY-labels-CODEX.csv` (identifiers only, 0 title matches) |
| Codex chat (`gpt-6.1-sol`), step-map writer | 2026-12-12, rows cf and cg | Packet `for-writer`: 7 full spec files, instructions, step definitions, an empty template | Map and report stay outside the repository; the repository has the identifier map and hashes |
| The same chat, baseline proposal | 2026-12-12, rows ci and cj | Packet `baseline-request`: the same 7 spec files and the request | `baseline-proposal.json` and `BASELINE_REPORT.md` outside; identifiers in `ai-baseline/` |
| The same chat, P4 test proposal | 2026-12-12, rows cz and da | Packet `p4-request`: 2 spec files (`order-promotion`, `shop-auth`) | `test-proposal.json` and `P4_REPORT.md` outside; the text of the proposed tests is in the two modified specs of the workspace copy |
| Coordinating Codex chat | 2026-12-13, row ed | The records of this repository (including the 24 files of section 3.1, which are tracked); what else it holds locally is not recorded | `ai-step-map/COMPLETENESS_REVIEW.md` (identifiers and hashes) |
| This session (analyzer author, Claude Code) | whole project | Read the clone, logs, packets and outputs on this machine to run and check the scripts, and read the files of section 3.1. What I read in this session is processed by the model service of this session; earlier sessions of mine were not re-checked for anything sent elsewhere | The repository files and records |
| The owner | whole project | All of it | |
| Owner-side reviewer ("non-independent project assistant", lock U3c) | 2026-12-09 | Design and analysis documents; which Vendure text it saw is not recorded | Not recorded |
| A person (step-map writer under S-B, or a journey owner) | not occurred | The title list `TEST_TITLES.txt` was prepared for such a person (rows bz, ca); the records show no hand-off of it, and the step-map writer became the AI chat (row cf). This is from the records, not verified beyond them | |
| GitHub (`origin`) | pushes up to `2a1a928` | The tracked files of section 3.1 that are on `origin/main`; 23 of the 24 are | |
| npm | 0.1.1 published | By the `files` list, only `dist/src`, `schemas`, `LICENSE`, `NOTICE` (not checked against the published tarball) | |

Not yet occurred and still to come under the lock: chats L and R of the gate (lock 8.5) will each need the pinned source.

## 6. What the remaining gate steps need, and the smallest form I can see

The lock fixes what each role may see (8.3, 8.5). Taking that as given, the question is only the **form** in which the pinned source reaches a role. I see three forms:

- **F1, pointer.** The chat is told the pinned commit and the paths and reads them in the read-only checkout that already exists (as the exploratory labeler did). This writes no new copy of Vendure text; the chat still reads it.
- **F2, fixed copy.** A byte copy of named files with a hash list, as for the step-map writer. This makes a new copy, outside the repository.
- **F3, identifiers only.** File paths, symbol names, line numbers, counts, hashes. No source or title text. Not enough for L or R to judge behaviour; enough for the later passes only where the lock says so.

| Step of the gate | What the role must read | Smallest form I see |
|---|---|---|
| Chat L, blind labels (8.5 rule 2, 8.3) | Pinned source and the e2e specs (8.3 lists both); journey definitions; the drawn change list as identifiers | F1 (the source cannot be replaced by identifiers); everything else F3 |
| Chat R, pass 1 (rule 4) | Pinned source; the 20 pairs as identifiers | F1 |
| Chat R, pass 2 (rule 5) | L's label output and mechanical evidence: identifiers, counts, hashes | F3 (L's rule 7 already forbids copying source) |
| Chat R, pass 3 (rule 6) | Analyzer evidence paths "without Vendure source text" | F3, plus F1 for R to verify dispatch hops in the source |
| Step-map review, baseline tests | Done (row ed and rows cj, dq); the spec copies exist | Nothing new is needed |
| Gate environment, coverage, analyzer | On the owner's machine, no recipient | No sharing; outputs stay outside the repository; identifiers and hashes inside |
| Any report or record committed to the repository | Identifiers, counts, hashes, line numbers | F3 only; the steps of section 3.1 show where this was not kept so far |

**Proposal M (minimal, for the owner to approve, change or reject):**

1. For the gate, give chats L and R **F1 only**: the commit and the path of the existing read-only checkout; no new copies, no title lists, no spec copies. Recorded in the manifest of each pass (lock 8.5 rule 11) as "pinned commit, paths read: as stated by the chat".
2. Everything committed to the repository from now on holds F3 content only. A small script check for new files (the helper `overlap-scan.mjs` already counts matches) would make that mechanical; I have **not** added such a check and it would need your approval.
3. The files of section 3.1 and the copies of section 4 are **left as they are** until you decide. Nothing in this proposal removes, rewrites or moves them.
4. Nothing is shared, pushed or published before the points in section 7 are decided.

Alternatives for point 1: **M-b**, F2 copies of the specific spec files the gate needs (hashed, outside the repository), if a chat cannot be given access to the checkout; **M-c**, wait for the licence review before any chat reads source for the gate (this stops G1b until a review exists).

## 7. What the owner has to decide (all open)

1. **Who performs the licence review** (U10, U18), and whether one is wanted at all for private reading by AI chats; the lock says a review precedes any "redistribution" and does not define it.
2. **What "distribution" covers**: (a) a public push of this repository, (b) a release of the npm package, (c) copies handed to AI chats, (d) a private worksheet shared with a person. `PROPOSAL_open_items.md` section 4 (options U18-a, U18-b) is the earlier version of this question.
3. **What to do about the pushed files of section 3.1** (23 files on `origin/main`): leave and disclose; stop adding such text from now on and replace titles by file and line in new records; or something stronger. Removing text from the current tree does not remove it from the history of `origin/main`; rewriting history or force-pushing would be outward and hard to reverse and I will not do it without a separate explicit instruction.
4. **Whether to add `bench/g1b-discovery/local/` to `.gitignore`** (one line; section 3.4).
5. **Whether to approve Proposal M** (or M-b, or M-c) for chats L and R.
6. **Confirm the GitHub repository's visibility** (not checked here).

## 8. Per-folder scan counts outside the repository

Files, size, files with title matches, most title matches in one file, files with line matches, files skipped (over 8 MiB or binary).

| Folder (under `Downloads`) | Files | MB | With title match | Max in one file | With line match | Skipped |
|---|---|---|---|---|---|---|
| `codex-g1a-review` | 11 | 0.3 | 0 | 0 | 0 | 0 |
| `codex-g1b-labeling` | 7 | 0.2 | 0 | 0 | 0 | 0 |
| `g1b-ai-stepmap` | 32 | 1.0 | 22 | 107 | 16 | 0 |
| `g1b-env/baseline-dryrun` | 903 | 2088.2 | 45 | 60 | 2 | 0 |
| `g1b-env/baseline-dryrun-investigation` | 57 | 1.4 | 10 | 2 | 0 | 0 |
| `g1b-env/baseline-workspace-preflight` | 23 | 0.1 | 9 | 111 | 4 | 0 |
| `g1b-env/cov2` | 23 | 25.3 | 10 | 107 | 0 | 0 |
| `g1b-env/cov3`, `cov4`, `cov5` | 35 each | 28.8 each | 15 each | 107 | 0 | 0 |
| `g1b-env/cov6` | 23 | 0.5 | 3 | 1 | 0 | 0 |
| `g1b-env/draws2`, `draws3`, `labeling2`, `probe-hook`, `superseded` | 25, 19, 10, 3, 29 | under 1 | 0 | 0 | 0 | 0 |
| `g1b-env/hook-borrow-check` | 106 | 41.9 | 20 | 107 | 0 | 0 |
| `g1b-env/logs` | 6 | 0.2 | 5 | 767 | 0 | 0 |
| `g1b-env/records` | 44 | 0.1 | 12 | 9 | 0 | 1 |
| `g1b-env/run1`, `run2` | 122 each | 1439.5 each | 0 | 0 | 0 | 30 each (the `graph.json` files) |
| `g1b-env/stepmap-worksheet` | 3 | 0.0 | 1 | 322 | 0 | 0 |

## 9. What was not done

No file outside this repository was changed; nothing was copied, moved, deleted, uploaded or pushed; no gate step, draw, dry run or analyzer run happened; the lock stays DRAFT and U18 stays open. The only repository changes of this step are this file, the helper `scripts/overlap-scan.mjs`, a DECISIONS row and the status line of the readiness table.
