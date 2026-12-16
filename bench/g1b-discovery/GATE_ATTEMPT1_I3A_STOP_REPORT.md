# G1b gate `attempt-1`: I3a H1 stop report (2026-12-16)

Status: **STOPPED at I3a under H1 (lock 6.3a, 6.3b, DECISIONS row cv)**. No `u` report was generated, no `u` decision was taken, no sample was redrawn, and the reserved gate seeds `20261210` (must-reach), `20261211` (change draw), and `20261212` (review sample) remain unused. This file holds identifiers, counts, and SHA-256 hashes only (U10; zero Vendure source text or test titles).

Required disclosures:
- Step map selected by an AI chat under lock 5.2b with a non-blind completeness check only (`ai-step-map/COMPLETENESS_REVIEW.md`, DECISIONS row ed), not a human S-B writer.
- Gate labeling/review uses Amendment A1 (lock 8.5, row bs), not two human reviewers.
- U18 removed from gate blockers under owner-accepted risk with status "legal position unverified" and AI-prepared records only (DECISIONS row em).
- Thresholds kept unchanged after exploratory results were seen (DECISIONS row ce).

## 1. Attempt and environment records (outside repository: `g1b-env/gate-runs/attempt-1`)

| Record | SHA-256 | Result |
|---|---|---|
| `attempt-open.json` | `9d1301185053146d0c45c2f9b854d17560d642b43e841cdb18b524440af200e1` | Attempt 1 opened cleanly |
| `clone-check.json` | `ecead70e7cd6d9f12d439ea6e004cddc8fdbb2d072db5ddb8593a820abe7ead4` | HEAD `13b5a596ca20c251c4e0005a091cc2d7354021e3`, 0 modified tracked files |
| `src-tree-before-coverage.json` | `009a35cbf9aa32e9c47a234c2c990e4b893bc4a58c00969e0b32bc35b738404f` | 981 files, 5,132,597 bytes, `treeSha256` `5eac9318ecb4597a182a3b97e348f1f3f922830983f310e9a1d9afef574ed0dc` |
| `workspace-check-c1-c6.json` | `a47a4c05dee18f4ad6c15cfbf63d3f0406321ea50824ef7746ee68f08b97a823` | C1–C6 `allPass: true` |
| `file-hashes-before.json` | `d06363ff7f894bb155479ba7562897ebdac18cb589fe0534094dcbeb2385ec8f` | `bun.lock`, `bunfig.toml`, `package.json` hashed |
| `install-record.json` | `88db7522d46b85fa884480c0691850dc79f1342195abf2e326f4003d3781d14b` | Bun 1.4.4, `bun install --frozen-lockfile`, exit 0, 28.49s, 3,113 packages |
| `build-record.json` | `b87919636a67611ad76a0bb6f589dd6ff7432bf381b2666fddc916dbe7f7b74e` | `@vendure/common`, `@vendure/core`, `@vendure/testing`, exit 0, 30.49s |
| `verification-summary.json` | `0372a87213b613c3f715c6a44413b1b940f2dd39f7a2d49ebb7d6949ec016a88` | 131 specs: 128 passed, 1 skipped (`migrate-from-empty`), 2 failed (`cache-service-redis`, `custom-fields`; excluded from ground truth); 267.17s |
| `coverage-record.json` | `91a4a42d359893b80e5ebc98ddd0b02506177347c2ca5885c469758c8f795c9c` | 12/12 coverage runs exit 0; 18 gate-mode conversions |
| `i3a-across-roots.json` | `104fdd10506f981e6e361371633b81c9f9a060c415be53d55041b842c57be630` | `decision: "stop"`, exit 2 (5 passed, 7 failed H1, 6 not-applicable) |
| `attempt-closed.json` | `083d14241398bcbcef42fd8ebeb98bc4830b24a1c8851ad1e798575a0eefc0bf` | `status: "stopped"`, `reasonCode: "i3a-h1-stop-not-30-of-30"`, 2,862 files, `manifestSha256` `11502116630a0b4939c9597abaa5f342a53743a7a0dd8065d37f0b13709582f7`, verified `equal: true` |

## 2. I3a results across all 18 conversions (gate seed `20261213`, I3b seed `20261214`)

| Conversion | Pool | Sample | Exact | Dec | Reexp | Ctor | Not resolved | Result | I3b identities | Conversion SHA-256 |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|---|
| `shop-order-r1-clone` | 1784 | 30 | 27 | 2 | 0 | 1 | 0 | `pass-30-of-30` | 0 | `01455c7e3801092cda24d0a9ce84bef3ab4ad2cc46f34ad7236de51de06416c8` |
| `shop-order-r2-clone` | 1683 | 30 | 26 | 2 | 0 | 1 | 1 | `stop-not-30-of-30` | 0 | `64b48a548c971fdc263c675f47e582709577095f34a8ea71dad21a926eb9cb03` |
| `shop-order-r3-clone` | 1683 | 30 | 26 | 2 | 0 | 1 | 1 | `stop-not-30-of-30` | 0 | `6db2532dfae5d7fddbac047eb09f9e4dbd2be17f178e08f800cbcaa161780c60` |
| `order-r1-clone` | 2246 | 30 | 27 | 3 | 0 | 0 | 0 | `pass-30-of-30` | 0 | `0cafa1d68e8e53b3a0d19e89dd00f0cb0604883a9c2a87ce3a24e65c8734a17b` |
| `order-r2-clone` | 2280 | 30 | 28 | 0 | 0 | 1 | 1 | `stop-not-30-of-30` | 0 | `5eca2f9469ab3e4361894d300f11afb6cfda610be2ed09dcaacd80c0702b45c4` |
| `order-r3-clone` | 2248 | 30 | 28 | 1 | 0 | 0 | 1 | `stop-not-30-of-30` | 0 | `a7e6218625b79408ba32a72d507deb72c48aaef47744cc85a25d373a0686aff6` |
| `order-promotion-r1-clone` | 1639 | 30 | 28 | 1 | 0 | 0 | 1 | `stop-not-30-of-30` | 0 | `0fdbebef7fb865aaaf58f9020f7040551187c2e220c16e7b8eed31d8df392943` |
| `order-promotion-r1-workspace` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | `not-applicable` | 39 (25 anon, 6 src, 8 gen) | `b6cfb31eafa0d0b626b67085d499efbd453ad1ea9aeb5776fed48ca872d2946b` |
| `order-promotion-r2-clone` | 1639 | 30 | 28 | 1 | 0 | 0 | 1 | `stop-not-30-of-30` | 0 | `9bba7a62dff15a644cb7cb4ca460d42aa297906fd4d729b783fc89d3fdb6b66d` |
| `order-promotion-r2-workspace` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | `not-applicable` | 39 (25 anon, 6 src, 8 gen) | `07cb42fbc46254183d875ecb42bdabc0a6b62d30633b10fb8e37a4b65746c5e2` |
| `order-promotion-r3-clone` | 1639 | 30 | 28 | 1 | 0 | 0 | 1 | `stop-not-30-of-30` | 0 | `5ecd116724a94bf14d70c6c8d7b398bd846efe0b32821309570e542e2564d7e2` |
| `order-promotion-r3-workspace` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | `not-applicable` | 39 (25 anon, 6 src, 8 gen) | `bb3f34e221de4ec5e976ef69eef4689600a51d9ed810d712f43bd28bc1c650ec` |
| `shop-auth-r1-clone` | 1298 | 30 | 27 | 2 | 0 | 1 | 0 | `pass-30-of-30` | 0 | `7311235117b7decbae4f715006919161288220fc12485a31248a8867d8f1895a` |
| `shop-auth-r1-workspace` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | `not-applicable` | 0 | `0ca4b34420cc8d0da4d47038f5ec07308fdecc61c6bc7aa021e03f528ef83086` |
| `shop-auth-r2-clone` | 1298 | 30 | 27 | 2 | 0 | 1 | 0 | `pass-30-of-30` | 0 | `ffc4c3b03ec3ba41dcd9e40054feeb377c28bb4af15e5fe62638dbaf4cd9fa0b` |
| `shop-auth-r2-workspace` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | `not-applicable` | 0 | `57a01116c6b54df2368a05ab487567ec40a463324606ef763b8e5c1c49c476ff` |
| `shop-auth-r3-clone` | 1298 | 30 | 27 | 2 | 0 | 1 | 0 | `pass-30-of-30` | 0 | `93b93e6562b2e47d1850795a9fd644e11e178f398ad7b71efc171c251353364b` |
| `shop-auth-r3-workspace` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | `not-applicable` | 0 | `ca8ac3ef8991a32eb2232ff325bc5c0638aec6ce98bd93b36d4e4d59ca931293` |

## 3. Unresolved sampled functions causing the H1 stop

| Key (`file:line:V8 name`) | Status | Conversions affected | In H3 report? |
|---|---|---|---|
| `entity/typeorm-relation-id-loader-fix.ts:56:proto.<computed>` | `name-mismatch` | 5 (`shop-order` r2, r3; `order-promotion` r1, r2, r3) | Yes (#14, `anonymous-source-function`) |
| `api/config/generate-resolvers.ts:333:resolver` | `name-mismatch` | 2 (`order` r2, r3) | No (new `anonymous-source-function` / assignment-inferred V8 name) |

## 4. Disposition (lock 6.3a H1)

`attempt-1` stays permanently recorded as `stopped` (`i3a-h1-stop-not-30-of-30`). Under lock 6.3a (DECISIONS row cv), after a stopped run the converter matching rules may be updated and verified in a new, separately registered run with a fresh registered I3a seed, without altering or reusing any artifact of `attempt-1`.
