# G1b scope lock (LOCKED 2026-12-16 by owner decision, DECISIONS row eq): Vendure core

Status: **LOCKED on 2026-12-16 (DECISIONS row eq)** for gate `attempt-1` (authorized up to the mandatory `u` report stop of section 6.6; must-reach draw, change draw, L/R chats, and analyzer execution remain separately gated). Explicit exceptions disclosed and carried into every gate report: (a) AI step-map writer under 5.2b with non-blind completeness review only (row ed), not a human S-B writer; (b) two-chat AI labeler/reviewer under Amendment A1 (section 8.5, row bs), not two human reviewers; (c) U18 removed from gate blockers under owner-accepted risk with status "legal position unverified" and AI-prepared records only (row em); (d) thresholds kept unchanged after viewing exploratory results (row ce); (e) numeric cap on `u` remains open until the owner's committed `u-decision` row after the locked gate dry-run `u` report (section 6.6, rows dy, dz). Exploratory runs 1 and 2 remain recorded separately (DECISIONS rows ak, bo, bp) and are not gate evidence. Historical DRAFT note kept below: revision 2 (owner review of revision 1 applied; see section 13). Facts below were read from the pinned checkout only (`bench/g1b-discovery/work/vendure`, git-ignored sparse clone). Items marked **[UNVERIFIED]** are checked in the gate environment step (section 3.3). This document gives no GO, CONDITIONAL GO or NO-GO and does not say G1b succeeded. It is kept apart from every G1a and P-B record.

Out of scope for this document: M4, any analyzer change, any change to G1a or P-B records, any threshold change.

## 1. Repository, commit, license

| Item | Value |
|---|---|
| Repository | `vendurehq/vendure` (Vendure core, e-commerce on NestJS and GraphQL) |
| Pinned commit | `13b5a596ca20c251c4e0005a091cc2d7354021e3` (committed 2026-12-05T09:40:51Z) |
| License at this commit | `LICENSE.md`: dual license. (1) GNU GPLv3, "Vendure Community Edition", the default without a commercial agreement; (2) Vendure Commercial License (VCL). `packages/core/package.json` field `license`: `GPL-3.0-or-later`. |
| What we use it under | GPLv3, for research and measurement only. |
| Source in our artifacts | Owner decision U10: committed artifacts hold only file paths, symbol names, line numbers, hashes and mechanical recipes (file, line, operation). No Vendure source text, including analyzer evidence excerpts, is committed; raw excerpts stay local and git-ignored, and a GPLv3 license review precedes any redistribution (section 11). |
| Clone rule | Pinned by SHA, cloned by the harness, never vendored into this repository. The current sparse clone covers only `packages/core/src` and `packages/core/e2e`; the real run uses a full clone at the exact pinned commit in a directory outside this repository (owner decision U2). No Vendure source enters the ImpactGraph repository. |

## 2. tsconfig and analysis boundary

### 2.1 The one tsconfig

`packages/core/build/tsconfig.build.json` at the pinned commit. It extends `packages/core/tsconfig.json`, which extends the root `tsconfig.json`. Its content that matters: `files: ["../src/index.ts", "../typings.d.ts"]`, `outDir ../dist`, `rootDirs ../src`, strict, `experimentalDecorators`, `emitDecoratorMetadata`, `NodeNext` module resolution, `allowJs` inherited.

Why this one, and not `packages/core/tsconfig.json`: the latter has no `include`, so `tsc` would take every file under `packages/core` (including `e2e/`, `build/`, and a `dist/` if present, with `allowJs` turning built JS into program files). That would add duplicate symbols and pull test files into the production graph. The build tsconfig is the file the project itself uses to define "the production code of core", so we did not choose it for how it makes our numbers look. It was chosen before any run, and no run result may change it (stop condition S6).

### 2.2 Included

- Everything reachable from `packages/core/src/index.ts` and `packages/core/typings.d.ts` through imports in the one Program. This is the production code of `@vendure/core`: `api/` (resolvers, middleware, config), `service/` (services and helpers), `entity/`, `config/` (strategies and default configuration), `event-bus/`, `job-queue/`, `plugin/` (default plugins), `common/`, `data-import/`, `i18n/`, `connection/`, `bootstrap`, `app.module`.
- `@vendure/common` as a dependency: it must resolve to its **built declarations** (`lib/`), because only `packages/common` needs building (section 3). Its symbols are outside the analysis scope (external to the scope root) but their types must resolve. If they resolve to `any`, that is a stop condition (S4).

### 2.3 Excluded

| Excluded | Reason |
|---|---|
| `packages/core/e2e/**` and all `*.spec.ts` / `*.e2e-spec.ts` | Tests are ground truth, not production code. They are used only as journey drivers (section 5). |
| `packages/core/dist`, any build output | Pollution risk. The harness must assert `dist` does not exist before analysis (S5). Owner choice O2 (2026-12-12, written for review, lock still DRAFT): coverage is collected in the built clone, then `packages/core/dist` is deleted and S5, C1 and S4 are run again before the analyzer (3.3a). |
| `packages/core/build/**` (scripts) | Build tooling. |
| All other packages (`admin-ui`, `dashboard`, `cli`, `create`, `email-plugin`, `asset-server-plugin`, `job-queue-plugin`, `testing`, `dev-server`, other plugins) | Different tsconfigs and often non-TS UI code. Journeys here stop at the GraphQL resolver in core. Plugin hooks that call into core are out of scope and so are not counted as findings. |
| Test plugins and fixtures under `e2e/fixtures` | Test-only. |

### 2.4 Declared consequences of this boundary (so nobody later reads them as hidden)

- Code in core that is not reachable from `index.ts` is not in the graph. Pre-lock check C1: every entrypoint symbol of section 5 must be in the Program. If one is missing, the journey is changed or dropped before any run, and the change is logged. It is never "fixed" by adding files to the tsconfig.
- Behavior that is wired by the NestJS container (decorators, `@Resolver`, `@Mutation`, `@Inject`, module providers) is not static call structure. Entry through the GraphQL layer is modeled by declaring the resolver method as the journey entrypoint, as G1a-style entrypoint binding already allows. That is a stated modeling choice, not a measured ability.
- The default config `defaultConfig` holds strategy instances. How strategy fields are typed decides whether calls on them resolve to an interface (H) or a class (R). That is exactly what G1b-5 and section 8 are meant to expose.

### 2.5 Size recorded at the pin

860 `.ts` files under `packages/core/src`, of which 132 are `*.spec.ts` (unit specs, excluded); 131 e2e spec files under `packages/core/e2e`. These counts are from `git ls-tree` on the pinned commit.

## 3. Install, build and test prerequisites (not executed)

### 3.1 Facts read from the repo

| Item | Fact |
|---|---|
| Node | `engines.node`: `^20.19.0 || >=22.12.0` (the local Node v22.20.0 satisfies this) |
| Package manager | Root scripts use `bun` (`bun.lock`, `bunfig.toml`, `bun run ...`). Workspaces in root `package.json`. Bun was **not installed** on the owner's machine when this row was written. For the exploratory environment step of 2026-12-10, Bun 1.4.4 (the version pinned by the repository's own `.github/actions/setup/action.yml`) was installed locally, outside this repository (`bench/g1b-discovery/ENVIRONMENT_RECORD_vendure.md`). That is an exploratory record, not a gate approval; a gate run records its own Bun version (U17). |
| Core build | `packages/core` script `build`: `rimraf dist && tsc -p ./build/tsconfig.build.json && tsc -p ./build/tsconfig.cli.json && ts-node build/copy-static.ts build`. The original gate procedure intended not to run this, because it creates `dist` (see 2.3, 3.3 step 2 and S5). Exception, exploratory only: in the exploratory environment step of 2026-12-10 `@vendure/core` was built (`dist/` exists in that clone) because the e2e specs need it (see the "Needed before e2e" row below and the status paragraph in 3.3). For a gate run the owner chose O2 on 2026-12-12 (3.3a; written for review, lock still DRAFT). |
| e2e command | In `packages/core`: `cross-env PACKAGE=core vitest --config ../../e2e-common/vitest.config.mts --run`. The config lives in the repo root `e2e-common/` (outside `packages/core`). It uses `unplugin-swc`, `testTimeout` 15s (30s with `CI`), `allowOnly: true`. |
| Database | e2e default is in-memory `sql.js` (`sql.js 1.14.2`, a core dependency). `better-sqlite3 ^12.11.1` is also a core dependency (native module). Other databases only through `docker-compose.yml` and are not used. |
| Optional native | `re2 >=1.21.0 <1.24.0` is listed (native). |
| Needed before e2e | `@vendure/common` built (its `lib/`), plus whatever the workspace needs to resolve `@vendure/testing`, `@vendure/core` test helpers. In the exploratory environment step (2026-12-10) `@vendure/common`, `@vendure/core` and `@vendure/testing` were all built before the first spec could run, because the specs import `@vendure/core` and its `main` is `dist/index.js` (there is no alias to source in `e2e-common/vitest.config.mts`); a smaller set was not established. **This conflicts with 3.3 step 2 ("build only `@vendure/common`") and with the S5 rule on `packages/core/dist` (2.3, S5). The owner chose O2 for a gate run on 2026-12-12: the build stays for coverage collection and `dist` is deleted before the analyzer (3.3a). That choice is written for review and the lock is still DRAFT.** |

### 3.2 Windows feasibility: what is known, what is not

When this section was written (before any environment step) Windows feasibility was not verified, and I did not claim it. The risks below were each to be resolved in 3.3; the result of the exploratory run of 3.3 on Windows 10 (2026-12-10) is in the status paragraph at the end of 3.3. It is an exploratory record and not a gate approval.

1. Bun absent when this item was written. Owner decision U1: use Bun with the frozen lockfile (owner action to install; version recorded in the environment record). npm is not used, so dependency resolution matches the repository. The exploratory environment step of 2026-12-10 used Bun 1.4.4 and `bun install --frozen-lockfile` ended with exit code 0 (2,857 packages, `bun.lock` unchanged); that is an exploratory record, not a gate approval.
2. A frozen-lockfile install must not change `bun.lock`; any change to it is recorded and stops the step.
3. Native modules (`better-sqlite3`, `re2`) need prebuilt binaries or a local toolchain on Windows.
4. Path length and line endings (CRLF working tree on this machine) could change the swc-transformed output and snapshot comparisons. `git config core.autocrlf false` for the clone.
5. Per-step coverage isolation (section 6.3, mechanism M-a and checks I1 to I4) is only a design until a dry run shows it works.

### 3.3 Environment verification protocol (for a gate run: NOT authorized. An exploratory environment step was authorized by the owner and run on 2026-12-10; see "Status of the exploratory run" below. It is the only step that installs anything)

Done in a separate clean directory outside this repository, on a full pinned clone, never inside `bench/g1b-discovery/work`:

1. Install Bun at a version recorded in the record. Run `bun install --frozen-lockfile` in the full pinned clone. Record exit code and any native-module failure.
2. Build what the e2e specs need: `@vendure/common`, `@vendure/core` and `@vendure/testing` (the set used in the exploratory step of 2026-12-10; a smaller set was not established). `packages/core/dist` exists after this step. When S5 is applied is set in 3.3a (owner choice O2, 2026-12-12).
3. Run one small e2e spec (proposed: `shop-auth.e2e-spec.ts`) with the exact command in 3.1, three times, to record pass or fail and the spread in time. No coverage yet.
4. Run the full core e2e suite once to record the baseline pass/fail list (131 files). The set of specs allowed to be ground truth is the set that passes in this run (section 5.3).
5. Run the M-a dry run and checks I1 to I4 of section 6.3 on the chosen spec, and write `coverage/unmapped-causes.json` (unmapped share `u` per step and file group, and the cause of each unmapped in-scope covered function, section 6.6). Write `bench/g1b-discovery/env/ENVIRONMENT_RECORD.md` with versions, hashes of `bun.lock` and the lock files, commands, exit codes, wall times.

**Status of the exploratory run of this protocol (added 2026-12-12; facts from `bench/g1b-discovery/ENVIRONMENT_RECORD_vendure.md`; exploratory, not gate evidence and not an approval of any gate step).** Run on 2026-12-10, Windows 10 only, in a clone outside this repository at the pinned commit. Step 1: Bun 1.4.4, frozen install exit 0. Step 2 differed from the text above: `@vendure/core` and `@vendure/testing` were built as well as `@vendure/common` (see the "Needed before e2e" row in 3.1); the S5 check ran before the core build; for a gate run the way S5 is applied afterwards is the owner's choice O2 (3.3a). Step 3: the `shop-auth` spec passed 50 of 50 in each of three runs. Step 4: full core e2e, 131 spec files, 128 passed, 1 skipped, 2 failed (`cache-service-redis.e2e-spec.ts` and `custom-fields.e2e-spec.ts`; neither is a journey spec; the record gives a time-zone cause for the second and a probable Redis-version cause for the first, the latter not proven). Step 5: the M-a dry run covered all journey specs; check I1 was run for one pair of steps only, check I2 is not complete (the one later test tried cannot run alone because it needs a token produced by an earlier test), and I4 showed small per-test differences (1 to 3 functions). Checks C1, S4 and S5 were recorded by `check-c1.mjs` (see section 4, C1). No gate-run environment record exists.

Result routing, decided now: if step 1 to 4 fail for reasons that cannot be fixed without changing Vendure source or the commit, then stop condition S1 applies and the owner decides between the RealWorld dry-run fallback and a different application. I do not decide that.

### 3.3a S5 with `packages/core/dist`: order of steps (owner choice O2, 2026-12-12; written for review, lock still DRAFT; not performed; this section authorizes no run)

The e2e specs import `@vendure/core`, whose `main` is `dist/index.js`, so coverage cannot be collected without `dist` (3.1, "Needed before e2e"). S5 protects the input of the analyzer. Order of a gate run, to be written into the environment record of that run, with the hashes below, before the run starts:

1. Install and build as in 3.3 steps 1 and 2. Record the commit, the hashes of `bun.lock`, `bunfig.toml` and `package.json`, and a hash of the file tree of `packages/core/src`.
2. Run the verification of 3.3 step 4 and collect all gate coverage (section 6) in this clone. The signed step map (5.2a) exists and its hash is recorded before any gate coverage is collected.
3. Record the hashes of the coverage outputs and of the step map.
4. Delete `packages/core/dist` (build output only; no other directory or file). Record the listing deleted and the time.
5. Check that tracked files are unchanged and that the hash of the file tree of `packages/core/src` equals the one of step 1.
6. Run S5 (`dist` absent; the Program holds no e2e, spec or dist file), C1 and S4 again. Record the outputs and their hashes.
7. The analyzer is run only if S5, C1 and S4 all pass in step 6. If one does not pass, the action of that stop condition in section 12 applies.

Exploratory facts that do not replace step 6: the S5 check before the core build (2026-12-10) and a read-only check with `dist` present (2026-12-12; Program 715 files as before; 0 e2e, spec or dist files; C1 19 of 19; S4 5,901 imports, 0 unresolved). The latter shows nothing about the analyzer's own file discovery, which was not run. Coverage collected again after step 4 is decided in 3.3b (R1); the environment record template and the hash of the file tree of `packages/core/src` are fixed there.

### 3.3b Collecting again after `dist` is deleted, attempts, hash of the source tree, environment record (owner choice R1, 2026-12-13; DECISIONS row ea; written for review, lock still DRAFT; not performed; this section authorizes no run)

1. **R1.** If, after `packages/core/dist` was deleted (3.3a step 4), a build and coverage have to be taken again, the attempt in progress **stops**. A new attempt is opened in a new folder and **all** of its build, coverage and checks are made again. The stopped attempt is kept as it is, with the hash of every file, and reported. **Nothing is mixed between two attempts**: no coverage, conversion, step list or check result of one attempt is used by another. There is no repeat of a single step (R3) and no repeat inside the same folder (R2). Only the reason `r1-recollect-after-dist-deleted` opens a new attempt; a stop for any other reason (for example S5, C1 or S4 failing, section 12) does not, and the owner decides what follows.
2. **How an attempt is recorded** (`gate-attempt.mjs`, before anything of the attempt runs): the folder is `attempt-<N>` under the runs directory of the gate run; `open` writes `attempt-open.json` (attempt number, time, rule, and for N above 1 the lineage: folder and sha256 of the previous `attempt-closed.json`, its manifest hash and the reason code); `open` refuses if the folder exists, if the previous attempt is not closed, if it was closed for another reason than R1, or if the previous attempt no longer matches its manifest. `close` writes `attempt-closed.json` once (status `completed` or `stopped`, reason code, note, sha256 and size of every other file of the folder, manifest hash); a `completed` attempt needs `environment-record.json` filled as in point 4. `verify` recomputes the manifest and reports files changed, missing or added after the close. No script edits or overwrites a file of an attempt.
3. **Hash of the file tree of `packages/core/src`** (used in 3.3a steps 1 and 5; `src-tree-hash.mjs`): all regular files under the directory at any depth, tracked or not; for each file its path relative to the directory with "/" as separator, the sha256 of its bytes as on disk (no line-ending change) and its size; sorted by path with ordinal UTF-16 comparison; one line per file, path TAB sha256 TAB size LF; the tree hash is the sha256 of all lines as UTF-8. A symbolic link or any entry that is not a regular file or a directory stops the script; empty directories have no effect; build output outside the directory (`dist`) does not enter it. The record keeps the list of files, so a difference between step 1 and step 5 is named by path (`compare`), and with `--clone` and `--git-prefix` the paths are also compared with `git ls-files`, the differences written to the record. Step 5 passes only if the two tree hashes are equal.
4. **Environment record**: one for each attempt, `environment-record.json`, shape fixed by `TEMPLATE_gate_environment_record.json` (fields and sources in `TEMPLATE_gate_environment_record.md`). The record names no source text and no verdict.
5. **Reusing the clone (owner, 2026-12-13, row eb).** A new R1 attempt may use the same clone only if the pinned commit, the state of the tracked files and the tree hash of `packages/core/src` are checked again, and the whole install, build, coverage and checks are then repeated. Every output used belongs to the new attempt. A difference in a hash, or a check that is missing, stops: the attempt is closed as `stopped` and nothing is mixed. The environment record of attempt 2 and later has a `cloneReuse` object for this. **When the clone is reused, `close` compares records, not flags (row ec):** the step 1 record of the tree of `src` (`src-tree-before-coverage.json`) in the manifest of the previous attempt against the one of this attempt, the output of `clone-check.mjs` (commit HEAD, status of the tracked files) of this attempt, and the install, build and coverage records and the S5, C1 and S4 outputs of this attempt, as described in `TEMPLATE_gate_environment_record.md`; a difference or a missing record refuses the `completed` status and the attempt is closed as `stopped`. The runner that writes the install, build and coverage records is not written yet. For attempt 1 and for a clone that is not reused the record is still taken as filled (not cross-checked).
6. **No time limit (owner, 2026-12-13, row eb).** No maximum duration is set for an attempt. If the work is interrupted, the folder and the recorded state are kept; the next attempt is not opened and the old one is not taken as completed until it has been closed with a clear reason (`close` refuses a reason of fewer than 3 characters). A new attempt follows only a stop with the R1 reason.
7. **Still open**: who reviews the signed step map. The field `stepMap.reviewer` stays "not decided" and no name is filled in. **Updated 2026-12-13 (DECISIONS row ee, after row ed and the 5.2b delegation):** the template keeps `stepMap.reviewer` as a placeholder to fill when an attempt record is made; the guidance in the template names the narrow review of row ed (`ai-step-map/COMPLETENESS_REVIEW.md`, SHA-256 `937dde323f9e9d121b7b89c81932c63a0be7b1684d90d56322232e13ba8234fd`), the exact wording to write (`coordinating Codex chat; AI; non-blind; completeness only; not A1 reviewer R or human Vendure review`), and the comparison of the attempt's `stepMap.sha256` with the raw map that review names. `gate-attempt.mjs` did not check that value at that time. **Updated 2026-12-13 (DECISIONS row ef):** `gate-attempt.mjs close --status completed` now stops unless `stepMap.sha256` equals the raw map hash named by row ed (`1a5ec061b69454163603f779e9cf20df233b5a72c769c9e4fc6999efd3da50a8`), `ai-step-map/COMPLETENESS_REVIEW.md` has the SHA-256 above, and `stepMap.reviewer` starts with the statement. The script does not read the raw map and judges no content.

## 4. Journeys (3 required; 4 proposed; 1 optional)

Rule: a journey step is an entrypoint symbol in the Program, plus a name written by someone who knows the application. Entrypoints below were found by reading the resolvers at the pin; line numbers are from the pinned checkout and are recorded for traceability only.

### J1 Checkout: cart to placed order (shop API). Step list revision R3, accepted by the owner 2026-12-09 (19 steps over J1 to J4: 5, 5, 5, 4)

| Step | Entrypoint symbol | Definition (what the step is) |
|---|---|---|
| J1-S1 add to cart | `ShopOrderResolver.addItemToOrder` (shop-order.resolver.ts:335) | Add a product variant to the active order; price calculation and order totals update. |
| J1-S2a set shipping address | `ShopOrderResolver.setOrderShippingAddress` (shop-order.resolver.ts:150) | Set the shipping address of the active order. |
| J1-S2b set shipping method | `ShopOrderResolver.setOrderShippingMethod` (:262) | Choose a shipping method for the order after the address is set. `eligibleShippingMethods` (:225) is a read-only query and is not a step. |
| J1-S3 arrange payment | `ShopOrderResolver.transitionOrderToState` (shop-order.resolver.ts:318) | Move the order to `ArrangingPayment` through the order state machine. |
| J1-S4 pay | `ShopOrderResolver.addPaymentToOrder` (shop-order.resolver.ts:485) | Add a payment through a `PaymentMethodHandler`; order may become `PaymentSettled`. |

### J2 Customer account lifecycle (shop API)

| Step | Entrypoint symbol | Definition |
|---|---|---|
| J2-S1 register | `ShopAuthResolver.registerCustomerAccount` (shop-auth.resolver.ts:113) | Create a customer account; a registration event is published. |
| J2-S2 verify | `ShopAuthResolver.verifyCustomerAccount` (:136) | Verify with a token and set a password. |
| J2-S3 sign in | `ShopAuthResolver.login` (:68) | Native username and password authentication. `authenticate` (:84) is the generic multi-strategy entrypoint and is not a step. |
| J2-S4a request password reset | `ShopAuthResolver.requestPasswordReset` (:199) | Request a reset token. |
| J2-S4b reset password | `ShopAuthResolver.resetPassword` (:214) | Reset the password with the token. |

### J3 Order fulfilment (admin API; cancellation and refund are split into separate steps, owner decision U14)

| Step | Entrypoint symbol | Definition |
|---|---|---|
| J3-S1 settle payment | `OrderResolver.settlePayment` (order.resolver.ts:88) | Settle an authorized payment. |
| J3-S2 create fulfilment | `OrderResolver.addFulfillmentToOrder` (:108) | Create a fulfilment for order lines through a `FulfillmentHandler`. |
| J3-S3 ship / deliver | `OrderResolver.transitionFulfillmentToState` (:190) | Move the fulfilment through the fulfilment state machine (`Shipped`, `Delivered`). |
| J3-S4 cancel | `OrderResolver.cancelOrder` (:118) | Cancel an order or order lines. |
| J3-S5 refund | `OrderResolver.refundOrder` (:128) | Refund a payment for order lines. |

### J4 Promotions applied to the cart (shop API)

| Step | Entrypoint symbol | Definition |
|---|---|---|
| J4-S1 apply coupon | `ShopOrderResolver.applyCouponCode` (shop-order.resolver.ts:455) | Apply a coupon; promotion conditions and actions are evaluated. |
| J4-S2 change quantity | `ShopOrderResolver.adjustOrderLine` (:398) | Quantity change re-runs the order calculation. |
| J4-S3 remove line | `ShopOrderResolver.removeOrderLine` (:425) | Remove a line; promotions recalculated. |
| J4-S4 remove coupon | `ShopOrderResolver.removeCouponCode` (:470) | Remove an applied coupon; promotions recalculated. |

### J5 Catalog browse and search: EXCLUDED from the first lock (owner decision U9)

J5 is not part of this lock and is not added later to rescue S2 or after any result is seen.

### Journey ownership

J1 to J4 were drafted by me from reading code and are now declared by the journey owner (answers accepted 2026-12-09, step list R3, see the verification status below). C1, the compiler check that every entrypoint symbol is in the TypeScript Program: an exploratory record exists (2026-12-10, all 19 entrypoints found, see the C1 paragraph below); it is not a gate approval and a gate run records the check again.

### Journey verification status (U14a)

Status as of 2026-12-09: every step below is marked `SRC; EXP (owner)`. `SRC` is my reading of the source; `EXP (owner)` is the journey owner's written confirmation. The older sentence that follows described the first draft: "Source evidence" means I read the pinned source (`packages/core/src`) and found the symbol at the stated line; it does not mean the step name, the step boundary, or the business order is right. Evidence from e2e is a name search of the mutation or query in the spec file (not a check that the test exercises the step as intended).

**Status codes.** `SRC` = symbol and line found in the pinned source, not confirmed by a Vendure expert. `INFO` = information is insufficient; the expert must decide. `EXP` = confirmed in writing by the journey owner (all 19 steps from 2026-12-09, see below; the journey owner's qualification was accepted by the project owner, who is the same person, without an independent check).

| Step | Proposed entrypoint (class.method, line) | Source evidence | e2e name search (spec files from section 5) | Status | Open question |
|---|---|---|---|---|---|
| J1-S1 | `ShopOrderResolver.addItemToOrder` (335) | `@Mutation`, `@Allow(UpdateOrder, Owner)`; calls `ActiveOrderService.getActiveOrder`, then `OrderService.addItemToOrder` | `shop-order`, `order`: found | SRC; EXP (owner) | Q1.1 |
| J1-S2a | `ShopOrderResolver.setOrderShippingAddress` (150) | Calls `ActiveOrderService.getActiveOrder` and then `OrderService.setShippingAddress` | `shop-order`: 13 mentions; `order`, `payment-process`: none | SRC; EXP (owner) | Q1.2 |
| J1-S2b | `ShopOrderResolver.setOrderShippingMethod` (262) | Calls `ActiveOrderService.getActiveOrder` and then `OrderService.setShippingMethod` | `shop-order` 10, `order` 1, `order-promotion` 21 | SRC; EXP (owner) | Q1.2 |
| J1-S3 | `ShopOrderResolver.transitionOrderToState` (318) | `@Mutation`, `@Allow(Owner)`; calls `OrderService.transitionToState`; returns nothing if not owner | `shop-order` 35 mentions, `payment-process` 6, `order` 2 | SRC; EXP (owner) | Q1.3 |
| J1-S4 | `ShopOrderResolver.addPaymentToOrder` (485) | Calls `OrderService.addPaymentToOrder`; if the order became inactive it calls `CustomerService.createAddressesForNewCustomer` and `SessionService.unsetActiveOrder` | `shop-order` 26, `order` 18, `payment-process` 6 | SRC; EXP (owner) | Q1.4 |
| J2-S1 | `ShopAuthResolver.registerCustomerAccount` (113) | `@Mutation` found | `shop-auth`: found | SRC; EXP (owner) | Q2.1 |
| J2-S2 | `ShopAuthResolver.verifyCustomerAccount` (136) | found; `refreshCustomerVerification` (184) also exists in the class | `shop-auth`: found | SRC; EXP (owner) | Q2.2 |
| J2-S3 | `ShopAuthResolver.login` (68) | `@Mutation`, requires the native auth strategy (`requireNativeAuthStrategy`); `authenticate` (84) is generic, `logout` (96) also exists | `shop-auth`: found | SRC; EXP (owner) | Q2.3 |
| J2-S4a | `ShopAuthResolver.requestPasswordReset` (199) | found | `shop-auth`: found | SRC; EXP (owner) | Q2.4 |
| J2-S4b | `ShopAuthResolver.resetPassword` (214) | found | `shop-auth`: found | SRC; EXP (owner) | Q2.4 |
| J3-S1 | `OrderResolver.settlePayment` (88) | admin `@Mutation` found | `order` 24, `payment-process` 4 | SRC; EXP (owner) | Q3.1 |
| J3-S2 | `OrderResolver.addFulfillmentToOrder` (108) | found | `order`, `order-fulfillment`: found | SRC; EXP (owner) | Q3.2 |
| J3-S3 | `OrderResolver.transitionFulfillmentToState` (190) | found | `order`, `order-fulfillment`, `fulfillment-process`: found | SRC; EXP (owner) | Q3.2 |
| J3-S4 | `OrderResolver.cancelOrder` (118) | found | `order` 40 mentions; describe blocks "cancellation by orderId" (line 1002) and "cancellation by OrderLine" (1123) | SRC; EXP (owner) | Q3.3 |
| J3-S5 | `OrderResolver.refundOrder` (128) | found; `settleRefund` (138) and `cancelPayment` (98) are separate mutations | `order` 57 mentions; describe blocks "refunds" (1389) and "refund by amount" (1712) | SRC; EXP (owner) | Q3.3 |
| J4-S1 | `ShopOrderResolver.applyCouponCode` (455) | found; `removeCouponCode` (470) also exists | `order-promotion` 238 mentions, `order` 2 | SRC; EXP (owner) | Q4.1 |
| J4-S2 | `ShopOrderResolver.adjustOrderLine` (398) | found | `shop-order` 65, `order-promotion` 22 | SRC; EXP (owner) | Q4.2 |
| J4-S3 | `ShopOrderResolver.removeOrderLine` (425) | found; `removeAllOrderLines` (440) also exists | `shop-order` 24, `order-promotion` 3 | SRC; EXP (owner) | Q4.2 |
| J4-S4 | `ShopOrderResolver.removeCouponCode` (470) | found | `order-promotion`: coupon mentions (337 for `couponCode` overall) | SRC; EXP (owner) | Q4.1 |

**Corrections found while reading source (do not need an expert).**
- The earlier draft wrote `ShopOrderResolver.setShippingMethod` for J1-S2. The resolver method is `setOrderShippingMethod`; `setShippingMethod` is the `OrderService` method (`order.service.ts:1311`). The J1-S2 row above uses the resolver names.
- `promotion.e2e-spec.ts` is listed in section 5 as a J4 driver, but a name search finds none of `applyCouponCode`, `adjustOrderLine`, `removeOrderLine` in it. It is likely a driver for admin promotion management, not for J4. It stays in section 5 as "to be confirmed or removed by the journey owner" and is not removed by me.

**C1 (every entrypoint is in the TypeScript Program), evidence only.** The resolvers are not exported from `index.ts`. By reading, they are reachable through `index.ts`, `bootstrap.ts` (which loads `./app.module.js` with a dynamic `import()` at line 225), `app.module.ts`, `api/api.module.ts` and `api/api-internal-modules.ts`, which imports `ShopOrderResolver`, `OrderResolver`, `ShopAuthResolver` and `DraftOrderResolver`. TypeScript normally resolves a string-literal dynamic `import()` into the Program, but this had **not** been checked with the compiler when this paragraph was written. **Exploratory record (2026-12-10, `check-c1.mjs`, `env-record/check-c1.json`, `ENVIRONMENT_RECORD_vendure.md`):** all 19 entrypoints of R3 were found in the Program, each exactly once (C1); `packages/core/dist` was absent at check time and the Program held 0 e2e, spec or dist files (S5, checked before the core build); 5,901 imports of the scope files were seen and 0 were unresolved, 0 for `@vendure/common` (S4). These are records of an exploratory environment step, not a verdict and not a gate approval; the same checks are recorded again in the environment record of a gate run. If a resolver turns out not to be in the Program, S5 and the rule in 2.4 apply (the journey changes or is dropped before any run; the tsconfig is not extended).

**Questions for the journey owner (Vendure expert).** Answers are recorded verbatim in the confirmation record; a step is `EXP` only when its question is answered in writing.

- Q1.1 Is "add to cart" best represented by `addItemToOrder` alone, or by the pair of `addItemToOrder` and `adjustOrderLine`/`removeOrderLine` (the latter are in J4)?
- Q1.2 Is J1-S2 one step (set shipping address and method), two steps (address; method) or three (with `eligibleShippingMethods`)? In the usual storefront order, does the address come before the method, and is `eligibleShippingMethods` a step or a read? I did not guess the business order.
- Q1.3 Is `transitionOrderToState` to `ArrangingPayment` required before `addPaymentToOrder` in the default order process, or only in some configurations?
- Q1.4 Is "pay" best defined as `addPaymentToOrder` alone, or should the follow-on effects it triggers (customer addresses, unsetting the active order) be left out of the step definition?
- Q2.1 to Q2.2 Is verification part of the same journey as registration in the default configuration, or does it depend on `requireVerification`?
- Q2.3 Use `login`, `authenticate`, or both as one step?
- Q2.4 Are request and reset one step or two?
- Q3.1 Is J3 meant to start from an already placed order (set up by the spec) or from settlement? `settlePayment` applies to an authorized payment; confirm the intended starting state.
- Q3.2 Is moving a fulfilment through `Shipped` and `Delivered` one step (`transitionFulfillmentToState`) or two?
- Q3.3 Confirm that cancellation (`cancelOrder`, by order or by line) and refund (`refundOrder`) are distinct user-visible actions, with the boundary that cancelling can trigger a refund path while a refund is a separate admin mutation. The expert decides whether `settleRefund` and `cancelPayment` belong to J3.
- Q4.1 Is `removeCouponCode` part of J4?
- Q4.2 Are `adjustOrderLine` and `removeOrderLine` separate steps (as drafted), and is `removeAllOrderLines` out of scope?
- QX Is `promotion.e2e-spec.ts` a driver of any J4 step (see corrections above)?

**Owner answers received and accepted 2026-12-09.** The owner returned `bench/g1b-discovery/JOURNEY_OWNER_ANSWERS.md`, confirmed that the answers are their own, added a sentence on Vendure experience (local, non-production run to study the order, payment and fulfilment flow), and accepted that experience as sufficient for the journey owner role. The step list is now revision R3 (J1-S2 split, J2-S3 `login`, J2-S4 split, J4-S4 `removeCouponCode`, `eligibleShippingMethods`, `authenticate`, `removeAllOrderLines`, `settleRefund`, `cancelPayment` out of the step set, `promotion.e2e-spec.ts` not a J4 driver). Caveats kept on record: (a) the journey owner and the person accepting the qualification are the same person and no independent check was made; (b) two statements in the answers are not supported by my read of the source: cancel and refund both use `UpdateOrder` (not different permissions), and the main coupon driver is `order-promotion.e2e-spec.ts`, not `order.e2e-spec.ts`; neither changes a symbol or a step; (c) J3 starting state `PaymentAuthorized` and the side effects of `addPaymentToOrder` beyond the resolver were not checked by me; (d) C1 was unchecked by the compiler when this sentence was written (see the C1 paragraph above for the exploratory record of 2026-12-10). Effect: 19 steps, so at least 57 must-reach pairs; no seed has been drawn.

**What closes U14a.** Each of Q1.1 to QX answered in writing by the journey owner, each step marked `EXP` with the confirmed symbol, any change to the step list recorded as a new revision of this table, and check C1 recorded (an exploratory record exists from 2026-12-10; for a gate run it is recorded again in that run's environment record). Until then J1 to J4 remain proposed.

## 5. Ground truth: e2e specs per journey

### 5.1 Mapping (spec files at the pin, `packages/core/e2e/`)

| Journey | Spec files proposed as the driver | Exercised steps seen in test titles |
|---|---|---|
| J1 | `shop-order.e2e-spec.ts`, `order.e2e-spec.ts` (shop part), `payment-process.e2e-spec.ts` | add item, shipping, transitions, add payment; `order.e2e-spec.ts` has `settlePayment succeeds, onStateTransitionStart called` at line 472 |
| J2 | `shop-auth.e2e-spec.ts` | register, verify, login, password reset |
| J3 | `order.e2e-spec.ts` describe `fulfillment` (starts line 580), `order-fulfillment.e2e-spec.ts` | 'creates the first fulfillment' (626), transition to Shipped (791) and Delivered (823); `order-fulfillment` 'creates fulfillment based on args' (149), 'onFulfillmentTransition is called' (170), 'can prevent state transition' (175), 'throwing from createFulfillment returns CreateFulfillmentError result' (186) |
| J4 | `order-promotion.e2e-spec.ts`, `shop-order.e2e-spec.ts` coupon and line tests, and `promotion.e2e-spec.ts` (to be confirmed or removed by the journey owner: a name search finds none of the J4 mutations in it, see QX) | apply coupon, adjust and remove lines |

### 5.2 Rules for using a spec as step ground truth

- The mapping from spec test (by `describe` and `it` title) to journey step is written before coverage is collected by the step-map writer defined in 5.2a (for the first gate run: a person who has not seen the exploratory step maps or results), and committed with its hash.
- A test that exercises several steps is mapped to all of them but contributes must-reach symbols only to steps where it is the only test in the mapping that reaches that step's entrypoint; otherwise a step's coverage is whatever the step's dedicated tests executed (section 6.3).
- Tests that fail in the verification run (3.3 step 4) are excluded from ground truth, and the exclusion list is recorded. Any exclusion decided after seeing analyzer output is forbidden (S6).

### 5.2a Who writes the step map (S-A of commit 3b0f3c6 superseded by S-B on 2026-12-12; written for review, lock still DRAFT)

**Revision history.** Commit 3b0f3c6 wrote option S-A here: the journey owner chooses and signs the step map. The owner then judged that the journey owner, having seen the exploratory step maps, candidate counts, labels and results, is no longer suitable for this choice, and chose S-B for the gate run (DECISIONS row ca). **S-A is not used for this gate run.** The S-A text stays in git history (3b0f3c6) and in DECISIONS row bz; this section was replaced by a new commit and not edited in place.

- **S-B.** The step map of a gate run is written and signed (name, date, hash) by a step-map writer: a person who understands the Vendure flows of J1 to J4 and who has not seen the exploratory step maps, candidate counts, labels, runs, reports, draws or pools. The writer is not the analyzer author. The writer chooses one primary test per step from test names and the meaning of the step, as in 5.2.
- **What the writer receives:** the neutral list of test titles (describe and test titles of the candidate spec files in file order, with line numbers), an empty template of the 19 steps, and the step definitions of section 4 (entrypoint and meaning). Not this lock as a whole, not the environment record and not other files under `bench/`, because they contain exploratory counts and results. The neutral list holds no coverage, no candidate counts, no step purity result, no exploratory map and no analyzer output, and is kept outside the repository (U10); its hashes are in DECISIONS row bz. The writer's written statement of what they have and have not seen is recorded with the signature.
- The step maps chosen by the analyzer author for the exploratory runs are not the default and are not used for a gate run unless the writer independently chooses the same test.
- One primary test per step, as in the lock until now. No fallback test rule is added. If the chosen test cannot run (it fails in the run of 3.3 step 4, or it cannot run in its place in the sequence), the run stops and the problem is recorded; the owner decides before any coverage is measured.
- The journey definitions (step list R3) stay as the owner declared them. S-B changes only who writes the step map.
- **No person is named.** Until a person who meets this description is named, G1b stays DRAFT: no gate sample is drawn and no gate coverage is collected. Who qualifies, and how this is checked beyond the writer's own written statement, is not decided here (the lock accepted the journey owner's qualification without an independent check, see 4; the same limit applies).
- Not decided here: the choice of the baseline tests (6.4a); whether giving the neutral list to another person raises the question of U18 (see 13.2).

### 5.2b AI step-map writer (owner choice, 2026-12-12; exception to S-B for a future amended run)

The owner asked for a new chat using a different configured model (for example GPT-6.1) to write the step map. This replaces the **person** requirement of S-B in 5.2a for a run explicitly declared to use this exception. It does not make the AI chat a person or a Vendure expert, and does not satisfy the original S-B independence claim. This decision was made after the exploratory maps and results were seen. It does not lock this DRAFT, authorize a gate draw, or authorize coverage or analysis.

The writer must be a new chat with no inherited conversation context. It receives only the pinned Vendure checkout's relevant e2e spec files, neutral definitions of the 19 R3 steps, and an empty step-map template. It must not receive the exploratory maps, candidate counts, labels, draws, coverage, analyzer output, or the rest of this lock. It chooses one primary test per step from the source, records the exact spec path, describe path, test title and source line, and reports uncertainty rather than guessing. The coordinating session checks format and exact title matches, not semantic suitability. The writer states its configured model as presented to the coordinator, its own model statement, the files it opened, the date, and whether it saw excluded material; these statements and the separation of chats are recorded but cannot independently prove blindness or domain expertise.

The completed map, input manifest and statement are hashed before gate coverage. To obey U10, the full map (which contains Vendure test-title text) and statement stay outside the repository; only their hashes, the input manifest of file paths and hashes, and a sanitized map of step ID, spec file and test-start line are committed. This is the 5.2b exception to the full-map commit sentence in 5.2. The owner reviews the map for completeness without replacing individual choices after seeing coverage; any correction is a separately recorded finding, not a silent edit. **Owner delegation 2026-12-13:** the coordinating Codex chat performed the narrow, non-blind completeness check recorded in `ai-step-map/COMPLETENESS_REVIEW.md`; it did not change the map, act as A1 reviewer R, or provide human Vendure review. Every report using this exception says that the map was chosen by an AI chat after an amendment adopted after exploratory results, not by a person blind to those results. S-B remains the rule for runs not explicitly declared to use this exception. No baseline-test choice is made by this section.

### 5.3 Known weakness stated in advance

Many Vendure e2e files are stateful sequences (later tests rely on earlier ones, shared database). A single test often cannot be run alone. So step-level isolation is not a given (section 6.3).

## 6. V8 coverage protocol (reachability evidence only)

### 6.1 What coverage is

Function-level V8 coverage (`NODE_V8_COVERAGE` or `v8.takeCoverage`) with swc-transformed code mapped to source through source maps, restricted to files in scope (section 2.2). Output per step: the set of source functions that executed at least once. This is a **reachability** fact.

### 6.2 Reachability is not user impact

| Coverage can show | Coverage cannot show |
|---|---|
| A function executed at least once while the step's tests ran (a lower bound on what the tests touched). | That changing the function changes what the user experiences. A logging helper executes in every checkout; editing its message does not change the checkout result. |
| That a function did not execute in this scenario (supports "not reached", for this data and configuration only). | Dispatch targets, configuration combinations or error paths the tests did not take. |
| Source-mapped locations, where maps resolve. | Anything swc inlines or renames without a map entry; class field initializers run at module load (attributed to module load, not to the step). |

Two separate concepts are kept apart in every table and metric of this protocol:

- **Reachability**: from coverage, mechanical, no judgment. Used for must-reach symbols (G1b-1), candidate pools and the "unrelated" category.
- **User impact**: a judgment by the independent labeler about whether the change can alter the behavior or result observable at the step (API response, persisted state, emitted side effect, state-machine outcome). It is never derived from coverage alone (section 7.4).

A covered symbol is therefore never labeled impacted automatically. G1b-1 is a reachability recall; it is not reported or interpreted as the rate of correct user-impact predictions.

### 6.3 Per-step isolation: mechanism M-a first

M-a: call `v8.takeCoverage()` in a vitest setup hook at the start and end of each test (and each `beforeAll`), so each step's tests produce their own coverage delta; `beforeAll`/`beforeEach` work is written to a separate **setup bucket**, not to the step.

M-a is accepted only if all four objective checks pass in the dry run of the environment step (3.3). The checks are written now; the outcomes are recorded, not argued afterwards.

| Check | Procedure | Pass |
|---|---|---|
| I1 Isolation | Choose, before running, two tests in one spec whose first-order code differs (for example one only calling `settlePayment`, one only calling `addFulfillmentToOrder`). Compare their deltas. | A function executed only in test A appears only in A's delta, and the boot-only delta (server start, no test body) contains no test-body function. |
| I2 Carry-over | Run the spec file once whole and once with the later test alone where the spec permits. | Differences are explained entirely by state the later test needs from earlier tests; the delta of the later test contains no function from the earlier test's own body. If the later test cannot run alone, its predecessors' setup is placed in the setup bucket and excluded from the step. |
| I3 Source maps | **I3a:** seeded sample of 30 mapped covered functions (seed fixed before running) mapped back to TypeScript. **I3b:** every in-scope covered function that is unmapped is classified by cause (section 6.6). | **I3a:** each of the 30 resolves exactly, by the TypeScript AST of the pinned source, to a function-like declaration at the mapped line with the same name, or under one of the three further statuses of 6.3a, each reported separately (30 of 30). **I3b:** a step fails I3 if any unmapped function written in `src` has no tool-side explanation. The unmapped share `u` is reported per step and per file group. Any numeric cap on `u` is not set yet; it is set only after the dry run and registered before the draw (U15a). |
| I4 Repeatability | Three full runs with identical commands. | A function is a must-reach candidate only if it is in the step's delta in all three runs. The union-minus-intersection size per step is reported. |

M-b (run selected tests with `-t`, whole-process coverage) is an experiment only. It is **not** presumed to isolate steps, because earlier tests still run and mutate shared state. It may be used only if it independently passes I1 to I4.

**Fallback.** If M-a fails any check and no other mechanism passes, per-step must-reach cannot be claimed. A journey-level fallback is **not** applied automatically. It requires a separate, owner-approved protocol amendment, written and committed before any measurement, which (a) changes the must-reach unit from (journey, step, symbol) to (journey, symbol), (b) re-registers every dependent metric and threshold, and (c) states that results are not comparable to the per-step metrics. No result from journey-level data may be described as per-step verification.

### 6.3a Further matching statuses for I3a (U23, U23a)

Accepted by the owner on 2026-12-10 (DECISIONS rows y and z); the text was moved here on 2026-12-12 (DECISIONS row bx). The original table in 13.2 stays as the history. The lock remains DRAFT, and the owner has not ratified this text as a gate rule. I3a counts a sampled function as resolved when it is `exact` (the description in the I3 row) or has one of the three statuses below. Each status is reported on its own line and is never merged into `exact`; the requirement stays 30 of 30.

- `matched-decorator-position` (U23). TypeScript emits a wrapper named `__decorate.<x>` around an arrow function written inside a decorator, so V8's name never equals a source name. Such a function counts as matched when a function-like node inside a decorator covers the mapped line.
- `matched-reexport-getter` (U23a). V8's name is `get` and the mapped line lies inside an `export ... from` declaration (a getter generated by TypeScript, with no function in the source).
- `matched-implicit-constructor` (U23a). V8's name equals a class name, that class has no explicit constructor, and the mapped line lies in the class head (from its first decorator or modifier up to, not including, its first member).

No rule matches accessors by name: the cases first read as accessors were re-export getters. Caveat kept on record: U23a was written after the failures were seen and was tested on the same sample (seed 7, a dry-run seed that is not a gate seed), on one seed only, so the all-pass result of the exploratory runs is not an independent confirmation. These rules have not been applied to any gate run. **I3a handling decided 2026-12-12 (owner choice H1, DECISIONS row cv, made after seeing the H3 list of row cu):** I3a stays at 30 of 30 for this gate run. If the gate sample contains a function that is not counted as resolved, the run stops and the failure of I3a is reported; the sample is not drawn again to avoid it, and the earlier 12 of 12 result is not used. A matching rule written from the 20 cases seen would be an adjustment after the data: 3 are enum functions with no source function, and the other 17 need a position rule tight enough not to match wrongly when several functions share a line, which H3 did not show. Afterwards the converter may be changed and checked in a new, separately registered run; the result of the stopped run stays as it is. A change of the converter's matching before the gate run is not covered by this decision.

### 6.3b I3a and u when a run has two coverage roots (owner choices Q1b, Q2a, Q3a, Q4, 2026-12-12; DECISIONS row dp)

Written for review after the dry run attempt1 and its read-only investigation (`bench/g1b-discovery/REPORT_ws_root_unmapped_investigation.md`, DECISIONS rows dn and do). The lock stays DRAFT and the owner has not ratified this text as a gate rule. A "root" is the scope root used for one conversion of the coverage: the pinned clone's `packages/core/src`, and, when a workspace copy runs the tests, the copy's `packages/core/src`. Why it matters: in attempt1 every mapped key came from the clone root, and the workspace root had 12 scripts without a source-map entry.

1. **I3a is assessed for each root separately** (Q1b). The pool of a root is its mapped functions as 6.3a already defines the pool (steps and gap bucket), counted under that root.
   - Pool of 0: the result for that root is **not applicable**. It is not a pass and not a fail, and it is never counted as satisfying I3a.
   - Pool of 1 to 29: there are too few functions for a sample of 30. The run stops and reports missing data; no smaller sample is taken and no pool is widened to reach 30.
   - Pool of 30 or more: exactly 30 functions are drawn with the I3a seed and every one must be resolved under the statuses of 6.3a (30 of 30, H1). If one is not, the run stops and reports an I3a failure; no new draw, no smaller sample, no earlier result is used in its place.
   - If no root has a pool of 30 or more, I3a cannot be evaluated and **the gate run stops** (owner, DECISIONS row dq): no claim that I3a passed, no widening of a pool, no reduction of the sample.
2. **u is reported for each root, step and run** (Q2a), as the converter computes it. The value is written as it is: attempt1's workspace root has u = 1.0 for the four `order-promotion` steps because it has no mapped keys, with the cause recorded (26 functions in 12 scripts without source-map entry, loaded by the test runner through the spec's relative imports, the same 26 as in the exploratory in-place runs). No maximum over the roots is used as the figure of a step, and no u is used to approve a baseline or to read gate candidates. The `unmappedShare_u` field of the merged files written by the dry-run merge script is such a maximum; until that script is changed by a separately registered step it must not be quoted as the u of a step, and the per-root fields next to it are the ones to read.
3. **No cap on u is chosen here.** If a cap is set later (6.6), the text must say how it applies to two roots before any sample is drawn.
4. **The 12 scripts without a source-map-cache entry stay an unmapped class with a stated cause** (Q3a): "loaded by the test runner without a source-map-cache entry". They remain in the I3b exclusion of candidates as before. No converter extension is made.
5. **attempt1 and all its hashes stay as recorded** (Q4). Any recomputation of a table under points 1 to 3 is a separately registered reading of the stored data, registered before it is made. No test is rerun, no converter is changed, no gate coverage is taken, nothing is pushed.

### 6.4 Must-reach definition, fixed before measuring

Must-reach is the plan's definition, unchanged: for each step, at least 3 functions in the production scope that executed in that step's coverage (delta from 6.3, intersected over three runs).

**Amended 2026-12-10 (U24, owner accepted): the setup-bucket part of this exclusion is replaced by the boot entry plus a named read-only baseline test; the accepted text is in 6.4a (moved there on 2026-12-12, DECISIONS row bx). Step purity (U25) is in 6.4a as well.** Original text follows and is kept as the history of this paragraph. One pre-registered exclusion for symbols that every step executes: a function is excluded if it appears in the boot-only baseline delta or the setup bucket of the journey (server boot, configuration load, database connection setup, logger construction). No other exclusion applies. In particular, **no distance filter** is used: the earlier proposal of a minimum of two hops from the entrypoint was rejected by the owner (U6).

Selection among more than 3 candidates in a step uses a seeded draw with the algorithm and seed in 7.2 (seed 20261210). The hop distance (shortest static call-edge distance from the step entrypoint, from the source, not from ImpactGraph output) of every selected symbol is **recorded and reported separately**; it plays no part in selection or pass/fail.

If a step has fewer than 3 must-reach symbols after exclusions, it is reported with its actual count and does not count toward the three-journey minimum (S2).

### 6.4a Infrastructure baseline and step purity (U24, U24a, U25)

Accepted by the owner on 2026-12-10 (DECISIONS rows y, z and ab); the text was moved here on 2026-12-12 (DECISIONS row bx). The rows in 13.2 stay as the history. The lock remains DRAFT, and the owner has not ratified this text as a gate rule.

1. **Infrastructure baseline (U24), replacing the whole-spec setup-bucket exclusion of 6.4.** Reason found in the data: a spec file has many `describe` blocks whose `beforeAll` runs the same operations, so the union of all gaps contained every function of a step, including its own resolver (J1-S1 and J1-S2a had no candidate). Rule: the excluded set is the boot entry plus the delta of one named read-only baseline test with no step logic, taken in all three runs; the candidates are the intersection of the three step deltas minus that set. The baseline test of each spec is chosen and named BEFORE measuring, and the owner approves the choice. The rest of 6.4 is unchanged (at least 3 functions per step, seeded selection, hop distance reported separately).
2. **Spec without a read-only test (U24a).** When a spec has no read-only test (`order-promotion.e2e-spec.ts` has none), the baseline test may be taken from three runs of another spec, while the boot entry still comes from the runs of the spec itself; the source of the baseline is written to the summary (`baselineFrom`). Known cost, kept on record: the other spec has a slightly different server configuration, so a few infrastructure functions may stay or be removed wrongly. The owner may instead require a read-only test added to a copy of the spec outside the Vendure tree. **Amended 2026-12-12 (6.4c, DECISIONS row cq):** this point covers every spec without a read-only test, which are `order-promotion` and, per the AI proposal of 6.4b, `shop-auth`; borrowing is not approved for the gate; the copy option was then chosen in 6.4d (P1b, P2b, P3a).
3. **Step purity (U25).** (a) A step-map key matches one test by its exact name, and the script stops if a key matches other than exactly one test (matching by prefix had merged two tests). (b) For every step, the presence of other steps' entrypoint functions in its delta is checked and reported (three runs). (c) For a step that has no clean normal-path test, the functions executed by the other steps listed for it (the intersection of three runs of each) are subtracted from its candidates (`must-reach.mjs --subtract-config`); such a step is reported as "impure, cross-subtracted", and the report states that the subtraction can remove functions that are legitimately shared with those steps.

**Not part of this rule and still open.** Which test is the baseline of each spec, and which test is the step map entry of each step: the choices made so far were made by the analyzer author for the exploratory runs and were not reviewed by anyone (13.2, rows U24 and U25; ENVIRONMENT_RECORD_vendure.md). For the step-map tests, 5.2a (S-B, written for review) says a step-map writer who has not seen the exploratory maps or results chooses and signs them; the baseline tests are covered by 6.4b (owner choice B1, written for review).

### 6.4b Who proposes the baseline tests (owner choice B1, 2026-12-12; written for review, lock still DRAFT)

- The AI chat that wrote the step map (5.2b) is asked, in a separate task, to propose one read-only baseline test for each spec file that contains a selected step test (`shop-order`, `order`, `order-promotion`, `shop-auth`). The proposal and its report are separate files; the locked step map is not changed. The chat receives only the seven pinned e2e spec copies, the step definitions and an empty template: no coverage, no candidate counts, no analyzer output, no labels, no draws and no exploratory baseline choice.
- This is an **AI proposal, not a human confirmation**. The owner approves the baseline tests before coverage, as U24 already says. The proposal file and report are hashed before the owner reviews them.
- `order-promotion` has no read-only test of its own (U24a). Owner choice: borrow the baseline test from another spec (`baselineFrom`), not add a test to a copy of the spec. The chat names the borrowed test and states the limits it can see from the source (the two specs' server setup differs); these limits are disclosed wherever results for the steps of that spec are read. **Superseded in part on 2026-12-12 (6.4c): borrowing is not approved for the gate.** The text stays as history.
- Nothing here selects a test, runs coverage or approves anything. Until the owner approves the baseline tests, they remain open. (Update 2026-12-12: two are approved, two are not; see 6.4c.)

### 6.4c Owner decisions of 2026-12-12 after the hook-boundary dry run (DECISIONS rows cq, cr; written for review, lock still DRAFT)

The dry run (`ai-baseline/hook-borrow-results/REPORT.md`, row cp) was descriptive and set no acceptance rule. The owner read it and decided:

1. **Approved as the baseline for the gate run:** `shop-order` test at line 205 (for the steps of `shop-order`) and `order` test at line 227 (for the steps of `order`). Basis: the test body calls none of the 19 entrypoints, and in the dry run (A2) no entrypoint was in the delta of either test in three recorded runs. The `shop-order` line 205 test creates a session, which is recorded here. I1 to I4 are checked again at the gate run; the dry run is not gate evidence.
2. **Not approved:** the baseline of `order` line 227 borrowed for `order-promotion` and for `shop-auth`. Basis: the setup of the specs differs, and a spec's own hooks that run in the delta of its tests cannot be subtracted by a donor from another spec. It does not rest on which candidate table looked better.
3. **Rule amendment for `shop-auth` (written first).** U24a (6.4a point 2) is read as: when a spec has no read-only test of its own, the borrowed baseline is not used for the gate. The specs concerned are `order-promotion` and, per the AI proposal of 6.4b (not a human confirmation), `shop-auth`. For them the option in 6.4a point 2 of a read-only test added to a copy of the spec outside the Vendure tree is **prepared** (`PROPOSAL_baseline_copy_and_i3a.md`, section 3): it is not chosen and no copy exists. Until the owner decides, 9 of the 19 steps have no approved baseline (J1-S1, J4-S1, J4-S2, J4-S4, J2-S1, J2-S2, J2-S3, J2-S4a, J2-S4b), and gate coverage for them does not start.
4. The shared test of J1-S1 and J4-S2 (row ch) is unchanged by this.

### 6.4d Read-only baseline tests in a workspace copy: choices P1b, P2b, P3a and the checks of the copy (owner, 2026-12-12; DECISIONS row cx; written for review, lock still DRAFT)

Applies to `order-promotion` and `shop-auth` (6.4c). Options and facts: `PROPOSAL_baseline_copy_P1_P7.md`. Fixed here **before any test is written**. The content of a test that does not exist yet is not approved by this section.

**Choices**
1. **P1b.** One added baseline test in each `describe` block that holds step tests: 2 for `order-promotion` (blocks `coupon codes` and `default PromotionConditions`), 3 for `shop-auth` (blocks of the deferred-password creation, the password reset and the registration without email verification). The added test is the **last** item of its block, after any nested block, so it cannot change the state the earlier tests use. It receives the block's own `beforeEach` and `afterEach` hooks; no call to the logout helper or to anything else is added to the test body for the sake of matching a hook.
2. **P2b.** A separate workspace copy outside the pinned Vendure clone, keeping the relative path structure of the files the two specs need. Its files are compared by hash with the pinned source. Only the tests above are added, to the copy. Imports and build are checked in a preflight; if they do not resolve, the work stops and is reported. No other option (alias, file in the clone) is taken afterwards, and nothing is chosen after seeing coverage.
3. **P3a.** The body of an added test only calls queries through the existing client and asserts on the result: no mutation, no login, no data creation. The blocks' existing hooks still run and are recorded on their own. A query can create a session in the background (as the `shop-order` line 205 test does); if that happens it is stated, and the test is not called free of side effects.

**Checks of the copy (all fixed now; any failure stops the work and the lap is recorded as void, with no change of choice after seeing coverage)**
- C1. The pinned clone is at commit `13b5a596ca20c251c4e0005a091cc2d7354021e3` and its tracked files are unmodified; the workspace is a separate folder.
- C2. A manifest lists every file of the workspace with the hash of the pinned file it was copied from; every copied file except the two specs is byte-identical to its pinned source. The manifest is hashed before the tests are added.
- C3. Each of the two specs, with the added blocks removed, is byte-identical to the pinned spec (hash recorded); the diff consists only of the added lines (hash recorded); exactly 2 tests are added to `order-promotion` and 3 to `shop-auth`.
- C4. Each added test is the last statement of the callback of its block (checked on the syntax tree).
- C5. The test list of each copy equals the pinned list plus the added tests; names are unique.
- C6. A mechanical scan of the added lines finds no mutation document, no login call, no anonymous-user helper and no data-creating helper, and finds at least one assertion; the scan result and the list of calls are recorded. Who reads the test is P5, still open.
- C7. Preflight: the workspace specs are collected by the test runner without a module-resolution or build error, and `@vendure/core`, `@vendure/testing` and the other packages resolve to the same built files as the pinned clone or to files shown identical by hash. If not, stop and report.
- C8. For each added test the hooks that run for it are listed, and any server-side effect seen (a session, a request log entry) is reported, not assumed absent.
- C9. The step tests of a changed spec are collected in three runs from the workspace copy, in the same run as the added test (U24); the recorded exploratory runs are not reused.

**P4a and P5b: see 6.4e.** **Update 2026-12-12 (DECISIONS row dq):** P7 was run as dry run attempt1 (rows dk to dp) and the five added tests are approved as the baseline choice for the gate run in 6.4f; the earlier sentence that the 9 steps have no approved baseline no longer holds.

### 6.4e Who writes and who reviews the added baseline tests: P4a and P5b (owner, 2026-12-12; DECISIONS row cy; written for review, lock still DRAFT)

1. **P4a.** The AI chat that wrote the step map (5.2b) is given a separate package and proposes the text of the added tests from the two spec copies and the locked rules P1b and P3a (6.4d). It is not given coverage, candidate counts, analyzer output, labels, draws, earlier baseline choices or results, and it does not change the step map. It writes proposals as text only; it creates and edits no spec. The proposal files are hashed **before** the review. The package is outside the repository (it holds Vendure spec copies); only hashes and counts are committed.
2. **P5b.** The coordinating session reviews each proposed test as a diff against the pinned spec, against P3a and checks C1 to C9 of 6.4d, then presents the concrete content to the owner, who approves it before use. This is a review by an AI session, **not a confirmation by a Vendure expert**. A test that cannot be shown to consist of queries and assertions only is returned as not passed; it is not repaired quietly to pass a check. The proposing chat may mark a block "not possible"; that is an acceptable answer and leaves that block without a baseline.
3. I (the analyzer author) write no test and make no review decision.
4. Nothing is written in the pinned clone; no preflight, coverage, draw or push happens before the owner approves the concrete tests.

### 6.4f Approval of the five added tests as the baseline choice for the gate run (owner, 2026-12-12; DECISIONS row dq; written for review, lock still DRAFT)

1. **What is approved.** The text of the five added read-only tests (proposal `test-proposal.json`, sha256 `c1014e5f249939a458c49e63caca69c1bafe3e5889e3c23a8d3fc09f9aef3049`, text approved for building the copy on 2026-12-12 under 6.4e) at the locked positions of 6.4d, is approved as the baseline choice of the gate run for these steps: block 1 for J4-S1 and J4-S4, block 2 for J1-S1 and J4-S2 (both in `order-promotion`), block 3 for J2-S1 and J2-S2, block 4 for J2-S4a and J2-S4b, block 5 for J2-S3 (all in `shop-auth`). With the approvals of 6.4c for `shop-order` and `order`, every step now has a chosen baseline.
2. **On what the approval rests, and on what it does not.** It rests on P3a and the checks C1 to C9 of 6.4d (C1 to C6 and C7 recorded in DECISIONS rows de, di and dj; C8 and C9 observed in dry run attempt1, row dn), on all five tests passing in each of the three runs of their spec, and on the delta of each test containing none of the 19 entry points in any run. It does **not** rest on the number of candidates of table E4, and nothing in this approval says that a baseline is better because it leaves more or fewer candidates.
3. **Reported and kept in the record, not removed.** (a) Block 2 sits in a block whose hook performs a logout, and its delta contains the two logout resolver functions and the session-cache invalidation functions in all three runs; blocks 1, 3, 4 and 5 do not. (b) For J4-S4 the intersection of the step's own functions differs by 3 functions from the exploratory runs (the other eight steps are equal). (c) No session-creating function appears in the delta of any of the five tests; server state is not shown by coverage. (d) The approval is of the baseline choice only; it says nothing about candidates, impact accuracy or the dry run's I3a and u, which are read under 6.3b.
4. **The gate run still checks I1 to I4 and H1 on its own new data** (6.3a, 6.3b); if one fails the run stops and the failure is reported.
5. **Mechanics, my wording for review (not the owner's):** the gate workspace must pass C1 to C6 and the byte-by-byte manifest check of the dry-run tooling before the run, and any change of a test text, its position or a workspace file after this approval needs a new approval.
6. Not done by this approval: no sample is drawn, the analyzer is not run, no gate coverage is taken, nothing is pushed, and the lock is not ratified.

### 6.5 Independence

Coverage collection may use the existing e2e tests or a minimal coverage-only helper (for example the vitest setup hook of M-a). Such a helper must not invoke ImpactGraph, modify analyzer behavior, or introduce a separate benchmark driver; it must be documented and must preserve the pinned source scope. This matches IMPLEMENTATION_PLAN 4.2 and does not relax S11 or U12, which forbid any substitute for the official analyzer pipeline.

Coverage and must-reach lists are produced before the analyzer runs on Vendure, by scripts that do not import ImpactGraph, and are committed with SHA-256.

### 6.6 U15: source-map acceptance (owner decision 2026-12-07: option C with D)

Status: the owner chose **option C together with option D** on 2026-12-07. I3a stays at 30 of 30 exact. No numeric cap on the unmapped share is set; that sub-decision (U15a) is made only after the dry run has measured `u` and the causes, and is recorded in docs/DECISIONS.md before the must-reach draw and before any analyzer output exists. The options table and analysis below are kept as the record of what was considered.

**Definitions (proposed, to be fixed with the choice).**

- *In-scope covered function*: a function with execution count above zero in the step's delta (6.3) whose script is a transformed file of the pinned `packages/core/src` tree. Scripts from `node_modules`, `e2e/`, the vitest runtime and swc helper modules are out of scope and are not part of any share below.
- *Unmapped*: an in-scope covered function for which no source-map entry resolves to a function-like node of the pinned TypeScript source (no mapping, a mapping outside `src`, or a mapping to a non-function node).
- *Unmapped share* `u` of a step = unmapped in-scope covered functions / in-scope covered functions of that step. It is computed per step and per file group, never only as one global number, because a global value can hide a step with a high `u`.

**Why `u` matters for G1b (and why it does not simply scale the result).**

1. **G1b-1 (reachability recall).** Must-reach symbols are drawn only from mapped functions, so an unmapped function can never be a must-reach symbol. If the whole executed set has recall `R_full` and the mapped subset has recall `R_mapped`, then `R_full = (1 - u) R_mapped + u R_unmapped`, so `|R_full - R_mapped| = u |R_unmapped - R_mapped| <= u`. The measured recall can therefore differ from the recall over everything the step executes by at most `u` (a worst-case bound, reached only if the analyzer is perfect on one group and fails on the other). The bound matters only when the measured value is within `u` of the 75% threshold. It is a bound on pool bias, not on sampling noise: with at least 3 symbols in each of 19 steps (J1 5, J2 5, J3 5, J4 4), at least 57 pairs, one miss moves G1b-1 by about 2 points, which is larger than the bias bound for small `u`.
2. **Selection bias (more important than the size of `u`).** What matters most is which functions are unmapped. If they are systematically one kind (class field initializers, decorator-wrapped methods, arrow functions assigned to fields), the pool is skewed toward plain functions that the analyzer may handle better, and G1b-1 is flattered without any dishonest choice. A small `u` concentrated in one kind is worse than a larger `u` spread evenly.
3. **Candidate pools and labels.** The `reachable` column (7.4) and the "unrelated" category (7.2) use "not executed". An executed but unmapped function can make a change look not executed, and an "unrelated" candidate wrongly look unrelated. This does not affect G1b-1 but affects G1b-2, G1b-4 and the labels.
4. **Repeatability (I4).** Unmapped functions drop out of the three-run intersection unpredictably only if mapping is unstable; I4 and I3 are checked together.

**Options for the acceptance rule.**

| Option | Rule | Effect on G1b-1 and must-reach | Cost and risk |
|---|---|---|---|
| A. Report only (current draft) | I3a: 30 of 30 sampled mapped functions resolve exactly. `u` and its causes are reported; no acceptance rule on unmapped. | No guard against skew in which functions are visible; the bound above is only reported afterwards. | Cheapest. Risk: a skewed pool is discovered after the draw, when changing anything is forbidden by S6. |
| B. Fixed numeric cap on `u` (for example per step) | I3a plus `u` at most some value `c` for every step and file group, else stop. | Bounds pool bias by `c` and shows the margin to 75%. | `c` has no basis today: nobody has measured `u` or its causes, so any number is arbitrary (the owner's objection). Too tight stops for harmless generated code; too loose protects nothing. |
| C. Cause-based acceptance, no numeric cap | I3a plus I3b: every unmapped in-scope covered function is classified by cause (tool-generated code with no source counterpart, versus a function written in `src`). All of them if there are at most 200, otherwise a seeded sample of 100. The step fails I3 if any unmapped function written in `src` exists in the classified set with no tool-side explanation. Files that contain such a function are excluded from the "unrelated" pool and from must-reach, and the exclusion list is recorded. | Targets the actual risk, selection bias: a function that exists in the source and executes but cannot be seen is a defect of the mapping, not a harmless gap. A step with only tool-generated unmapped code is unaffected. | More work for the reviewer, and "tool-generated" needs an objective test (no corresponding function-like node in the source at any line of the file). A step could fail on one stray function, so the owner should confirm that "any" is the intended strictness. |
| D. Calibrate after the dry run, then register | Run the dry run (3.3), measure `u` per step and per file group and its causes (no analyzer involved), then the owner sets option B's cap, or accepts option C, and records it in docs/DECISIONS.md **before** the must-reach draw and before any analyzer output exists. | Same as B or C, with the numbers grounded in data. | The owner sees `u` before choosing the cap, but only the mapping quality, never an analyzer result, so it does not touch S6. The cap must still be written down before the draw. |

**Chosen (owner, 2026-12-07): C together with D.** Keep I3a at 30 of 30 exact. Add I3b (causes of every unmapped in-scope covered function). Choose the numeric cap, if the owner wants one at all, only after the dry run has produced `u` per step and the cause breakdown, and register it before the draw. Report `u` per step next to G1b-1 and state the worst-case bound `u` explicitly, never as a correction factor. **Registered 2026-12-13 (row dt):** I3b is assessed for each root; at most 200 unmapped in-scope functions are all classified, more than 200 gives exactly 100 drawn once with seed 20261214, no new draw; the sampling key is the V8 identity of the function and never contains the cause (7.2).

**Order and mandatory stop for the cap (owner, 2026-12-13; DECISIONS row dy; written for review).** In the gate dry run u is recorded for each conversion (spec, run, root) and step, as the converter wrote it, with 1 and null kept, together with the I3b identity count and its basis and the causes; no maximum over roots, runs or steps is made, the exploratory 2% is not applied and no cap is set to match a value already seen. After the result of the dry run is locked (hashes in a DECISIONS row), the run stops. The owner then decides a cap or "no cap" in one DECISIONS row with a reason; that row contains the sha256 of the locked u report and exactly one `u-decision: no cap` or `u-decision: cap <number>` (a cap also its application to each root, to a root of pool 0 and to a null u, 6.3b point 3). `must-reach.mjs --mode gate` and `draw.mjs` for the gate must-reach draw refuse without that row, and refuse a cap row until a script step that applies a cap to two roots is registered with its selftest. The report template is `TEMPLATE_gate_dry_run_u_report.md`; the report is made by `u-report.mjs`. **Two ways past the stop closed (row dz):** `u-report.mjs` makes no report unless the I3a record says the run continues and covers exactly the conversion files given, with their hashes; and the decision row counts only when it is in the commit HEAD with the text read from disk.

**Status of the numeric cap (added 2026-12-12).** The 2% cap of row U15a-decided in 13.2 (DECISIONS row ac) was decided for the exploratory runs only and is NOT a condition of any gate run. The owner sets, and records before the must-reach draw, a numeric cap for a gate run (or none) after seeing that run's own measurements. The matching rules of 6.3a and the baseline and purity rules of 6.4a are recorded in their own sections.

**What this changes (applied in this draft).** I3 gets a part b; 3.3 step 3 and the environment record add `u` per step with causes; 7.2 adds the "files with unexplained unmapped functions are excluded from the unrelated pool" rule; the dry run (still not authorized for a gate run; the exploratory dry run was done on 2026-12-10, see 3.3) gains one output file `coverage/unmapped-causes.json`. No numeric threshold of IMPLEMENTATION_PLAN 4.2 changes.

## 7. Labeled changes and expected impact

### 7.1 Composition (IMPLEMENTATION_PLAN 4.2, unchanged)

At least 30 changes: 8 leaf utilities, 6 middle-layer services, 4 interface implementations, 4 types or interfaces, 4 cosmetic (comments or blanks only), 4 unrelated to any journey.

### 7.2 Candidate pools and the draw

A symbol is a candidate for a category by a mechanical rule written before the draw, computed from the pinned source and coverage with no ImpactGraph output:

| Category | Rule (summary) |
|---|---|
| Leaf utility | Function or method in scope with zero outgoing calls to other in-scope functions, reached (6.3) in at least one journey. |
| Middle-layer service | Method of a class in `service/services` or `service/helpers`, reached in at least one journey, with at least one in-scope callee. |
| Interface implementation | Method of a class that `implements` an interface or extends an abstract class declared in scope (for example a `*Strategy` or `PaymentMethodHandler` implementation). |
| Type or interface | Exported `interface` or `type` declaration in scope whose members are referenced by at least one reached function. |
| Cosmetic | A comment or whitespace insertion in a function reached in a journey. No behavior change. |
| Unrelated | Function in scope not reached in any journey and on no documented call chain from a journey entrypoint (documented by the labeler with the call-site list). Files that contain an unmapped in-scope covered function written in `src` (I3b) are excluded from this pool, and the exclusion list is recorded. |

Draw seeds (owner decision U7, new, not reused from P-B): **20261210** for must-reach selection, **20261211** for the labeled-change draw. Algorithm: sort candidates by (file path, symbol qualified name) using ordinal string comparison; generate a stream with the mulberry32 generator seeded with the seed (32-bit unsigned); partial Fisher-Yates shuffle; take the first k. The algorithm text, the seeds, the sorted candidate lists and their SHA-256 are committed **before** the draw. Pool sizes are recorded. A pool smaller than required is reported short, never padded (S7).

**Three further gate seeds registered (owner, 2026-12-13; DECISIONS row dt; written for review, the lock stays DRAFT).** The reserved values 20261210 and 20261211 stay as they are. Added: **20261212** for the review sample of 20 pairs, **20261213** for the I3a sample of 30 and **20261214** for the I3b sample. The algorithm is the one above for all of them. Never used before: not in any exploratory run, dry run or record; the burned exploratory seeds 20270101 and 20270102 and the dry-run seed 7 are not gate seeds.
- **Review sample (8.1, 8.2 step 4, 8.5).** Frame: every unique labeled pair as (change ID, step ID) from the labeler's file, taken after the labeler has finished and the file is hashed and before the reviewer sees anything; sorted by change ID, then step ID, ordinal; no stratification, no label value in the frame or the draw. Exactly 20 are drawn with 20261212. **If the frame has fewer than 20 pairs the run stops and reports that the sample is not sufficient; the sample is not reduced and is not then called a 20-pair check.** The frame hash, the algorithm text and the selection with its hash are committed before the file goes to the reviewer. The chains that use a dispatch hop or `not-executed` reachability are reviewed in addition, outside the sample and outside the denominator of 8.2 step 5.
- **I3a (6.3, 6.3a, 6.3b).** Seed 20261213 for every run and every root. The pool and its order are those the converter already computes and has locked (steps and gap bucket under that root, sorted by file and symbol by `sortCandidates`); this section creates no other order. Pool 0 not applicable, 1 to 29 stop and report, 30 or more draw exactly 30 and need 30 of 30 (6.3b). The converter takes the seed as `--i3-seed`, so the seed is registered before any gate coverage is converted.
- **I3b (6.6 option C), for each root.** The sampling key is the stable identity of the function as V8 reports it: the file relative to the scope root, the V8 start offset in the script (zero-padded to 10 digits so the ordinal order is the numeric order) and the V8 function name. **The cause is never part of the key**: it is a result of the classification, not an input of the draw. The frame is the distinct identities of the unmapped in-scope functions of that root and run, sorted ordinal. **At most 200: all are classified. More than 200: exactly 100 are drawn once with 20261214, no new draw.** (Wording of the key is mine for review: the owner named file, line and V8 name or identifier; the converter has no source line for a function without a source map, so the V8 start offset is used as the position, and a count by this key is larger than a count by file, name and cause: 39 against 26 in attempt1's workspace root.)
- **I3b list that is classified (row dv).** In gate mode the count of unmapped in-scope functions, the cause counts, the files and `needsHumanReview` all come from the same V8 identities as the sample; the count by the old grouping (file, name, cause) is written separately as `i3b.legacy` and is not used for any decision. When the frame has more than 200 identities, `needsHumanReview` and `srcWrittenFilesInSample` contain only identities of the 100 drawn, and `selected` carries the cause of each identity. If the same identity is seen with two different causes, the converter stops (exit 4), writes nothing and names the identity; no cause is chosen between them.
- **I3a across the roots of one run (row dw).** `i3a-across-roots.mjs` reads the gate-mode conversions of a run (one per spec, run and root) and writes one record with the sha256, pool, sample size and result of each, and the decision of the run. A pool of 0 is `not-applicable` (not a pass, not counted); 1 to 29 stops the run; 30 or more needs 30 of 30 and stops otherwise; if no conversion has a pool of 30 or more the run stops and I3a is not claimed. When it continues, the record lists the conversions that passed and the ones that were not applicable separately. It does not draw and does not read `u`. **Decided (owner, 2026-12-13, DECISIONS row dx): at least one root with a pool of 30 or more is enough for I3a to be evaluated (Q1b); every root with a pool of 30 or more must be 30 of 30; any root with 1 to 29 stops the run; a root of 0 is recorded as not applicable, is not counted as passed and does not stop the run when another root passed. No condition that every root must have 30 is added.** The u of each step and the I3b summary of each root, a root of pool 0 included, are kept in the record next to its I3a result and decide nothing in it; that I3a goes on does not mean that root was mapped well.
- **Script enforcement, registered (row du).** `draw.mjs` accepts the purposes must-reach, change-draw and review-sample, enforces the registered seed in gate mode (and k = 20 and at least 20 pairs for the review sample); the converter, with `--mode gate`, accepts only 20261213 and 20261214, stops on a pool of 1 to 29 (exit 2) and on an I3a that is not 30 of 30 (exit 3), and refuses a reserved seed in any other mode; `selftest.mjs` has cases for all of it.

### 7.3 What a change is

A mechanical edit recipe kept as data: file, line range, operation (for example "insert a comment on line N", "change the returned literal on line N"). No Vendure source text is stored. For impact categories the analyzer reads only a changed-symbol list. Applying a recipe to a working tree, if ever needed, happens on a scratch copy outside this repository and is never committed.

### 7.4 Expected impact: reachability and impact labeled separately

> Owner decision U16. IMPLEMENTATION_PLAN 4.2 originally defined a pair as impacted if the changed symbol executes in the step's scenario or the labeler documents a resolved call chain. The owner ruled that execution alone must not make a pair impacted. IMPLEMENTATION_PLAN 4.2 and docs/DECISIONS.md item u were amended on 2026-12-06 to the stricter definition below, so the three documents now agree. No numeric threshold changed.

For every (change, journey, step) triple the label file has two independent columns:

| Column | Source | Values |
|---|---|---|
| `reachable` | Mechanical, from coverage (6.3). Computed by script. | `executed` (changed symbol in the step's delta, all three runs), `not-executed` |
| `impact` | **Independent labeler only.** | `impacted`, `not-impacted` |

Plus for each `impacted`: `impact_basis` (what observable behavior or result changes, in one sentence), `chain` (symbol-to-symbol hops with file:line, from the changed symbol to the step entrypoint; required when `reachable` is `not-executed`, and when any hop is dispatch, naming the dispatch kind and the concrete target), and a `confidence` field the labeler may set to `unsure`.

Rules:

1. Coverage never sets `impact`. An executed symbol is `not-impacted` when the labeler documents why its change cannot alter the observable result (for example a log message), and `impacted` only when the labeler documents the observable effect.
2. A not-executed symbol may be `impacted` only with a documented resolved chain the tests did not exercise.
3. A cosmetic change (comment or whitespace) is `not-impacted` for every pair by construction. The labeler confirms the diff is cosmetic.
4. An `unsure` label is not silently resolved; it goes to the second reviewer and counts as a disagreement in 8.

Reachability-only metrics (G1b-1, and the table of executed-and-not-impacted pairs) are reported separately from user-impact metrics (G1b-2 to G1b-6, G1b-D) and the report never merges them.

## 8. Roles and review of expected impact before analyzer execution

### 8.1 Roles (three distinct functions; names are open, U3; assignment proposal in 8.3)

| Role | Does | Must not |
|---|---|---|
| Journey owner (someone who knows Vendure) | Confirms journey names, steps and exact entrypoint symbols; confirms that each symbol is in the TypeScript Program. | Label changes or review labels (unless also not the labeler, see below). |
| Independent labeler | Fills `impact`, `impact_basis`, `chain` for every drawn change. | Be the analyzer author. Be the second reviewer. |
| Second reviewer | Reviews a seeded sample of 20 labeled pairs (seed fixed before review) and every `chain` that uses a dispatch hop or `not-executed` reachability. Writes agree, disagree or unsure per pair. | Be the labeler or the analyzer author. |

The analyzer author (including me) may produce the mechanical parts (coverage lists, pools, the `reachable` column) and may not fill, edit or approve any `impact` value or review verdict. The labeler and the second reviewer must be two different people. The owner may serve as second reviewer only if they did not create the labels and understand the application. If no suitable people exist, stop at S3. Section 8.5 holds amendment A1, approved by the owner on 2026-12-11 (DECISIONS row bs) for gate runs held under it; for such a run the provisions listed in 8.5 are replaced as stated there. For every other run this section and 8.3 apply unchanged.

### 8.2 Order (each step committed with hashes before the next)

1. Coverage lists and candidate pools produced (script, no analyzer). Journey owner confirms entrypoints.
2. Seeded draw (7.2); change list and recipes committed.
3. Labeler fills the label file.
4. Second reviewer reviews the 20-pair sample (drawn with seed 20261212 from the labeler's finished file, 7.2; fewer than 20 pairs stops the run) and all dispatch or not-executed chains.
5. Agreement check: **at most 2 disagreements out of 20 (10%)**, where `unsure` counts as a disagreement. More than 2 stops labeling (S10) for owner review. Labels are not silently edited to reach the rate.
6. Label file frozen and hashed. The analyzer is run only after this step and only after M4 and M5 exist and the owner authorizes (S8, S11).
7. After the run labels are not edited. A label error found later is reported as a finding classified "labeling error"; metrics are reported with and without the affected pair, and thresholds are never reassessed because of it.

### 8.3 Role assignment (U3a): matrix, conditions, conflicts, access (PROPOSAL, no names)

No person is named in this document. Names, qualification statements and attestations are entered by the owner in the role record below, and are not filled by the analyzer author.

**Qualification conditions (proposed).**

| Role | Conditions | Evidence recorded |
|---|---|---|
| Journey owner | Hands-on Vendure experience on the order, payment and fulfilment flow (has built, run or maintained a Vendure project, or contributed to core); can explain the default order and fulfilment state machines and the shop and admin APIs. | One sentence of experience, written by the person; no CV stored. |
| Independent labeler | Reads TypeScript and NestJS with GraphQL resolvers and can trace calls through services, strategies and handlers in the pinned source; knows the Vendure order flow well enough to judge observable effect; has time for the full draw (at least 30 changes across the steps of J1 to J4). | One sentence, plus the time the person commits. |
| Second reviewer | Same technical level as the labeler; works independently of the labeler (no shared notes, no discussion of individual labels before the review is written). | One sentence. |

**Access by role (proposed).**

| Role | May see | Must not see |
|---|---|---|
| Journey owner | Pinned source, the journey tables and questions in section 4, e2e spec names. | ImpactGraph output for Vendure; the label file after it exists, unless acting as second reviewer. |
| Independent labeler | Pinned source, journey declarations, the drawn change list and mechanical recipes, e2e specs. | Any ImpactGraph output for Vendure before the label freeze; the second reviewer's verdicts; the analyzer author's expectations of the outcome. Whether the labeler sees the `reachable` column is open (U3b). |
| Second reviewer | Pinned source, the label file, the seeded 20-pair sample and the chains. | Any ImpactGraph output for Vendure before the label freeze; the analyzer author's opinion of any label. |
| Analyzer author | Produces mechanical artifacts (coverage lists, pools, the `reachable` column). | Filling, editing or approving any `impact`, `impact_basis`, `chain` or review verdict; being labeler or second reviewer. |

**Conflict matrix (a cell says whether one person may hold both roles).**

| | Journey owner | Labeler | Second reviewer | Analyzer author |
|---|---|---|---|---|
| Journey owner | n/a | NO | Only if the Vendure conditions above are met and the person is not the labeler | NO for any role that approves ground truth |
| Labeler | NO | n/a | NO | NO |
| Second reviewer | Only as stated | NO | n/a | NO |

"Analyzer author" means anyone who wrote analyzer code or its benchmark scripts, including AI-assisted sessions. Whether the owner counts as an author when they only commissioned and reviewed the work is the owner's declaration (U3c); this document does not decide it. Anyone who has seen ImpactGraph output for Vendure before the label freeze is excluded from labeler and second reviewer.

**Attestation to be signed by each role holder (text proposed).** "I have not seen any ImpactGraph output for Vendure. I will not look at any until the label file is frozen and hashed. I did not write the analyzer or its benchmark scripts. I will not edit a label or a verdict after the freeze." The owner records who signed and when. A missing attestation stops the role (S3).

**Role record (to be filled by the owner; empty on purpose).**

| Role | Person | Qualification statement | Attestation date |
|---|---|---|---|
| Journey owner | The project owner | Written in `JOURNEY_OWNER_ANSWERS.md` section 1 (local, non-production Vendure use); accepted by the project owner 2026-12-09, no independent check | Signed 2026-12-09 (`JOURNEY_OWNER_ANSWERS.md` section 2) |
| Independent labeler | (open) | (open) | (open) |
| Second reviewer | (open) | (open) | (open) |

**Open sub-decisions.** U3b: does the labeler see the mechanical `reachable` column? Option 1: yes, so the rule "a chain is required when not executed" can be applied directly, at the cost of possible anchoring on coverage. Option 2: blind first pass (impact, basis, and a chain for every pair judged impacted) with `reachable` joined by script afterwards, at the cost of more labeling work. I recommend option 2 because the purpose of 7.4 is to keep coverage from deciding impact; the owner decides. **Owner decision 2026-12-13 (DECISIONS row eo): U3b is answered as option 2 for the gate run.** Chat L labels blind and never sees `reachable`; L's sheet is finished, locked and hashed first, and only then is `reachable` joined by the mechanical step (`labels.mjs join`) for use by R in pass 2 under A1 (8.5 rule 5); the column is not given to L while it labels. **U3c, owner decision 2026-12-13 (DECISIONS row ep):** for this gate run the owner is treated as the project owner and decision maker and as a journey owner who has seen analyzer results, so the owner holds none of the roles L, R or labeler. No statement is made about whether the owner wrote analyzer code; the exposure already recorded is enough to exclude those roles for the conflict matrix. Journey revision R3 stays as confirmed; no step is edited because of gate results.

**U3c, recorded 2026-12-09 (from the owner-side reviewer who reviewed these documents, relayed by the owner).** (1) That reviewer is a **non-independent project assistant**: it took part in design, architecture analysis and review, and it has seen analyzer source and analysis results. It holds **none** of the three ground-truth roles (not journey owner, not labeler, not second reviewer) and does not count as an independent confirmer of ground truth. It may keep reviewing documents, consistency, metric formulas and process. (2) AI sessions that wrote analyzer code count as **analyzer authors** under the rule above. That includes the Claude sessions that wrote the ImpactGraph implementation and benchmark scripts in this repository; they hold no ground-truth role either. (3) Still open: whether the owner takes any role, and which. Everyone with exposure to analyzer outputs is excluded from labeler and second reviewer; the owner decides for themself.

**Current staffing (2026-12-09): the project owner has declared they will act as journey owner and Vendure expert for U14a.** This is a declaration, not yet a qualified and attested role: the qualification sentence and the attestation in `bench/g1b-discovery/JOURNEY_OWNER_ANSWERS.md` are blank and only the owner can write them. The independent labeler and the second reviewer are unfilled and nobody is named; this document does not recruit or assume anyone. Consequences of the owner being journey owner under the conflict matrix: the owner may not be the labeler; the owner may be second reviewer only if qualified, but I recommend against it because the owner also approves scope and thresholds (the owner may waive this recommendation in writing); the owner must not see the label file before the freeze, and must not see ImpactGraph output for Vendure. The owner has seen G1a outputs for other repositories; that does not by itself exclude the role, which the rule ties to Vendure output.

**What closes U3a.** The three role records filled by the owner with named people, each attestation recorded, the conflict matrix checked against the actual names (including that labeler and second reviewer are two people), and U3b and U3c answered. If no qualified person can be found, S3 applies.

### 8.4 Exploratory mode (owner decision 2026-12-09): owner labels, results are NOT gate evidence

The owner chose not to recruit an independent labeler and second reviewer for now, and to run an **exploratory** G1b in which the owner labels. This does not change the gate protocol above; it adds a separate, clearly marked mode.

**What exploratory mode is.** A learning run of the same pipeline (journeys R3, coverage, pools, draw, labels, official analyzer) whose results are labeled `EXPLORATORY` everywhere: file names, report titles and every table.

**What exploratory mode cannot be used for.**
- Deciding G1b-1 to G1b-6 or G1b-D, or saying G1b passed or failed.
- Ratifying thresholds, or changing them.
- Any statement that ImpactGraph's impact accuracy is validated, or any GO, CONDITIONAL GO or NO-GO.
- Starting M4 or later gates that depend on G1b.
Reason: the labels are not independent (the owner is also the journey owner and has an interest in the outcome), and there is no second reviewer, so there is no agreement check (S10 cannot be evaluated).

**Rules that still apply in exploratory mode.**
1. The official analyzer pipeline only, after M4 and M5 exist, and only after the owner authorizes the environment step (S11, U12). No bench-only driver.
2. No threshold, scope, tsconfig, formula or must-reach rule changes (S6). Exploratory results never justify changing the gate protocol.
3. Labels are written and frozen (hashed) before the analyzer runs, in the same order as 8.2 steps 1 to 6, except that the labeler is the owner and steps 4 and 5 (second reviewer, agreement check) are recorded as "absent".
4. The labeler writes `impact_basis` and `chain` as in 7.4 and does not use coverage to set `impact`. U3b (blind first pass) applies: the owner labels without the `reachable` column first.
5. Everything is reported as measured, findings separate from results, with every false positive and false negative and its cause class.

**Contamination, stated now.** Once the owner has labeled the exploratory changes and seen ImpactGraph output for Vendure:
- The owner's attestation in `JOURNEY_OWNER_ANSWERS.md` section 2 ("I have not seen any ImpactGraph output for Vendure") no longer holds, and the journey owner confirmation can no longer count as independent for a later gate run. A gate run would need a new journey owner (or the owner declares the contamination and the owner decides what it means for the gate).
- The exploratory changes, pools, draws and seeds are burned for the gate. A gate run needs **new seeds** and a new draw (not 20261210 and 20261211 if they were used in exploratory mode, U21), registered before drawing.
- Anyone who sees exploratory output is excluded from labeler and second reviewer for the gate, as for any ImpactGraph output.

**Seeds.** Exploratory mode uses its own seeds, chosen by the owner and registered before drawing (U21). The gate seeds 20261210 and 20261211 are reserved for the gate and are not used in exploratory mode, so the gate draw stays unexposed.

**Gate path stays open.** The gate still needs an independent labeler and a second reviewer (U3a, S3). Exploratory mode is not a substitute and is not a step toward satisfying S3.

### 8.5 Amendment A1 (APPROVED 2026-12-11, DECISIONS row bs; approval limited to this section): labeler and reviewer as two separate AI chats

**Status.** Approved by the owner on 2026-12-11 (DECISIONS row bs), in the text proposed in DECISIONS row br (commit 8693da2). The approval covers only the role arrangement and the review method written in this section. It does not approve the rest of this scope lock, which stays DRAFT; it does not ratify any threshold; it does not authorize a gate-mode draw (7.2), an analyzer run on Vendure, or a push. The approval came before any gate-mode draw: no gate draw, gate label or gate run exists yet. A gate run is held under A1 only if the DECISIONS row that records its draw says so; every other run keeps 8.1, 8.2 and 8.3 unchanged.

**Why this is stated openly.** No qualified person has been identified for the independent labeler and the second reviewer (U3a, S3). This amendment is written after the results of EXPLORATORY runs 1 and 2 were seen (DECISIONS rows ak, bo, bp). Those results are not gate evidence and do not enter any gate computation. The amendment changes who may hold the two roles and how the review is done. It changes no threshold, formula, evaluability rule, reserved seed, scope, edit recipe, must-reach rule or journey, and it does not touch stop conditions S6 and S13.

**Rules that apply to a gate run held under A1.**

1. **Two new chats.** The labeler is one AI chat (chat L). The reviewer is a different AI chat (chat R). Both are started new for the gate run. A chat that produced an exploratory label set, an exploratory result or any analysis of them may not be reused as L or R. L and R share no context, notes or messages. The coordinating session only passes files between them and checks file format.
2. **What L may see.** As in 8.3 for the independent labeler.
3. **Neither chat may have seen output.** Neither L nor R may have seen any ImpactGraph output for Vendure, or the exploratory label sets or results, before the label freeze. A session that has seen label files or analyzer results may not act as L or R.
4. **Pass 1, blind labels by R (before the analyzer run).** R receives: the pinned Vendure source; the journey declarations (steps, entrypoint symbols and definitions of section 4); for each change that appears in the sample, a neutral change description (file, symbol, start line, kind of change, and the mechanical category of its pool, as given to L); the same question and allowed values of 7.4 that L receives; and the list of the 20 sampled pair identifiers (change, step), with the seed fixed and the sample committed before the review (8.2 step 4). R receives nothing written by L, and no `reachable` value. R fills `impact`, `impact_basis` and, where 7.4 asks for one, `chain` for these pairs. The file of R is hashed and committed before pass 2 starts, and is not edited afterwards.
5. **Pass 2, comparison and reachability by R (before the analyzer run).** Only after the pass 1 file is hashed and committed does R receive, for (a) the 20 sampled pairs and (b) every pair whose chain uses a dispatch hop or has `not-executed` reachability: the `impact`, `impact_basis` and `chain` written by L, the mechanical `reachable` value of the pair, and, for every pair of the kind `not-executed`, the mechanical coverage evidence behind that value: for the step of the pair, the three runs of the step delta (6.3) with the entry for the changed symbol or the absence of one, and the unmapped share `u` of the step and file group (6.6). This evidence comes from the scripts of 6.3 and 6.6, which do not import ImpactGraph (6.5); it is the only way R can verify that a chain is one the tests did not exercise (7.4 rule 2). The coordinating session selects (b) by script from the file of L joined with `reachable`; this works with either answer to U3b, and R never sees `reachable` in pass 1. For each of these pairs R writes agree, disagree or unsure with a short reason, checks the chain against the source, and annotates dispatch-dependent for the chain of L and static chain verified. Pass 2 never changes the pass 1 file. The pass 2 file is hashed and committed before the label freeze (8.2 step 6).
6. **Pass 3, post-run dispatch check by R (after the analyzer run, a separate pass).** Preconditions: the label file is frozen and hashed (8.2 step 6); the pass 1 and pass 2 files are committed with their hashes; the analyzer was run with the owner's authorization (S8, S11). Only then does R receive the evidence paths reported by the analyzer for the pairs reported at any level other than `no-evidence`, as ids, levels and symbol-to-symbol hops with file:line, without Vendure source text. R decides, for each such triple, whether the path of the analyzer contains a hop through a dispatch kind of the fixed catalog 9.2 (it cannot add kinds), and for the triples reported `confirmed` or `strongly_supported` whether each dispatch hop has a static chain it has verified in the source (9.3). `unsure` is recorded and counts as not verified. R is given no further labels of L in pass 3, and pass 3 never edits the label file, the pass 1 file or the pass 2 file. The pass 3 file is hashed and committed before the metrics of section 10 are computed. If chat R can no longer be used, the owner decides in a DECISIONS row, before this pass, whether a new chat takes over; that chat must meet rules 1, 3 (as to output seen before the freeze) and 8, and the report says so. If R is not the same chat in all three passes, no result may be described as the work of one reviewer.
7. **Agreement check.** Computed on the pass 1 result for the 20 sampled pairs: at most 2 disagreements out of 20, where a disagreement is a different `impact` value between the blind label of R and the label of L, or `unsure` from either chat. More than 2 stops labeling (S10) for owner review. A pass 2 verdict that differs from pass 1 is reported as a finding and does not lower the count. Labels are not edited to reach the rate.
8. **Statement of each chat.** Each chat states, in its own report, the model name and version it gives, the date, the files it was given, the files it opened, and that it has not seen any ImpactGraph output for Vendure (for pass 3: before the analyzer paths it was given). The coordinating session records these statements as stated by the chat and marks them unverified, because they cannot be checked from the files. A missing statement stops the role (S3).
9. **Roles that stay closed.** The analyzer author does not label, review, edit or approve any label or verdict. The coordinating session does not label or review.
10. **Conflict matrix.** The matrix in 8.3 applies to chats: L and R are two different chats, and neither may be the analyzer author.
11. **Record of each pass.** For L and for each pass of R the coordinating session commits: (a) an input manifest, the list of files given to the chat with the SHA-256 of each; (b) the output file; (c) the report and statement of the chat (rule 8); and records in a DECISIONS row the SHA-256 of the output file and of the manifest, before the next pass starts. The order is: file of L and the join of `reachable`; pass 1; pass 2; agreement check; label freeze; analyzer run; pass 3; metrics. Files in the repository contain symbol names, file names, line numbers, levels and counts only, never Vendure source text (U10); raw analyzer outputs stay outside the repository with a hash list, as in DECISIONS rows ak and bo. A pass is not repeated, and a locked file is not replaced; an error found later is a finding, as in 8.2 step 7.
12. **Required statement in every gate report that uses A1.** "The labeler and the second reviewer were separate AI chats under amendment A1 (DECISIONS row <id>), adopted after the exploratory results were seen. This does not satisfy the requirement of 8.1 that the labeler and the second reviewer be two different people, and it is not human review. The two chats may share a model family, so their independence is weaker than that of two people." The report must not present these results as meeting the original two-person condition.
13. **Optional, not required.** The owner may check a sample of the disagreements between L and R. If this is done, it is recorded and does not replace rules 1 to 12.

**Provisions replaced when A1 is in force, for a gate run held under A1 only.** Every other run, and every provision not listed here, keeps the text above.

| Provision | Text now | Replaced by |
|---|---|---|
| 8.1, role table, row Independent labeler, column "Must not" | "Be the second reviewer." | Be the same chat as chat R. |
| 8.1, role table, row Second reviewer, column "Must not" | "Be the labeler or the analyzer author." | Be the same chat as chat L, or the analyzer author. |
| 8.1, paragraph after the table | "The labeler and the second reviewer must be two different people." | They must be two different, newly started chats (rule 1). The sentence that allows the owner to serve as second reviewer stays; one gate run uses either the owner or chat R as second reviewer, not a mix. |
| 8.2 steps 4 and 5 | The second reviewer reviews the 20-pair sample and all dispatch or not-executed chains; agreement of at most 2 out of 20. | Rules 4, 5 and 7 of this section, with the recording of rule 11. Steps 1 to 3, 6 and 7 are unchanged. |
| 9.3, "membership ... is decided by the second reviewer after the run" and "reviewer-verified static chain" | The second reviewer, a person. | Chat R in pass 3 (rule 6), after the freeze and the run, with the same fixed catalog. |
| 8.3, qualification conditions and "Evidence recorded" | A sentence written by the person. | The statement of the chat (rule 8). |
| 8.3, attestation text | First-person text signed by a role holder. | The statement of the chat (rule 8), recorded as unverified. |
| 8.3, role record | Person, qualification statement, attestation date. | Chat L and chat R, each with the name by which the coordinating session refers to it, the model as the chat states it, and the date. The journey owner row is unchanged. |
| 8.3, conflict matrix and "What closes U3a" | Two people, named. | Two chats (rule 10), recorded as in the role record above. |
| U3a (13.2) | Independent labeler and second reviewer: nobody identified; two other people. | Closed for a gate run held under A1 when A1 is approved and the role records of chats L and R are filled. Stays open for any run not held under A1. |
| S3 (12) | No independent labeler and no distinct second reviewer. | No two distinct new chats L and R, or R is not new, or R saw labels or analyzer output before the pass 1 file was committed, or a statement of rule 8 is missing. |

**Not changed by A1.** Reserved gate seeds, the draw procedure, metric formulas and denominators, thresholds, evaluability rules, the `reachable` handling (U3b), the freeze-then-run order of 8.2 (steps 6 and 7), the dispatch catalog and the definition of G1b-D (9.2 and 9.3 except who decides), the ban on exploratory results as gate evidence (S13), and the sentence of 8.4 that exploratory mode is not a step toward satisfying S3.

## 9. Dynamic dispatch: how it is evaluated

### 9.1 The rule, written before measuring

Where dispatch depends on runtime registration or configuration, the analyzer is correct to report `unknown` or `potential` with a stated reason, and incorrect to report `confirmed` or `strongly_supported` unless a static chain supports each hop. Reporting a concrete target without a static chain is a failure even if the guess is right. `unknown` or `potential` with a clear reason is an acceptable result.

### 9.2 Catalog of dispatch kinds in scope (counts from `grep` at the pin)

| Kind | Where | Expected analyzer behavior |
|---|---|---|
| Event bus | `eventBus.publish` called 169 times in 36 files; 17 event subscriptions; `OrderService` publishes `OrderEvent` (order.service.ts:512) | No static edge from publisher to subscriber. Publisher change to subscriber effect must be `unknown` or `potential`, never `strongly_supported` or `confirmed`. |
| Payment handler | `handler.createPayment` (payment.service.ts:153), `PaymentMethodHandler` chosen at runtime | Concrete handler is not statically known; interface-level path allowed only as far as the call-site class allows. |
| Fulfilment handler | `FulfillmentHandler` chosen by configuration (J3-S2) | Same. |
| Strategies | `orderItemPriceCalculationStrategy.calculateUnitPrice` (order.service.ts:2686, order-modifier.ts:664, order-testing.service.ts:139), `shippingCalculator.getEligibleShippingMethods`, `activeOrderStrategy`, `orderPlacedStrategy` and the other `*Strategy` fields of the config | Concrete strategy is a config instance, not static. |
| State machines | `OrderStateMachine`, fulfilment state machine, `onStateTransitionStart` hooks (order.e2e-spec.ts:472) | Transition table is data; which hook runs is runtime. |
| DI and decorators | `@Inject`, module providers, resolver registration | Not a call edge. Entry binding only by journey declaration. |
| `...args: any` | `ShopProductsResolver.search` | Likely U; level must not exceed `potential`. (Not in J1 to J4; kept for completeness since J5 is excluded.) |

The catalog is fixed now. No new dispatch kind may be added after the analyzer has run.

### 9.3 G1b-D: dispatch over-confidence, exact definition

- **Unit**: a unique triple (change, journey, step). Each triple is counted at most once, however many dispatch hops or paths it has, and however many reported paths reach it.
- **Dispatch-dependent triple**: a triple for which the labeler's chain (7.4) or the analyzer's reported evidence path for that triple contains at least one hop through a dispatch kind of the catalog (9.2). The reviewer decides membership by applying the catalog; membership of a triple determined from the analyzer output is decided by the second reviewer after the run using only the fixed catalog and cannot add kinds.
- **Denominator**: the number of dispatch-dependent triples that the analyzer reports at any level other than `no-evidence`.
- **Numerator (over-confident)**: dispatch-dependent triples whose best reported level is `confirmed` or `strongly_supported` and whose path has no reviewer-verified static chain for each dispatch hop.
- **Pass**: numerator = 0. If the denominator is 0, G1b-D is "not evaluable", not passed.
- Acceptable outcomes, not counted as failures: best level `unknown` or `potential` with a stated reason; `no-evidence` (counted instead as a false negative under G1b-2 when the pair is labeled impacted).
- Report-only table per dispatch kind: counts of correct-unknown, under-reported, over-confident, correct-resolved (reviewer verified static chain).

## 10. Metrics: formulas and denominators (thresholds adopted from the plan, unchanged)

### 10.1 Common definitions

- **Pair**: a unique triple (change, journey, step). The universe `P` is every drawn change crossed with every step of every locked journey, each triple once. Duplicates (for example the same change reaching the same step through two paths) collapse to one pair.
- **Labeled impacted** `I` = pairs with `impact = impacted`; **labeled not impacted** `N` = pairs with `impact = not-impacted`. `P = I ∪ N`.
- **Reported level of a pair**: the highest level among all flow paths the analyzer returns for that pair, in the order `confirmed` > `strongly_supported` > `potential` > `unknown`. Existing graph semantics (MVP_SPEC 3.2.1 and 4.2) are used unchanged: `unknown` is a level (a path exists but a hop is unresolved), `no-evidence` is a status meaning no path was found. A pair is **reported** iff its status is not `no-evidence` (any level, including `unknown`). "Reported only as unknown" means its best level is `unknown`.
- `potential` and `unknown` are never merged with `no-evidence` in any count, and `unknown` is never counted as a correct prediction at `strongly_supported` or above.

### 10.2 Metrics

| ID | Formula | Denominator | Pass (from plan) |
|---|---|---|---|
| G1b-1 (reachability recall) | (must-reach (step, symbol) pairs whose symbol, as the changed symbol, is reported for its step at `strongly_supported` or `confirmed`) / (all selected must-reach (step, symbol) pairs) | selected unique (step, symbol) pairs | at least 75%. Not an impact-accuracy rate. |
| G1b-2 | `|{p in I : p has status no-evidence}| / |I|` | `|I|` | at most 5% |
| G1b-3 | `|{p reported at confirmed and p in I}| / |{p reported at confirmed}|` | unique pairs whose reported level is `confirmed` | at least 95%, **evaluable only if** at least 30 unique confirmed pairs, across at least 3 journeys, involving at least 10 distinct changes. Otherwise "not evaluable", never "passed". |
| G1b-4a | cosmetic changes with at least one pair reported at any level (`unknown` included) | the 4 cosmetic changes | 0 |
| G1b-4b | unrelated changes with at least one pair at `confirmed` or `strongly_supported` | the 4 unrelated changes | 0 |
| G1b-4c | (unrelated changes with at least one pair reported at `potential` or `unknown`) / (number of unrelated changes). The unit is the change, not the pair: a change counts once however many (journey, step) pairs it has, so no change weighs more than another. A change that also has a pair at `confirmed` or `strongly_supported` counts here and fails G1b-4b | the 4 unrelated changes | at most 25% (that is, at most 1 of 4) |
| G1b-5 | `|{p in I : best level is unknown}| / |I|` | `|I|` | at most 30% |
| G1b-6 | See 10.3 | all pairs `P` | ImpactGraph precision at least baseline precision plus 15 percentage points, and ImpactGraph recall at least baseline recall minus 2 percentage points |
| G1b-D | Section 9.3 | dispatch-dependent reported triples | numerator 0; not evaluable if the denominator is 0 |

"Cosmetic changes with any journey impact reported" in the plan is read here as: any level other than `no-evidence`, consistent with the plan's own G1b-6 statement that "reported means any level". The owner confirmed this reading (U13a, 2026-12-06): `unknown` counts as reported for G1b-4a and G1b-6, and baseline B follows static imports only.

### 10.3 Baseline B

For each pair, B reports it iff the file declaring the step's entrypoint symbol is the changed file, or transitively imports it, in the same TypeScript Program: static `import` and `export ... from` declarations resolved by the compiler (type-only imports included, since they are import declarations in the Program; dynamic `import()` expressions and `require` are not followed). B has no levels. For both systems, over the same `P`:

- TP: reported and in `I`. FP: reported and in `N`. FN: in `I` and not reported.
- precision = TP / (TP + FP); recall = TP / (TP + FN). A system with no reported pair has precision "not defined" and fails G1b-6 for that reason.

### 10.4 Reporting rules

The report lists every false positive and false negative with its evidence chain and cause class (extractor defect, true static limit, labeling error). Findings are reported separately from measured results. Thresholds are never changed after any analyzer output has been seen. Passing these metrics is not a claim that G1a classification improvements prove impact accuracy, and it is not a cross-platform claim. The test jobs of ImpactGraph itself have run on Linux, macOS and Windows (DECISIONS row bm and the README), but that does not mean the Vendure G1b procedure (install, build, e2e, coverage, draw, analysis) has been checked on more than one platform: it has been run only on Windows 10, in the exploratory environment step.

## 11. Reproducibility and artifact locations

All under `bench/g1b-discovery/` (nothing in G1a or P-B directories, whose records stay untouched):

| Path | Content |
|---|---|
| `bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md` | This document (DRAFT) |
| `bench/g1b-discovery/env/ENVIRONMENT_RECORD.md` | Versions, lockfile hashes, commands, exit codes (3.3), written only when the owner authorizes the environment step |
| `bench/g1b-discovery/journeys/*.yml` | Journey declarations once confirmed by the journey owner |
| `bench/g1b-discovery/coverage/` | `must-reach-<journey>.json`, per-run set hashes, `SHA256SUMS`. Raw V8 files stay local and git-ignored. |
| `bench/g1b-discovery/scripts/` | Coverage collector, must-reach builder, pool builder, seeded draw, M-a checks. None imports ImpactGraph. |
| `bench/g1b-discovery/changes/` | Pools, seeds, algorithm text, drawn list, recipes, `SHA256SUMS` committed before labeling |
| `bench/g1b-discovery/labels/` | Label CSV with `reachable`, `impact`, `impact_basis`, `chain`, reviewer columns; frozen hash |
| `bench/g1b-discovery/results/` | Analyzer outputs, created only after the freeze, with `SHA256SUMS` |

**Source excerpts (owner decision U10).** Committed artifacts contain only file paths, symbol names, line numbers, hashes and mechanical recipes. They contain no Vendure source text. Raw excerpts, analyzer evidence excerpts and any report that quotes code are written under a git-ignored local directory (`bench/g1b-discovery/local/`) and are not committed. Before any artifact that contains source excerpts is distributed, a license review against GPLv3 (and the obligations that follow) must be done and recorded. The analyzer's evidence excerpts in `graph.json` for Vendure are therefore treated as local, and the committed record keeps only their hashes.

Each artifact records: Vendure commit SHA, analyzer commit SHA, Bun and Node versions, OS, seeds, command lines and SHA-256 of every input. Large runs use `--max-old-space-size=12288`. Re-running from the clone, the record and the scripts must reproduce the same hashes for coverage lists and the draw. Analyzer output is compared by `graph.json` hash as in G1a. No result is overwritten; a re-run gets a new directory.

## 12. Stop conditions

| ID | Condition | Action |
|---|---|---|
| S1 | Environment verification (3.3) fails and cannot be fixed without changing Vendure source or the pinned commit | Stop. The owner decides the RealWorld dry-run fallback or another application. I do not switch. |
| S2 | Fewer than 3 journeys have at least 3 steps each with at least 3 must-reach symbols (6.4) | Stop and report actual counts. Do not lower the rules. Do not add the optional catalog journey after seeing this or any result. |
| S3 | No independent labeler and no distinct second reviewer (8.1) | Stop before labeling. |
| S4 | `@vendure/common` or other workspace imports resolve to `any` in the Program | Stop; environment issue, not a result. |
| S5 | `packages/core/dist` exists when the check is run (the check is run after the deletion in 3.3a), or the Program includes e2e or spec files | Stop; fix the environment, record, recheck. |
| S6 | Any change to tsconfig, scope, exclusions, must-reach rules, formulas or thresholds after the first analyzer output is seen | Not allowed. The run is voided and flagged. Changes need an owner decision and a new directory. |
| S7 | A category pool is smaller than required | Report the category as short; do not pad or borrow. |
| S8 | Analyzer run before labels are frozen and hashed | Void the run. |
| S9 | The analyzer needs a code change to run on Vendure | Stop. Report as a finding. A fix is a separate owner-approved revision like P-A and never changes the G1b scope. |
| S10 | More than 2 disagreements (unsure counts) in the 20-pair sample | Stop labeling; the owner reviews. No silent label edits. |
| S11 | M4 or M5 not complete, or no explicit owner authorization to run | The analyzer is not run on Vendure. No bench-only driver substitutes for the official pipeline (U12). |
| S13 | Results of an exploratory run (8.4) are used as gate evidence, to ratify thresholds, or to claim G1b passed or failed | Not allowed. The statement is withdrawn and recorded. |
| S12 | M-a fails any of I1 to I4 and no owner-approved journey-level amendment (6.3) exists | Stop before measurement. |

## 13. Owner decisions applied (revision 2) and what remains open

### 13.1 Applied from the owner review (this draft implements them; it is still not a lock)

| ID | Decision | Where |
|---|---|---|
| U1 | Bun with the frozen lockfile | 3.2, 3.3 |
| U2 | Full clone at the exact pinned commit, outside the ImpactGraph repository; no Vendure source in this repository | 1, 3.3 |
| U3 | Roles: journey owner, independent labeler, second reviewer (different people); analyzer author cannot label or approve | 8.1 |
| U4 | M-a first with objective checks I1 to I4; journey-level fallback only by separate pre-measurement amendment | 6.3 |
| U5 | G1b-D added, zero over-confident, exact denominator, one count per unique triple | 9.3, 10.2 |
| U6 | Two-hop filter removed; original must-reach definition; hop distance reported separately | 6.4 |
| U7 | Seeds 20261210 (must-reach) and 20261211 (draw), algorithm and hashes recorded before drawing | 7.2 |
| U8 | G1b-3 evaluable only with at least 30 unique confirmed pairs, 3 journeys and 10 changes; otherwise not evaluable | 10.2 |
| U9 | J5 excluded from the first lock; not added to rescue S2 | 4, S2 |
| U10 | No source excerpts committed; local ignored; license review before redistribution | 1, 11 |
| U11 | At most 2 of 20 disagreements; unsure counts; more stops labeling | 8.2, S10 |
| U12 | Wait for M4 and M5; no bench-only driver | S11, 3.3 |
| U13 | Plan thresholds retained; denominators, deduplication and baseline B defined | 10 |
| U13a | `unknown` is reported for G1b-4a and G1b-6; G1b-4c unit is the unrelated change; baseline B uses static imports only | 10.2, 10.3 |
| U15 | Source-map acceptance: option C with D. I3a is 30 of 30 exact; I3b classifies every unmapped in-scope covered function by cause; no numeric cap on `u` until the dry run (U15a). | 6.3 (I3), 6.6, 7.2, 3.3 |
| U20 | Owner approved the amended IMPLEMENTATION_PLAN 4.2, docs/DECISIONS.md item u and this draft as one consistent set (2026-12-07, reviewing diff dab6a11..e71f09d). Thresholds are NOT marked ratified and the scope lock stays DRAFT. | 13 |
| U16 | IMPLEMENTATION_PLAN 4.2 and docs/DECISIONS.md item u synchronized with sections 6.2, 7.4, 10 | 7.4 |
| U14 | J1 to J4 stay proposed until a Vendure domain expert confirms names and exact symbols; J3 cancel and refund split | 4 |

### 13.2 Still open (needs the owner or other people; nothing here may be decided by me)

| ID | Open item |
|---|---|
| U3a | Journey owner: the owner, attested 2026-12-09; qualification (local, non-production Vendure use) accepted by the owner. Independent labeler and second reviewer: **nobody identified**; they must be two other people with no exposure to analyzer output; S3 applies if none is found. Also U3b (does the labeler see the `reachable` column; I recommend a blind first pass). The owner part of U3c is answered by the owner taking the journey owner role (no ground-truth labeling role). Closes only when the labeler and second reviewer records are filled and attested and the conflict matrix is checked against the names. |
| U3d | Amendment A1 (section 8.5): labeler and reviewer as two separate, newly started AI chats, with three recorded passes (blind labels, comparison with mechanical reachability evidence, and a separate post-run dispatch check). It lists the provisions it replaces (8.1, 8.2 steps 4 and 5, 8.3, 9.3 as to who decides, U3a, S3). **APPROVED 2026-12-11 (DECISIONS row bs), for gate runs held under A1 only.** Reports must carry the statement of 8.5 rule 12. The approval does not cover the rest of the lock, any threshold, a gate draw, an analyzer run or a push. |
| U14a | Journey owner answers accepted 2026-12-09 and step list R3 adopted (19 steps), with the caveats in section 4. **Still open:** C1 as a record of a gate run (an exploratory check on 2026-12-10 found all 19 entrypoints in the Program, see section 4; it is not a gate approval); and, optionally, an independent check of the journey owner's qualification. |
| U15a | Numeric cap on the unmapped share `u`, if any, per step and file group: set by the owner only after the dry run has produced `u` and the cause breakdown, and registered in docs/DECISIONS.md before the must-reach draw. Also confirm that I3b strictness ("any unmapped function written in `src` without a tool-side explanation fails the step") is intended, and the objective test for "tool-generated" (no function-like node in the source at any line of that file). |
| U21 | Exploratory seeds: **registered by the owner 2026-12-10, before any draw**: must-reach **20270101**, labeled-change draw **20270102**. Both differ from the reserved gate seeds 20261210 and 20261211, which stay reserved. They are used only with `draw.mjs --mode exploratory`. Draw size chosen by me, not yet confirmed by the owner: k = 3 per step (the minimum of 6.4) for must-reach, and 8, 6, 4, 4, 4, 4 changes from the pools (7.1). The sorted candidate lists stay outside the repository; their SHA-256 and sizes are committed before the draw in `env-record/predraw/`. |
| U22 | Hop-distance method: **accepted by the owner 2026-12-10.** Shortest path length, in resolved direct calls, from the step entrypoint to the function containing the selected must-reach symbol, over the call edges of `pools.mjs` (`call-edges.json`): calls the TypeScript checker resolves to an in-scope function-like declaration; dispatch through interfaces, abstract members, any-typed receivers, strategies and event-bus subscription is not crossed, so `null` means "no path over resolved direct calls", not "unreachable". Reported separately; never used for selection or pass/fail (U6). Script: `bench/g1b-discovery/scripts/hop-distance.mjs` (unrun, syntax-checked only). |
| U23 | I3a matching of decorator arrow functions: **accepted by the owner 2026-12-10** (as proposed). TypeScript emits a wrapper named `__decorate.<x>` around an arrow function written inside a decorator, so V8's name never equals a source name. Such a function counts as matched when a function-like node inside a decorator covers the mapped line; it is reported as its own status `matched-decorator-position` next to `exact`, never merged into it. The 30/30 requirement is unchanged. **Correction of my own proposal:** I also proposed matching accessors by name; the data showed the three "accessor" misses are TypeScript re-export getters (`export { ... } from`, `get` at `common/nestjs-graphql-internals.ts:14` and `:17`), which have no source function, so no accessor rule was implemented. Two class-declaration misses (`BaseApiKeyStrategy@175`, `JobEntityResolver@11`, implicit constructors with property initializers) are also not covered. Re-applied to the existing nine dry-run runs: 5 of 9 reach 30/30, the rest miss only on those two classes of functions. Whether to add rules for them is open (U23a). Not applied to any gate run; the rule must be in the lock before one. |
| U24 | Infrastructure baseline replaces the whole-spec setup bucket in the must-reach exclusion: **accepted by the owner 2026-12-10** (as proposed). Reason found in the data: spec files have many `describe` blocks whose `beforeAll` runs the same operations, so the union of all gaps contained every function of a step, including its own resolver (J1-S1 and J1-S2a had 0 candidates). New rule (`must-reach.mjs --baseline-test`): excluded = the boot entry plus the delta of one named read-only baseline test with no step logic, in all three runs; candidates = intersection of the three step deltas minus that set. The baseline test per spec is chosen and named BEFORE measuring, and the owner approves the choice. Exploratory choices so far, made by me and not yet approved: J1 spec `shop-order`: `Shop orders > availableCountries returns enabled countries`; J3 spec `order`: `Orders resolver > querying > orders`. **No read-only test exists in `order-promotion.e2e-spec.ts`**, so J4-S1 and J4-S4 have no baseline yet (open, U24a); J4-S2 and J4-S3 are measured in the `shop-order` run with the J1 baseline. Candidates now: J1-S1 233, S2a 145, S2b 205, S3 258, S4 246, J4-S2 170, S3 215; J3-S1 476, S2 232, S3 235, S4 595, S5 174. These counts include functions that are infrastructure of the step but not in the baseline; they are candidates, not labels. Changes 6.3 and 6.4 of this lock for any later run. |
| U23a | Two more I3a matching rules: **accepted by the owner 2026-12-10** (accepted after my proposal). `matched-reexport-getter`: V8 name `get` and the mapped line lies inside an `export ... from` declaration (TypeScript-generated getter, no source function). `matched-implicit-constructor`: V8 name equals a class name, that class has no explicit constructor, and the mapped line lies in the class head (from its first decorator or modifier up to, not including, its first member). Own statuses, reported separately, never merged into `exact`; the 30/30 rule is unchanged. Written after seeing the failures, so the all-pass result below is not an independent confirmation. Re-applied to the nine existing dry-run runs (same seed 7, same sample): 30/30 in 9 of 9. One seed only. Not applied to any gate run. |
| U24a | Baseline for J4 (`order-promotion` has no read-only test): **accepted by the owner 2026-12-10**, option (e). `must-reach.mjs --baseline-runs` takes the baseline test from three runs of another spec: `Shop orders > availableCountries returns enabled countries` from the `shop-order` runs, while the boot entry still comes from the `order-promotion` runs. The source is written to the summary (`baselineFrom`). Known cost: the other spec has a slightly different server configuration, so a few infrastructure functions may stay or be removed wrongly. Candidates: J4-S1 206, J4-S4 187. The owner may later require a read-only test added to a copy of the spec outside the Vendure tree. Exploratory only. |
| U25 | Step purity (owner accepted my proposal 2026-12-10). Finding: five step deltas contained other steps' entrypoints, one of them (J4-S4) because my step map matched a test name by prefix and merged two tests. (1) Step-map keys now match one test by EXACT name, and the script stops if a key matches other than exactly one test. (2) Test changes: J2-S4b uses `Shop auth & accounts > password reset before verification > resetPassword also performs verification`; J3-S4 uses `Orders resolver > cancellation by OrderLine > partial cancellation`; the J3-S3 key now carries the full test name. (3) For J3-S1 and J4-S3, which have no clean normal-path test, the functions executed by the listed other steps (intersection of three runs) are subtracted (`must-reach.mjs --subtract-config`); these two steps are reported as "impure, cross-subtracted", the subtraction can remove functions legitimately shared with those steps (J3-S1 476 to 42 candidates, J4-S3 215 to 36). Changes 6.4 of this lock for any later run. No test was re-run on Vendure; the per-test coverage already recorded was converted again with the new step maps. Exploratory only. |
| U15a-decided | Unmapped share `u` (owner accepted my proposal 2026-12-10). (1) Cap: `u` of any step in any of the three runs must not exceed **2%**, otherwise the script stops (`must-reach.mjs --u-cap 0.02`) and the owner is told; nothing is corrected. The 2% is my choice, not derived: the measured maximum over 19 steps and 3 runs was 0.59% (J4-S1 and J4-S4, two `src-written-candidate` functions each; 17 steps had `u` = 0). (2) Per file group: reported, no cap. (3) Files that contain an unmapped in-scope covered function written in `src` (I3b) are excluded from the must-reach candidates (all journeys, `--i3b-runs`) as well as from the unrelated pool, and the list is written to the summary: `cache/cache-ttl-provider.ts`, `common/configurable-operation.ts`, `config/system/in-memory-cache-strategy.ts`. (4) `u` is reported next to G1b-1 as a worst-case bound, never as a correction factor. Exploratory only; a gate run needs the owner to confirm the cap against its own measurements. No threshold of IMPLEMENTATION_PLAN 4.2 changed. Effect on this exploratory set: 12 steps lose 1 to 4 candidates each (26 in total); the candidate hashes are in `env-record/predraw3/`. |
| U17 | Bun version to record, and who runs the environment step on the owner's machine once they authorize it. **Decided 2026-12-16 (DECISIONS row eq):** local Bun 1.4.4 (`g1b-env/tools/node_modules/bun/bin/bun.exe`) and Node v22.20.0 on Windows; the coordinating session executes gate `attempt-1` on the owner's machine up to the mandatory `u` report stop. |
| U18 | Who performs the license review (U10) before any distribution, and what "distribution" covers (public push of this repository, sharing with reviewers). **Status 2026-12-13 (DECISIONS row eh):** still open. Inventory: `PROPOSAL_U18_inventory_and_minimal_sharing.md`. The owner chose **M-c** for the gate for now: no further Vendure checkout is given to chats L or R until the U18 review is finished; after it is approved, the form is **M/F1** (a pointer to the pinned read-only checkout, no extra copy). This is a cautious project decision, not a finding about any existing file. The owner confirmed the repository is public and asked that a person competent in licensing or law review the 24 files with matching titles, the copies given to AI chats, the raw `graph.json` files and the reach of "distribution" for each form; no reviewer is named. **Owner decision 2026-12-13 (DECISIONS row em), replacing the status of row eh for the gate:** U18 is **removed from the list of items that block the gate run**; its status stays **"legal position unverified"**. This is an **operating decision of the repository owner based on AI-prepared records** (rows eg, ei, ej, ek; package manifest `u18-consultant-package/PACKAGE_MANIFEST.md`); it is **not** a confirmed licence, **not** a licensing review and **not** a lawyer's opinion, and no reviewer is named. The owner told an AI session that they live in Viet Nam and publish worldwide; no law was analysed. Policy: (1) the M-c hold of row eh ends **for form F1 only**: chats L and R read the pinned Vendure checkout, read-only; no code packet, spec copy, title list or other copy is made for them. (2) New or changed files must not add Vendure test titles; before each push `scripts/title-guard.mjs` is run (literal titles only; it is not a certificate). The one local file that holds titles (`PROPOSAL_baseline_copy_P1_P7.md`) is changed to file and line before the next push. (3) The 23 files already public and the history are left as they are. (4) Local material stays outside the repository and is not shared. (5) The AI providers' terms for the chats are **not checked** (not "checked"). (6) Vendure GmbH is not contacted. (7) Look at U18 again only on a notice of rights or a request from any party, a plan to share more code or local material, a plan to publish gate results, a release or an announcement, or a change in law or terms the owner learns of. **Every gate report states this exception and that the review behind it was done by AI.** |
| U19 | The condition for starting the work: M4 and M5 completion date or status and the explicit owner authorization (S11). **Updated 2026-12-16 (DECISIONS row eq):** M4 and M5 are complete (rows ad, ao); the owner authorized gate `attempt-1` up to the mandatory `u` report stop (6.6). Analyzer execution remains blocked until after label freeze and a separate owner authorization (S8, S11). |
| U23 to U25 (note added 2026-12-12) | The accepted rules of rows U23, U23a, U24, U24a and U25 are now also written in 6.3a and 6.4a (DECISIONS row bx). The rows above stay as the history and are not edited. The choice of baseline tests named in them stays open; for step-map tests see 5.2a (6.4a, last paragraph). |
| OPEN list (recorded 2026-12-12, DECISIONS row bx; **status lines brought up to date on 2026-12-12 after rows ce, cf, cg, ch, ci, cq, cr, cx, cy, dk to dq**; the earlier statements stay in the DECISIONS rows, nothing else here is decided or ratified) | **Status now, item by item.** (1) S5 and `packages/core/dist`: unchanged; owner choice O2 is written in 3.3a for review, not performed; coverage collected again after the deletion (R1: stop the attempt, new attempt folder, redo everything, keep the failed attempt with its hashes, no mixing), the environment record template and the hash of the source tree are written in 3.3b and approved by the owner (rows ea, eb); clone reuse and no time limit are decided there; nothing of it has been run. (2) The numeric cap on `u`: not chosen; the 2% cap of row ac is for the exploratory runs only (6.6); 6.3b says that a cap set later must define its application to two roots before any sample is drawn. (3) The step map: the person requirement of S-B (5.2a) is replaced for this gate run by the AI exception of 5.2b (row cf); the map was received and hashed (row cg) and the shared test of J1-S1 and J4-S2 disclosed (row ch); no person wrote or signed it, and who reviews the map for completeness (5.2b) is not named, so G1b stays DRAFT. The baseline tests: B1 (6.4b) was carried out (rows ci, cj); the decisions are in 6.4c to 6.4f; `shop-order` line 205, `order` line 227 and the five added tests are approved as the baseline choice for the gate run (rows cq, cr, dq); the dry run P7 was done (rows dk to dp) and is not gate evidence. (4) The seeds of the 20-pair review sample (20261212), I3a (20261213) and I3b (20261214) are registered in 7.2 with their frames and rules (rows ds, dt); the reserved 20261210 and 20261211 are unchanged; the exploratory seeds 20270101, 20270102 and the dry-run seed 7 are not gate seeds; the script enforcement is registered in row du. No sample has been drawn. (5) The journey owner's role after seeing exploratory output (8.4 says the attestation of 2026-12-09 no longer holds then): not decided, except that the journey owner does not write the step map (5.2a, 5.2b). (6) U18, the license review and what "distribution" covers: **not a gate blocker since 2026-12-13 (row em); legal position unverified**, owner's operating decision on AI-prepared records; see the U18 row. (7) Thresholds: the owner approved keeping the written G1a and G1b thresholds unchanged (row ce), prospectively and after viewing results, so those results are not pre-registered; the lock as a whole is not ratified. (8) **I3a handling** (opened row cs, H3 list row cu, decided H1 in row cv, see 6.3a; two-root rule decided Q1b, Q2a, Q3a, Q4 in 6.3b, row dp; empty-pool case closed, row dq): the rule stays 30 of 30 for this gate run, assessed for each root; a failing gate sample stops the run; if no root has a pool of 30 or more the run stops. (9) **Baselines** (rows cq, cr, cx, cy, dq): as in item 3; borrowing for `order-promotion` and `shop-auth` is not approved; the added tests of 6.4d to 6.4f are approved; P7 is done; the gate workspace must pass C1 to C6 and the byte check of the manifest before the run, and a change of a test, its position or a workspace file needs a new approval (6.4f point 5). |

## 14. Not done, on purpose

Updated 2026-12-16 (DECISIONS row eq): this lock is now **LOCKED** by owner approval for gate `attempt-1` up to the mandatory `u` report stop (section 6.6). No analyzer code was changed. No G1a or P-B record was touched. Exploratory runs 1 and 2 remain separate and are not gate evidence. No claim is made that G1b passed or failed; must-reach draw, change draw, L/R labeling, and official analyzer execution remain separately gated by the owner's post-dry-run `u-decision`, label freeze, and S11 authorization.
