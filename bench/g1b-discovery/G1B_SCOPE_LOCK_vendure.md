# G1b scope lock (DRAFT for owner review): Vendure core

Status: DRAFT. Not locked. Nothing in this document has been executed: no install, build, test, coverage or analyzer run. Facts below were read from the pinned checkout only (`bench/g1b-discovery/work/vendure`, git-ignored sparse clone). Items marked **[UNVERIFIED]** must be checked in the environment step (section 3.3) before the lock is declared. This document gives no GO, CONDITIONAL GO or NO-GO and does not say G1b succeeded. It is kept apart from every G1a and P-B record.

Out of scope for this document: M4, any analyzer change, any change to G1a or P-B records, any threshold change.

## 1. Repository, commit, license

| Item | Value |
|---|---|
| Repository | `vendurehq/vendure` (Vendure core, e-commerce on NestJS and GraphQL) |
| Pinned commit | `13b5a596ca20c251c4e0005a091cc2d7354021e3` (committed 2026-12-05T09:40:51Z) |
| License at this commit | `LICENSE.md`: dual license. (1) GNU GPLv3, "Vendure Community Edition", the default without a commercial agreement; (2) Vendure Commercial License (VCL). `packages/core/package.json` field `license`: `GPL-3.0-or-later`. |
| What we use it under | GPLv3, for research and measurement only. |
| Source in our artifacts | No Vendure source is copied into the product or the benchmark artifacts. Artifacts hold file paths, line numbers, symbol names, SHA-256 of excerpts, and the analyzer's own evidence excerpts (short, as ImpactGraph already stores them). Labeled-change files hold a mechanical recipe (file, line, operation), not copied code. Open decision U10 asks the owner to confirm this handling. |
| Clone rule | Pinned by SHA, cloned by the harness, never vendored into this repository. The current sparse clone covers only `packages/core/src` and `packages/core/e2e`; the real run needs the full pinned tree (decision U2). |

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
| `packages/core/dist`, any build output | Pollution risk. The harness must assert `dist` does not exist before analysis (S5). |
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
| Package manager | Root scripts use `bun` (`bun.lock`, `bunfig.toml`, `bun run ...`). Workspaces in root `package.json`. Bun is **not installed** on the owner's machine. |
| Core build | `packages/core` script `build`: `rimraf dist && tsc -p ./build/tsconfig.build.json && tsc -p ./build/tsconfig.cli.json && ts-node build/copy-static.ts build`. **We do not run this** (it creates `dist`). |
| e2e command | In `packages/core`: `cross-env PACKAGE=core vitest --config ../../e2e-common/vitest.config.mts --run`. The config lives in the repo root `e2e-common/` (outside `packages/core`). It uses `unplugin-swc`, `testTimeout` 15s (30s with `CI`), `allowOnly: true`. |
| Database | e2e default is in-memory `sql.js` (`sql.js 1.14.2`, a core dependency). `better-sqlite3 ^12.11.1` is also a core dependency (native module). Other databases only through `docker-compose.yml` and are not used. |
| Optional native | `re2 >=1.21.0 <1.24.0` is listed (native). |
| Needed before e2e | `@vendure/common` built (its `lib/`), plus whatever the workspace needs to resolve `@vendure/testing`, `@vendure/core` test helpers. **[UNVERIFIED]** the exact minimal set of packages that must be built for core e2e to start. |

### 3.2 Windows feasibility: what is known, what is not

Not yet verified, and I will not claim it. The risks, each to be resolved in 3.3:

1. Bun absent. Options: install bun for Windows (owner action), or install the workspace with npm.
2. npm workspace install of a bun-lockfile repo may resolve different versions from `bun.lock`. That would break "exact commit" reproducibility for dependencies. Preferred is bun with the frozen lockfile.
3. Native modules (`better-sqlite3`, `re2`) need prebuilt binaries or a local toolchain on Windows.
4. Path length and line endings (CRLF working tree on this machine) could change the swc-transformed output and snapshot comparisons. `git config core.autocrlf false` for the clone.
5. Per-step coverage isolation (section 6) is only a design until a dry run shows it works.

### 3.3 Environment verification protocol (requires owner permission to run; it is the only step that installs anything)

Done in a separate clean directory outside this repository, on a full pinned clone, never inside `bench/g1b-discovery/work`:

1. Install bun at a version recorded in the record. Run `bun install --frozen-lockfile`. Record exit code and any native-module failure.
2. Build only `@vendure/common`. Assert `packages/core/dist` does not exist afterwards.
3. Run one small e2e spec (proposed: `shop-auth.e2e-spec.ts`) with the exact command in 3.1, three times, to record pass or fail and the spread in time. No coverage yet.
4. Run the full core e2e suite once to record the baseline pass/fail list (131 files). The set of specs allowed to be ground truth is the set that passes in this run (section 5.3).
5. Write `bench/g1b-discovery/env/ENVIRONMENT_RECORD.md` with versions, hashes of `bun.lock` and the lock files, commands, exit codes, wall times.

Result routing, decided now: if step 1 to 4 fail for reasons that cannot be fixed without changing Vendure source or the commit, then stop condition S1 applies and the owner decides between the RealWorld dry-run fallback and a different application. I do not decide that.

## 4. Journeys (3 required; 4 proposed; 1 optional)

Rule: a journey step is an entrypoint symbol in the Program, plus a name written by someone who knows the application. Entrypoints below were found by reading the resolvers at the pin; line numbers are from the pinned checkout and are recorded for traceability only.

### J1 Checkout: cart to placed order (shop API)

| Step | Entrypoint symbol | Definition (what the step is) |
|---|---|---|
| J1-S1 add to cart | `ShopOrderResolver.addItemToOrder` (shop-order.resolver.ts:335) | Add a product variant to the active order; price calculation and order totals update. |
| J1-S2 set shipping | `ShopOrderResolver.setShippingMethod` / address mutations in the same resolver **[UNVERIFIED: exact resolver method names for address and shipping, to be listed from the file at lock time]** | Choose an eligible shipping method for the order. |
| J1-S3 arrange payment | `ShopOrderResolver.transitionOrderToState` (shop-order.resolver.ts:318) | Move the order to `ArrangingPayment` through the order state machine. |
| J1-S4 pay | `ShopOrderResolver.addPaymentToOrder` (shop-order.resolver.ts:485) | Add a payment through a `PaymentMethodHandler`; order may become `PaymentSettled`. |

### J2 Customer account lifecycle (shop API)

| Step | Entrypoint symbol | Definition |
|---|---|---|
| J2-S1 register | `ShopAuthResolver.registerCustomerAccount` (shop-auth.resolver.ts:113) | Create a customer account; a registration event is published. |
| J2-S2 verify | `ShopAuthResolver.verifyCustomerAccount` (:136) | Verify with a token and set a password. |
| J2-S3 sign in | `ShopAuthResolver.login` (:68) or `authenticate` (:84) | Authenticate through an authentication strategy. |
| J2-S4 reset password | `ShopAuthResolver.requestPasswordReset` (:199), `resetPassword` (:214) | Request a token, then reset with the token. |

### J3 Order fulfilment (admin API)

| Step | Entrypoint symbol | Definition |
|---|---|---|
| J3-S1 settle payment | `OrderResolver.settlePayment` (order.resolver.ts:88) | Settle an authorized payment. |
| J3-S2 create fulfilment | `OrderResolver.addFulfillmentToOrder` (:108) | Create a fulfilment for order lines through a `FulfillmentHandler`. |
| J3-S3 ship / deliver | `OrderResolver.transitionFulfillmentToState` (:190) | Move the fulfilment through the fulfilment state machine (`Shipped`, `Delivered`). |
| J3-S4 cancel or refund | `OrderResolver.cancelOrder` (:118), `refundOrder` (:128) | Cancel or refund. |

### J4 Promotions applied to the cart (shop API)

| Step | Entrypoint symbol | Definition |
|---|---|---|
| J4-S1 apply coupon | `ShopOrderResolver.applyCouponCode` (shop-order.resolver.ts:455) | Apply a coupon; promotion conditions and actions are evaluated. |
| J4-S2 change quantity | `ShopOrderResolver.adjustOrderLine` (:398) | Quantity change re-runs the order calculation. |
| J4-S3 remove line | `ShopOrderResolver.removeOrderLine` (:425) | Remove a line; promotions recalculated. |

### J5 (optional, see U9) Catalog browse and search (shop API)

`ShopProductsResolver.products` (shop-products.resolver.ts:46), `product` (:56), `collection` (:103), `search` (:130; defined with `...args: any`, so a likely U site by design).

### Journey ownership

The owner (or the independent person who knows the application, decision U3) must confirm every step name and boundary before the lock. I wrote the table from reading code, so by the plan's own rule ("declared by someone who knows the application") my draft is a proposal, not a declaration.

## 5. Ground truth: e2e specs per journey

### 5.1 Mapping (spec files at the pin, `packages/core/e2e/`)

| Journey | Spec files proposed as the driver | Exercised steps seen in test titles |
|---|---|---|
| J1 | `shop-order.e2e-spec.ts`, `order.e2e-spec.ts` (shop part), `payment-process.e2e-spec.ts` | add item, shipping, transitions, add payment; `order.e2e-spec.ts` has `settlePayment succeeds, onStateTransitionStart called` at line 472 |
| J2 | `shop-auth.e2e-spec.ts` | register, verify, login, password reset |
| J3 | `order.e2e-spec.ts` describe `fulfillment` (starts line 580), `order-fulfillment.e2e-spec.ts` | 'creates the first fulfillment' (626), transition to Shipped (791) and Delivered (823); `order-fulfillment` 'creates fulfillment based on args' (149), 'onFulfillmentTransition is called' (170), 'can prevent state transition' (175), 'throwing from createFulfillment returns CreateFulfillmentError result' (186) |
| J4 | `order-promotion.e2e-spec.ts`, `promotion.e2e-spec.ts`, `shop-order.e2e-spec.ts` coupon tests | apply coupon, adjust and remove lines |
| J5 | `shop-catalog.e2e-spec.ts`, `product.e2e-spec.ts` (shop part) | list, get, search |

### 5.2 Rules for using a spec as step ground truth

- The mapping from spec test (by `describe` and `it` title) to journey step is written by the journey owner before coverage is collected, and committed with its hash.
- A test that exercises several steps is mapped to all of them but contributes must-reach symbols only to steps where it is the only test in the mapping that reaches that step's entrypoint; otherwise a step's coverage is whatever the step's dedicated tests executed (section 6.3).
- Tests that fail in the verification run (3.3 step 4) are excluded from ground truth, and the exclusion list is recorded. Any exclusion decided after seeing analyzer output is forbidden (S6).

### 5.3 Known weakness stated in advance

Many Vendure e2e files are stateful sequences (later tests rely on earlier ones, shared database). A single test often cannot be run alone. So step-level isolation is not a given (section 6.3).

## 6. V8 coverage protocol

### 6.1 What coverage is

Function-level V8 coverage (`NODE_V8_COVERAGE` or `v8.takeCoverage`) with the swc-transformed code mapped to source via source maps, restricted to files in scope (section 2.2). Output per step: the set of source functions that executed (count above zero).

### 6.2 What coverage can and cannot establish

| Can | Cannot |
|---|---|
| A function executed at least once while the step's tests ran. It is a lower bound on what the step touches on the paths the tests took. | That a change to the function changes the step's result (execution is not causality; a logging helper executes everywhere). |
| That a symbol is not executed by this scenario (so a labeled "not impacted" is supported only for this scenario, not for other data or config). | Dispatch targets not taken by the tests, config combinations not tested, error paths without tests. |
| Mapping holds only where source maps resolve. | Anything swc inlines or renames without a source-map entry, and class field initializers executed at module load (these are attributed to module load, not to the step). |

Consequence for labels: a symbol executed in the scenario is a **must-reach candidate**, not an "impacted" truth by itself. The plan's own definition is used unchanged: impacted if the changed symbol executes in the scenario, or the labeler documents a resolved call chain the scenario does not exercise. Coverage is evidence for the first case only. Symbols that execute for every step (bootstrap, logger, config load, database connection setup) must be removed from must-reach by a written, pre-registered rule (6.4), not by judgment after the fact.

### 6.3 Per-step isolation

Two mechanisms, to be dry-run in 3.3; the lock records which one worked (decision U4):

- M-a: call `v8.takeCoverage()` between tests through a vitest setup hook keyed on the test title, so each step's tests produce their own coverage delta.
- M-b: run a step's tests with `-t <title pattern>` plus the preceding setup tests that it depends on, and take whole-process coverage.
- Fallback if neither isolates steps: coverage is collected at the **journey** level (spec file set) and the must-reach unit becomes (journey, symbol) not (step, symbol). This weakens G1b-1 as written. It requires an owner-approved amendment before the run, not after (U4).

### 6.4 Must-reach definition, fixed before measuring

For each step: at least 3 functions, in the production scope, executed in the step's coverage, **and** not executed in the baseline setup coverage (server boot with no test body, plus the journey's `beforeAll`), **and** at least two call edges away from the entrypoint in the source (so the entry resolver itself and its direct service are not counted as trivial). If a step has fewer than 3, the step is reported with its actual count and does not count toward the three-journey minimum. Selection among more than 3 candidates uses a seeded draw (U7), recorded before the analyzer runs. Thresholds and distance are the plan's wording plus one proposed filter (distance at least 2); the distance filter is a decision for the owner (U6).

### 6.5 Independence

Coverage is collected and the must-reach lists produced before the analyzer runs on Vendure, and the lists are committed with their SHA-256 (section 11). The lists are produced by a script that does not import ImpactGraph.

## 7. Labeled changes and expected impact

### 7.1 Composition (from IMPLEMENTATION_PLAN 4.2, unchanged)

At least 30 changes: 8 leaf utilities, 6 middle-layer services, 4 interface implementations, 4 types or interfaces, 4 cosmetic (comments or blanks only), 4 unrelated to any journey.

### 7.2 Candidate pools (defined by rule, not by hand-picking)

A symbol is a candidate for a category only by a mechanical rule written down before the draw, computed from the pinned source and coverage with no ImpactGraph output:

| Category | Rule (summary) |
|---|---|
| Leaf utility | Function or method in scope with zero outgoing calls to other in-scope functions, executed in at least one journey's coverage. |
| Middle-layer service | Method of a class in `service/services` or `service/helpers`, executed in at least one journey's coverage, with at least one in-scope callee. |
| Interface implementation | Method of a class that `implements` an interface or extends an abstract class declared in scope (for example a `*Strategy` or `PaymentMethodHandler` implementation). |
| Type or interface | Exported `interface` or `type` declaration in scope whose members are referenced by at least one executed function. |
| Cosmetic | A comment or whitespace insertion in a function that is executed in a journey. No behavior change. |
| Unrelated | Function in scope not executed in any journey's coverage and not on any documented call chain from a journey entrypoint (documented by the labeler with the call-site list). |

Draw: seeded pseudo-random with the seed and algorithm committed before the draw (U7). Each category's pool size is recorded. If a pool has fewer than the required number of candidates, the category is reported short; counts are never padded (S7).

### 7.3 What a change is

A mechanical edit recipe (file, line range, operation, e.g. "insert a comment on line N" or "change the returned literal on line N"), kept as data, not code from Vendure. Behavior-changing edits for impact categories are recipes that the analyzer reads only as "this symbol changed" (a changed-symbol list), as ImpactGraph's `impact` input does; the harness does not need to apply them to a working tree to measure impact. If applying them is needed, it is done on a scratch copy and never committed to Vendure.

### 7.4 Expected impact: defined independently

For each change, the labeler states for every (journey, step) pair: `impacted` or `not impacted`, with the rule that decided it:

1. `impacted-executed`: the changed symbol is in the step's coverage (section 6) (mechanically derived).
2. `impacted-documented-chain`: not covered by the tests, but the labeler writes the call chain (symbol to symbol, file:line each hop) from the changed symbol to the step's entrypoint. A chain that uses event bus, strategy or handler dispatch must say which dispatch and which concrete target.
3. `not-impacted`: neither.

The independent labeler (U3) signs the label file. **The author of the analyzer may not label, edit or approve the labels.** I may produce the mechanical parts (rules 1 and 3 from coverage) and the candidate pools; judgment parts (rule 2, and every "unrelated" decision) are the labeler's.

## 8. Review of expected impact before analyzer execution

Order, each step committed with hashes before the next:

1. Coverage lists and candidate pools produced (script, no analyzer).
2. Draw executed with the pre-committed seed; changed-symbol list and recipes committed.
3. Labeler fills the label CSV (columns: change id, journey, step, impacted yes/no, rule, chain if rule 2, comment).
4. A **second** person (or the owner) reviews a seeded sample of 20 labeled pairs plus all rule-2 chains, writes agree/disagree/unsure. Disagreements are resolved by the owner and recorded, not by the author.
5. Label file frozen and hashed. The analyzer is run only after step 5 (stop condition S8 if the order is broken).
6. After the run, labels are not edited. A label error found later is reported as a finding with its own classification (labeling error), and the metric is reported both with and without that pair, as the plan's report rules require; thresholds are never reassessed because of it.

## 9. Dynamic dispatch: how it is evaluated

### 9.1 The rule, written before measuring

Where dispatch depends on runtime registration or configuration, the analyzer is correct to report `unknown` or `potential` with a stated reason, and incorrect to report `confirmed` or `strongly_supported` unless a static chain supports it. A dispatch case counts as passed only if the report level is not higher than the evidence allows. Silently guessing a concrete target is a failure, even if the guess is right.

### 9.2 Catalog of dispatch cases in scope (found by reading the pin; counts from `grep`)

| Kind | Where | Expected analyzer behavior |
|---|---|---|
| Event bus | `eventBus.publish` called 169 times in 36 files; 17 event subscriptions through `eventBus.ofType`; `OrderService` publishes `OrderEvent` (order.service.ts:512) | No static edge from publisher to subscriber. Reports from a publisher change to a subscriber's effect must be `unknown`, not `strongly_supported`. A path from subscriber code to a step that goes only through event-bus subscribe is also not confirmed. |
| Payment handler | `handler.createPayment` (payment.service.ts:153) with `PaymentMethodHandler` chosen at runtime | Call on a variable typed as the handler class or interface. Report at most what P-A (interface property) or the call-site class allows; the concrete handler is `unknown`. |
| Fulfilment handler | `FulfillmentHandler` chosen by configuration (J3-S2) | Same. |
| Strategies | `orderItemPriceCalculationStrategy.calculateUnitPrice` (order.service.ts:2686, order-modifier.ts:664, order-testing.service.ts:139), `shippingCalculator.getEligibleShippingMethods`, `activeOrderStrategy`, `orderPlacedStrategy` and the other `*Strategy` fields on config | Targets are config instances. Expected `unknown` for the concrete strategy; the interface-level path may exist. |
| State machines | `OrderStateMachine`, fulfilment state machine, with `onStateTransitionStart` hooks (order.e2e-spec.ts:472) | Transition table is data. Which state's hook runs is runtime. Expected `unknown` or `potential`. |
| NestJS DI and decorators | `@Inject`, module providers, resolver registration | Not a call edge. Entry binding by journey declaration only. |
| GraphQL field resolvers and `...args: any` | `ShopProductsResolver.search(...args: any)` | Likely U; report level must not exceed `potential`. |

### 9.3 Evaluation (all computed from the same labeled changes, no extra labeling)

For every labeled impacted pair whose labeled chain (rule 2) or coverage path passes through a dispatch kind above, record the analyzer's reported level and classify:

- `correctly-unknown`: reported `unknown` or `potential` with reason, and the pair is impacted (acceptable, counts toward G1b-5).
- `under-reported`: `no-evidence` (counts as a false negative, G1b-2).
- `over-confident`: `confirmed` or `strongly_supported` through a dispatch edge without a static chain (the failure we care most about).
- `correct-resolved`: reported at `strongly_supported` or `confirmed` with a static chain that is checked by the reviewer to be real.

Proposed registered metric, new, not in the plan: **G1b-D (dispatch over-confidence): number of impacted or not-impacted pairs through dispatch reported at `confirmed` or `strongly_supported` without a reviewer-verified static chain; pass is 0.** This is a proposal for the owner (U5), not a threshold I set.

## 10. Fixed metrics and thresholds

### 10.1 Adopted unchanged from IMPLEMENTATION_PLAN 4.2 (the plan's text is registered; P1 ratification still pending)

| ID | Pass |
|---|---|
| G1b-1 strict recall of must-reach symbols at `strongly_supported` or `confirmed` | at least 75% |
| G1b-2 labeled impacted pairs reported `no-evidence` | at most 5% |
| G1b-3 precision at `confirmed` | at least 95% |
| G1b-4 cosmetic 0 reported; unrelated at `confirmed` or `strongly_supported` 0; unrelated at `potential` or `unknown` at most 25% | as listed |
| G1b-5 impacted pairs reported only as `unknown` | at most 30% |
| G1b-6 vs baseline B (the same Program, entrypoint file transitively imports changed file): ImpactGraph precision at least baseline precision plus 15 points and recall at least baseline recall minus 2 points | as listed |

These are not mine to change and I did not change them. Two things I flag for the owner and do not resolve:

- G1b-3 has no minimum count of `confirmed` pairs. With few `confirmed` pairs, 95% precision can pass on 19 of 20 or on 1 of 1. A minimum count is a decision (U8).
- G1b-1, G1b-2, G1b-5 depend on the per-step isolation (section 6.3). If the fallback applies, the unit changes and the owner must amend before the run.

### 10.2 Proposed additions, needing approval

- G1b-D from section 9.3, threshold 0.
- Report-only (no pass/fail): per-category recall and precision, per dispatch kind table, count of pairs whose evidence includes a `U(reason)` call site, and the distribution of levels. Report-only metrics cannot be used to claim success.

### 10.3 What the report must say regardless

It lists every false positive and false negative with its evidence chain and a cause class (extractor defect, true static limit, labeling error). Findings are reported separately from measured results. Passing G1b-1..6 is not a claim that classification quality in G1a improved or that cross-platform behavior is verified (CI on Linux and macOS has not run).

## 11. Reproducibility and artifact locations

All under `bench/g1b-discovery/` (nothing in G1a or P-B directories):

| Path | Content |
|---|---|
| `bench/g1b-discovery/G1B_SCOPE_LOCK_vendure.md` | This document, then the locked version with its commit hash recorded in DECISIONS.md |
| `bench/g1b-discovery/env/ENVIRONMENT_RECORD.md` | Versions, lockfile hashes, commands, exit codes (3.3) |
| `bench/g1b-discovery/journeys/*.yml` | Journey declarations (entrypoint symbols, step names) |
| `bench/g1b-discovery/coverage/` | Raw V8 files (git-ignored if large) and `must-reach-<journey>.json`, `SHA256SUMS` |
| `bench/g1b-discovery/scripts/` | Coverage collector, must-reach builder, candidate-pool builder, seeded draw. None imports ImpactGraph. |
| `bench/g1b-discovery/changes/` | Pools, seed, drawn change list, recipes, `SHA256SUMS` committed before labeling |
| `bench/g1b-discovery/labels/labels.csv` | Labeler output, reviewer column, frozen hash |
| `bench/g1b-discovery/results/` | Analyzer outputs (created only after step 5 in section 8), with `SHA256SUMS` |

Each artifact records: Vendure commit SHA, analyzer commit SHA, Node and bun versions, OS, seeds, command lines, and SHA-256 of every input. Large runs use `--max-old-space-size=12288`. Re-running from the clone, the record and the scripts must reproduce the same hashes for the coverage lists and the draw; analyzer output is compared by `graph.json` hash as in G1a. No result is overwritten; a re-run gets a new directory name.

## 12. Stop conditions

| ID | Condition | Action |
|---|---|---|
| S1 | Environment verification (3.3) fails and cannot be fixed without changing Vendure source or the pinned commit | Stop. Report. The owner decides the RealWorld dry-run fallback or another application. I do not switch on my own. |
| S2 | Fewer than 3 journeys have at least 3 steps each with at least 3 must-reach symbols under the rules of 6.4 | Stop. Report actual counts. Do not lower the rules. |
| S3 | No independent labeler (U3) | Stop before labeling. |
| S4 | `@vendure/common` or other workspace imports resolve to `any` inside the Program (checked as a count of unresolved imports before measurement) | Stop; this is an environment issue, not a result. |
| S5 | `packages/core/dist` exists, or the Program includes e2e or spec files | Stop; fix the environment, rerun the check, record. |
| S6 | Any change to tsconfig, scope, exclusions, must-reach rules or thresholds after the first analyzer run or after seeing any analyzer output | Not allowed. The run is voided and flagged; changes need owner approval and a new directory. |
| S7 | A category pool is smaller than required | Report the category as short; do not pad or borrow from another category. |
| S8 | Analyzer run before labels are frozen and hashed | Void the run. |
| S9 | The analyzer needs a code change to run on Vendure (crash, out of memory beyond the documented flag) | Stop. Report as a finding. Any fix is a separate owner-approved revision recorded like P-A, and it never changes the G1b scope. |
| S10 | A reviewer disagreement rate on the 20-pair review sample above a level the owner sets before review (U11) | Stop labeling; owner decides. |

## 13. Unresolved decisions for the owner

| ID | Decision | My recommendation (not binding) |
|---|---|---|
| U1 | Package manager: bun (as the repo expects) or npm workspaces | bun with the frozen lockfile, so dependency versions follow the repo. Needs an owner install. |
| U2 | Use a full pinned clone in a directory outside this repository for the environment step | Yes. The sparse clone lacks `e2e-common/`, `packages/common`, and `bun.lock`-driven installs. |
| U3 | Who is the independent labeler and the second reviewer (P3), and who is "someone who knows the application" for journey declarations | The owner cannot be both author of drafts and sole approver; at least one person other than the analyzer author. |
| U4 | Per-step coverage mechanism (M-a or M-b), and approval of the journey-level fallback (with metric unit change) if neither isolates steps | Try M-a first in the dry run; decide the fallback only after seeing whether it works. |
| U5 | Add G1b-D (dispatch over-confidence = 0)? | Yes; it measures the "return Unknown, do not guess" requirement directly. |
| U6 | Add the "at least 2 hops from the entrypoint" filter for must-reach | Yes, otherwise trivial symbols inflate recall. Needs approval because it is not in the plan text. |
| U7 | Seeds and algorithm for the must-reach and change draws | Owner chooses the seeds (G1a used 20261208 and 20261209 for P-B; they must not be reused). |
| U8 | Minimum number of `confirmed` pairs for G1b-3 to count | Owner to set before measurement; below it, G1b-3 is reported "not evaluable" rather than passed. |
| U9 | Include optional J5 (catalog)? | Skip for the first lock unless fewer than 3 of J1 to J4 survive 6.4. |
| U10 | GPLv3 handling of excerpts in artifacts | Keep as in section 1; owner to confirm. |
| U11 | Acceptable disagreement level for the label review sample (S10) | Owner to set. |
| U12 | How to run G1b before M4 and M5 exist: an interim bench driver on the M3 API (bench-only, no analyzer change), or wait for M4 and M5 | Owner decision. The plan says G1b follows M5; this lock does not start M4. |
| U13 | P1: ratify the G1b thresholds in 10.1 | Required before the first run. |
| U14 | Confirm step names in section 4 and the exact resolver method names marked UNVERIFIED | Needs the journey owner. |

## 14. Not done, on purpose

No analyzer run, no install, build, test or coverage command, no change to analyzer code, G1a or P-B records, and no claim that G1b has passed or failed. This lock becomes effective only when the owner answers U1 to U14, the environment record (3.3) exists, and the lock is committed with its hash.
