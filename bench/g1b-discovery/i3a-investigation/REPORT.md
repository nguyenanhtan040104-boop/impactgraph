# I3a unresolved functions: investigation report (H3; descriptive; not gate evidence)

Run once on 2026-12-12 under `PROTOCOL_i3a_unresolved_investigation.md`; inputs and scripts hashed and committed before the run (`RUN_INPUTS_i3a.json`, DECISIONS row ct). The rule I3a (30 of 30), the seed and all thresholds are unchanged. No new sample was drawn, nothing was chosen from the list, no gate run was made. The complete output (every fact of every run) stays outside the repository: `i3a-unresolved.json` sha256 `d5fbcf68734638367594f0c0e78ca749f11677a2553d55f1776faf7e763da1bd`. The committed `i3a-unresolved-summary.json` (sha256 `5456ec8eeee608edb92f4d196741fb64018cd8c355f16593f2ca74b756c46cf2`) holds the distinct list with facts and the per-run summary.

## R1 Consistency with the stored conversions

| Run | Pool (recomputed / stored) | Status counts equal | Seed-7 sample equal | Consistent |
|---|---|---|---|---|
| shop-order-r1 | 1970 / 1970 | yes | yes | yes |
| shop-order-r2 | 1784 / 1784 | yes | yes | yes |
| shop-order-r3 | 1647 / 1647 | yes | yes | yes |
| order-r1 | 2090 / 2090 | yes | yes | yes |
| order-r2 | 1811 / 1811 | yes | yes | yes |
| order-r3 | 1811 / 1811 | yes | yes | yes |
| order-promotion-r1 | 1897 / 1897 | yes | yes | yes |
| order-promotion-r2 | 1639 / 1639 | yes | yes | yes |
| order-promotion-r3 | 1740 / 1740 | yes | yes | yes |
| shop-auth-r1 | 1298 / 1298 | yes | yes | yes |
| shop-auth-r2 | 1298 / 1298 | yes | yes | yes |
| shop-auth-r3 | 1298 / 1298 | yes | yes | yes |

All twelve runs are consistent: pool, status counts and the seed-7 sample result equal the stored conversion. The first run of the script was the only run; no lap failed.

## R2 Per run

| Run | name-mismatch | no-function-node-at-line | In the seed-7 sample |
|---|---|---|---|
| shop-order-r1 | 13 | 3 | none |
| shop-order-r2 | 12 | 3 | config/logger/vendure-logger.ts:9: |
| shop-order-r3 | 11 | 3 | none |
| order-r1 | 12 | 3 | none |
| order-r2 | 12 | 3 | none |
| order-r3 | 12 | 3 | none |
| order-promotion-r1 | 15 | 3 | none |
| order-promotion-r2 | 13 | 3 | none |
| order-promotion-r3 | 13 | 3 | none |
| shop-auth-r1 | 8 | 3 | none |
| shop-auth-r2 | 8 | 3 | none |
| shop-auth-r3 | 8 | 3 | none |

Unresolved-status functions per run: 11 to 18.

## R3 The 20 distinct functions over the twelve runs

| # | Key (file:line:V8 name) | Status | Category | Runs | Specs | Executed in |
|---|---|---|---|---|---|---|
| 1 | `api/resolvers/admin/promotion.resolver.ts:159:PromotionResolver.encodeConditionsAndActions` | name-mismatch | qualified-v8-name | 3 of 12 | order-promotion | setup bucket and steps J1-S1 J4-S2 |
| 2 | `common/constants.ts:60:exports.DEFAULT_PERMISSIONS` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket only |
| 3 | `common/constants.ts:64:exports.DEFAULT_PERMISSIONS` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket only |
| 4 | `common/self-refreshing-cache.ts:119:getTimeNow` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket and steps J1-S1 J1-S2a J1-S2b J1-S3 J1-S4 J3-S1 J3-S2 J3-S3 J3-S4 J3-S5 J4-S1… |
| 5 | `config/logger/vendure-logger.ts:9:` | no-function-node-at-line | typescript-enum-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket only |
| 6 | `config/shipping-method/default-shipping-calculator.ts:7:` | no-function-node-at-line | typescript-enum-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket only |
| 7 | `entity/asset/asset-usage.ts:6:` | no-function-node-at-line | typescript-enum-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket only |
| 8 | `entity/register-custom-entity-fields.ts:196:cascade.cascade` | name-mismatch | anonymous-source-function | 3 of 12 | shop-order | setup bucket only |
| 9 | `entity/register-custom-entity-fields.ts:204:cascade.cascade` | name-mismatch | anonymous-source-function | 3 of 12 | shop-order | setup bucket only |
| 10 | `entity/typeorm-deep-value-fix.ts:36:OrmUtils_1.OrmUtils.deepValue` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket and steps J1-S1 J1-S2a J1-S2b J1-S3 J1-S4 J3-S1 J3-S2 J3-S3 J3-S4 J3-S5 J4-S1… |
| 11 | `entity/typeorm-duplicate-eager-load-fix.ts:45:proto.executeEntitiesAndRawResults` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket and steps J1-S1 J1-S2a J1-S2b J1-S3 J1-S4 J2-S1 J2-S2 J2-S3 J2-S4a J2-S4b J3-… |
| 12 | `entity/typeorm-eager-relation-join-fix.ts:47:proto.setFindOptions` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket and steps J1-S1 J1-S2a J1-S2b J1-S3 J1-S4 J2-S1 J2-S2 J2-S3 J2-S4a J2-S4b J3-… |
| 13 | `entity/typeorm-embedded-relation-fix.ts:36:ColumnMetadata_1.ColumnMetadata.getEntityValue` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket and steps J1-S1 J1-S2a J1-S2b J1-S3 J1-S4 J2-S1 J2-S2 J2-S3 J2-S4a J2-S4b J3-… |
| 14 | `entity/typeorm-relation-id-loader-fix.ts:56:proto.<computed>` | name-mismatch | anonymous-source-function | 12 of 12 | order-promotion, order, shop-auth, shop-order | setup bucket and steps J1-S1 J1-S2a J1-S2b J1-S3 J1-S4 J3-S1 J3-S2 J3-S3 J3-S4 J3-S5 J4-S1… |
| 15 | `job-queue/polling-job-queue-strategy.ts:340:PollingJobQueueStrategy.setRetries` | name-mismatch | anonymous-source-function | 5 of 12 | order-promotion, order, shop-order | setup bucket and steps J3-S4 |
| 16 | `service/services/channel.service.ts:288:channel.cached.maxSize` | name-mismatch | anonymous-source-function | 3 of 12 | order-promotion | setup bucket only |
| 17 | `service/services/collection.service.ts:975:CollectionService.chunkArray` | name-mismatch | qualified-v8-name | 6 of 12 | order-promotion, order, shop-order | setup bucket and steps J3-S4 |
| 18 | `service/services/facet-value.service.ts:167:dataloader_1.default.cache` | name-mismatch | anonymous-source-function | 6 of 12 | order-promotion, order | setup bucket and steps J3-S4 |
| 19 | `service/services/promotion.service.ts:287:promotion.connection.getRepository.findOne.where.couponCode.couponCode.couponCode` | name-mismatch | anonymous-source-function | 3 of 12 | order-promotion | steps J4-S1 |
| 20 | `service/services/stock-level.service.ts:169:dataloader_1.default.cache` | name-mismatch | anonymous-source-function | 9 of 12 | order-promotion, order, shop-order | setup bucket and steps J1-S3 J3-S1 J3-S4 J4-S3 |

## R4 Categories (distinct functions)

| Category | Distinct | Per run |
|---|---|---|
| typescript-enum-function | 3 | 3 in every run |
| anonymous-source-function | 15 | 8 to 13 |
| qualified-v8-name | 2 | 1 to 2 |
| unclassified | 0 | 0 |

Eleven of the twenty appear in all twelve runs. The category of a function does not differ between runs. Eight are executed in the setup bucket only (the three enum functions and five of the anonymous-source group); twelve are executed in at least one step.

Mechanical facts behind the categories (from the AST at the mapped line; identifiers only):
- **Enum (3):** an enum declaration starts at the mapped line, no function-like node is there, and the V8 name is empty. Three files: the logger, the default shipping calculator and the asset usage module. The kind of cause is TypeScript-generated code with no function in the source; I did not read the emitted code (see R6).
- **Anonymous source function (15):** a function-like node **is** at the mapped line, so the position matches; the converter's source-side name is empty because its naming rule gives a name only when the parent is a variable declaration, a property assignment or a property declaration. The parents here are an assignment (6), a call argument (4), a constructor argument (3), a parenthesized expression (1) and a call plus a constructor argument (1). V8 infers a name from the assignment target or the call path (for example a dotted property path), so the names differ.
- **Qualified V8 name (2):** a function-like node is at the mapped line with the right method name; the parent is a class property declaration, and V8 reports `Class.method`.
- So for 17 of the 20 distinct functions the source has a function at the mapped position and the status comes from how names are compared; for the 3 enum functions the source has no function.

## R5 Unclassified

None. Every function matched one of the fixed rules.

## R6 Limits

- One pinned source (`13b5a596…`), twelve runs of one exploratory configuration, one AI step map for the pools. Other configurations can execute other functions; the list is not claimed to be complete for the gate.
- The categories are mechanical matches to the fixed rules. They are not a judgement of authorship, and not a statement that a function is or is not written in `src` except where the AST shows no function at the line (the three enum cases).
- The emitted JavaScript of the in-memory test transform is not on disk, so the generated code of the enum functions was not read; their cause is inferred from the AST (an enum declaration at the line, no function node) and from the built output of the exploratory clone seen earlier (row cs).
- The seed-7 sample contained an unresolved function in one run of twelve (shop-order run 2, an enum function). In the other eleven the draw missed all of them. The list does not change that count, and the earlier 12 of 12 is not used.
- The list covers the statuses `name-mismatch` and `no-function-node-at-line`; no function had status `source-unreadable`.

## Not done

No rule change, no new sample, no gate coverage, no draw, no analyzer run, no push. H1 or a rule change is the owner's decision, to be recorded in a new row with its time and the statement that it follows this list.
