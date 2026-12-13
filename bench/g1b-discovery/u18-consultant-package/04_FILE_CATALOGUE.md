# 04. Catalogue of the 24 files (identifiers and hashes only; contains no Vendure text)

Status: prepared 2026-12-13, **not sent to anyone**. Counts come from a literal-match scan (see 01_FACTS section 8 for what it cannot see). A "match" is a test title of 3 or more words and 15 or more characters, taken from the `describe`, `it` and `test` string literals of the Vendure spec files at the pinned commit, found as exact text in the file. The matched texts are in `03_matched_passages_CONTROLLED.csv`, not here.

Columns: matches in the current working copy; number of distinct versions of the file on `origin/main` that contain at least one match (all 126 commits scanned); first commit that added the file on `origin/main` (short hash, commit date; the commit date is not the date of the push, which was not recorded); most recent commit on `origin/main` that touched it (short hash, date); SHA-256 of the working copy today.

| File (in the ImpactGraph repository) | Matches now | Versions on origin/main with a match | First commit on origin/main | Latest commit touching it | SHA-256 of working copy |
|---|---|---|---|---|---|
| `bench/g1b-discovery/env-record/full-e2e-log.txt` | 756 | 1 | 26c687e (2026-12-10) | 26c687e 2026-12-10 | `679eeb03739f7267a8a5788fa4ae413c8715d8d6c6dbfc3f2c0842c9d1818b2d` |
| `bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md` | 12 | 28 | 051fcf3 (2026-12-06) | 2a1a928 2026-12-12 | `3639e03c85b7687757e0aad3fdfe8fd1ab3b647f4afc9b78d77604682f7c2d2a` |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J2.json` | 9 | 1 | 1d08039 (2026-12-10) | 1d08039 2026-12-10 | `2717e44cd27001f1b7640317b16d2331c2f55375fcc55a81dec8c02017dfa1e7` |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J1.json` | 8 | 1 | 1d08039 (2026-12-10) | 1d08039 2026-12-10 | `defac95df21fc697bb52a8586c9bb99e6de5dea568c8127a6241601cb3ee7d7d` |
| `bench/g1b-discovery/env-record/stepmap-J1.json` | 8 | 1 | 26c687e (2026-12-10) | 26c687e 2026-12-10 | `8a58026dbf133cf97d8e303aec063e94fe3e67294a2554ae8bf2a4aa1c03a349` |
| `bench/g1b-discovery/env-record/stepmap-shopauth.json` | 8 | 1 | 68ce498 (2026-12-10) | 68ce498 2026-12-10 | `8569585bc18da924609306a9460f82b41f0a5553e226679f913b149c23c99a0b` |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J3.json` | 5 | 1 | 1d08039 (2026-12-10) | 1d08039 2026-12-10 | `32d1b2303720b661acea454ea0783f7c723dc21d77cc7af8026f89d6d0d4018d` |
| `bench/g1b-discovery/env-record/stepmap-J3.json` | 5 | 1 | 26c687e (2026-12-10) | 26c687e 2026-12-10 | `74f0bdbcecfecf0ef28f0dfac076cecf2913f5ff9a95b4c104eb9d5612827546` |
| `bench/g1b-discovery/env-record/predraw2/stepmap2-J4.json` | 3 | 1 | 1d08039 (2026-12-10) | 1d08039 2026-12-10 | `b566014aa6e8498077b5b566d32decbff4a5c1b894ecaa1fb3cff00bbb1c97d8` |
| `bench/g1b-discovery/env-record/stepmap-J4.json` | 3 | 1 | 26c687e (2026-12-10) | 26c687e 2026-12-10 | `9ffd93ea63a1bb7550344c996d78061c2d83857850b0598a3a1de204a23683a7` |
| `bench/g1b-discovery/ENVIRONMENT_RECORD_vendure.md` | 2 | 12 | 68ce498 (2026-12-10) | 66f2fba 2026-12-10 | `a55982ff307e9084a859feea39eb8f32d3e21fdfdaf2ad215f912766c96e1d20` |
| `bench/g1b-discovery/PROPOSAL_baseline_copy_P1_P7.md` | 2 | not pushed | - | - | `1a7f1ecb7541791236055850452fa7064f8d9f7081611a56e0839afa45f22e47` |
| `bench/g1b-discovery/JOURNEY_OWNER_ANSWERS.md` | 1 | 4 | 9649242 (2026-12-09) | d732cc5 2026-12-09 | `027369c83cb9d32fe015a9a2513de4be67091cc11667db4593540ac504ed3d4a` |
| `bench/g1b-discovery/env-record/predraw/must-reach-summary-J1.json` | 1 | 1 | b8e46f9 (2026-12-10) | b8e46f9 2026-12-10 | `3feed3ab1ea3b9bd06f35618f1fb828dffbbfca77a3ef30671cb5045b31cc5bd` |
| `bench/g1b-discovery/env-record/predraw/must-reach-summary-J2.json` | 1 | 1 | b8e46f9 (2026-12-10) | b8e46f9 2026-12-10 | `860b4451ea02635f025681df8d1b4ddba21fcabaa39c8b8497398b569b1e29c3` |
| `bench/g1b-discovery/env-record/predraw/must-reach-summary-J4.json` | 1 | 1 | b8e46f9 (2026-12-10) | b8e46f9 2026-12-10 | `68fb429602e2f0b5617b64993e3dbb59626b164189490c085087a104ef5dea8b` |
| `bench/g1b-discovery/env-record/predraw2/must-reach-summary-J1.json` | 1 | 1 | 1d08039 (2026-12-10) | 1d08039 2026-12-10 | `fa519ee2c590e298d64390a2e391f1691f80841a5e42f79e7d372f5cbe9107f9` |
| `bench/g1b-discovery/env-record/predraw2/must-reach-summary-J2.json` | 1 | 1 | 1d08039 (2026-12-10) | 1d08039 2026-12-10 | `5da14d0282ab5c04f83bd3118623cdea34fb673a9a2f442c5f485f401b6c51a4` |
| `bench/g1b-discovery/env-record/predraw2/must-reach-summary-J4.json` | 1 | 1 | 1d08039 (2026-12-10) | 1d08039 2026-12-10 | `8f11e0cade790a3a54312797d250f8f43710f5d50800cca82e97fcb1b2b546c2` |
| `bench/g1b-discovery/env-record/predraw3/must-reach-summary-J1.json` | 1 | 1 | 06c2a23 (2026-12-10) | 06c2a23 2026-12-10 | `b4ab25684f0333f361b65ae800b2e8d751ef8c237970ca28b57825d756c44df7` |
| `bench/g1b-discovery/env-record/predraw3/must-reach-summary-J2.json` | 1 | 1 | 06c2a23 (2026-12-10) | 06c2a23 2026-12-10 | `a688aa0f08ad1d9a8c2bba7cf1e294c4bbb6fd7690116e2eaf741c24c8eb22b2` |
| `bench/g1b-discovery/env-record/predraw3/must-reach-summary-J4.json` | 1 | 1 | 06c2a23 (2026-12-10) | 06c2a23 2026-12-10 | `35d56b274ba6012552e4e7820b171698d0190db6c03404d8a1ce60d085228da6` |
| `src/graph/journeys.ts` | 1 | 2 | 3c1c20e (2026-12-06) | b097d32 2026-12-10 | `5981daed3d2ed2dcef74631e074a2773a6f609f2c9d768f57641e01ce6389c6d` |
| `src/ts/tests.ts` | 1 | 1 | d96d7b0 (2026-12-10) | d96d7b0 2026-12-10 | `59f44e58ba43bba37cd20aaba7e14f49e7bf9fdf500256d74ab518a884d4917c` |

Notes:

- 23 of the 24 are on `origin/main` (head `2a1a9283d9e1e5c3ad19f9b2bb31460aff3edc97`). `bench/g1b-discovery/PROPOSAL_baseline_copy_P1_P7.md` exists only in local, unpushed commits.
- The set of paths with a match anywhere in the history of `origin/main` is the same 23 paths as today's pushed files with a match (checked). No file with a match was ever deleted (`git log --diff-filter=D` on `origin/main` is empty).
- Three files may be ordinary phrases and not copies: `src/graph/journeys.ts`, `src/ts/tests.ts` (one title each, a three-word phrase) and `bench/g1b-discovery/JOURNEY_OWNER_ANSWERS.md` (one three-word phrase). They are included so that the reviewer, not the preparer, decides.
- `full-e2e-log.txt` is the recorded console output of a run of the Vendure core e2e suite on the owner's machine (test titles, durations, pass counts). The `stepmap*.json` files map step identifiers to test title paths. The nine `must-reach-summary-J*.json` files each carry one title. The other files mention titles in prose.
- Twelve further tracked files share one line of 30 or more characters with the Vendure checkout: `src/ts/edges.ts`, `src/git/diff.ts`, `src/graph/model.ts`, `src/report/output.ts`, `tools/demo.mjs`, `tsconfig.json`, `examples/shop/tsconfig.json`, `fixtures/depth/tsconfig.json`, `fixtures/shop/tsconfig.json`, `.github/workflows/ci.yml`, `bench/scripts/g1a.mjs`, `bench/g1b-discovery/scripts/i3a-unresolved-investigation.mjs`. The preparer looked at each matched line; all are one-line idioms (a loop header, a directory-creation call, a compiler option, a CI matrix line). They are listed only so nothing is hidden; the preparer makes no claim about them.
