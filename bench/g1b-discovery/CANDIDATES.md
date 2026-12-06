# G1b candidate discovery (separate from the G1a and P-B records)

Status: discovery only. No benchmark was run, no scope was set, no target is selected, the analyzer was not changed. Final choice needs owner approval. Date of reading: 2026-12-06.

How this was produced: repository metadata and file trees from the GitHub API, then partial sparse checkouts (blobs on demand, no install, no build, no execution) under `bench/g1b-discovery/work/` (git-ignored) to read controllers, services and tests. Counts are path heuristics (non-test = `.ts`/`.tsx` not matching `.spec.`, `.test.`, `/test`, `/tests/`, `/e2e/`); test-file counts are not coverage. **Test coverage was not measured for any candidate.** Licenses are read from the LICENSE file or the GitHub field; "suitable for research" is my reading of the license text, not legal advice.

What G1b needs, from the plan: a real application, journeys declared by entrypoint symbols, labeled code changes, and V8 coverage from runnable scenarios as ground truth. So the ranking below asks one question: how well can journey-level impact be validated on this code.

## Ranking (by suitability for validating journey-level impact)
1. **Vendure core** (e-commerce): strongest scenarios and the clearest user workflows; heaviest and most dynamic.
2. **Immich server** (photo library): clear workflows and controller classes; many workspace packages and a job/event bus.
3. **Docmost server** (wiki / CMS): clear workflows, class-based; a missing commercial submodule and little end-to-end testing.
4. **Rallly web** (scheduling / booking): the best-named user-journey tests, but routers are object literals, which the analyzer attributes only at router level.
5. **RealWorld NestJS + MikroORM** (blog API): smallest and easiest, documented behavior, but too small and too lightly tested to carry G1b alone. Suggested only as a cheap dry run of the G1b protocol.

---

## 1. Vendure (`packages/core`)
| | |
|---|---|
| Repository, commit | https://github.com/vendurehq/vendure, `13b5a596ca20c251c4e0005a091cc2d7354021e3` (master, pushed 2026-12-06) |
| License | Dual: GPLv3 (Community Edition) or Vendure Commercial License (`LICENSE.md`; GitHub reports NOASSERTION). Research use under GPLv3 is fine; there is a CLA directory for contributors. |
| Purpose, workflows | Headless e-commerce framework with a shop API and an admin API (GraphQL): browse and search, cart, checkout, payment, customer accounts, order fulfilment, promotions. |
| Size, tests | `packages/core/src`: 728 non-test files, 132 unit spec files; `packages/core/e2e`: 131 `*.e2e-spec.ts` files that run real flows against a test server (coverage unmeasured). The monorepo has about 2,700 non-test TS files in all (dashboard 788, admin-ui 552, core 731, others). |
| tsconfig | `packages/core/tsconfig.json` extends the root `tsconfig.json`; it has no `include`, so it covers everything under `packages/core` (src, e2e, build helpers). One-tsconfig analysis is feasible. Needs `npm`/`pnpm` install; `@vendure/common` is imported 747 times and resolves through a workspace link that may need the package built. |
| Proposed journeys (entrypoint symbols) | **J1 Add to cart:** `ShopOrderResolver.addItemToOrder` (`api/resolvers/shop/shop-order.resolver.ts:335`), then `OrderService.addItemToOrder` (`service/services/order.service.ts:669`). **J2 Pay for an order:** `ShopOrderResolver.setOrderShippingAddress` (`:150`), `transitionOrderToState` (`:318`), `addPaymentToOrder` (`:485`), then `OrderService.addPaymentToOrder` (`order.service.ts:1479`) and `PaymentService.createPayment` (`payment.service.ts:134`). **J3 Register and sign in:** `ShopAuthResolver.registerCustomerAccount` (`shop-auth.resolver.ts:113`), `login` (`:68`). **J4 Browse and search the catalog:** `ShopProductsResolver.search` (`shop-products.resolver.ts:130`), `product` (`:56`). **J5 Fulfil an order (admin):** `OrderResolver.addFulfillmentToOrder` (`api/resolvers/admin/order.resolver.ts:108`). |
| Cross-module and dispatch | Resolver to service to repository across `api/`, `service/`, `entity/`; `OrderService` publishes `OrderEvent` through `eventBus.publish` (`order.service.ts:512`), consumers subscribe with `eventBus.ofType` (17 event subscriptions; `eventBus.publish` is called 169 times in 36 files); payment goes through a configurable `PaymentMethodHandler` (`handler.createPayment` at `payment.service.ts:153`), an interface-style strategy chosen at runtime; the order state machine (`service/helpers/order-state-machine/`) and many `*Strategy` config objects are injected. |
| Validation | The e2e specs exercise exactly these flows (add item, checkout, payment, fulfilment). V8 coverage of a spec run gives ground truth for which functions a journey touches. GraphQL schema documents the operations. |
| Risks for ImpactGraph | Largest and most dynamic candidate: strategy and event dispatch will produce H and U sites; resolvers are class methods (good) but wired by decorators and DI; `eventBus.ofType` subscriptions are not linked (no static edge from publisher to subscriber); plugin hooks. Workspace packages must resolve or imports become `any`. Heavier than the other candidates to run the e2e suite (databases, build). |

## 2. Immich (`server`)
| | |
|---|---|
| Repository, commit | https://github.com/immich-app/immich, `a703878dd77033f004c065951ab13622e35190bf` (main, pushed 2026-12-06) |
| License | AGPL-3.0 (LICENSE file). Fine for research reading and analysis. |
| Purpose, workflows | Self-hosted photo and video library: upload, albums, sharing links, auth and API keys, search, memories, background media processing. |
| Size, tests | `server/src`: 479 non-test TS files, 120 spec files; `server/test`: 128 TS files including 78 "medium" specs that use a real database; `e2e/` project separately. Coverage unmeasured. |
| tsconfig | `server/tsconfig.json` (`include`: src, test; paths `src/*`, `test/*`). One-tsconfig feasible. The server imports workspace packages (`@immich/sql-tools` 77, `@immich/nestjs-standard-schema` 54, `@immich/plugin-sdk` 12, `@immich/native-core` 4), which need install and possibly a native build. |
| Proposed journeys | **J1 Upload an asset:** `AssetMediaController.uploadAsset` (`controllers/asset-media.controller.ts:76`) then `AssetMediaService`. **J2 Sign in:** `AuthController.login` (`controllers/auth.controller.ts:40`) then `AuthService`. **J3 Create an album and add assets:** `AlbumController.createAlbum` (`album.controller.ts:47`), `addAssetsToAlbum` (`:120`) then `AlbumService`. **J4 Share a link:** `SharedLinkController` (`shared-link.controller.ts:52`, create/get methods). **J5 Process an upload in the background:** the `@OnJob` handlers of `MetadataService` and `MediaService` (66 `@OnJob` uses in `services/`). |
| Cross-module and dispatch | Controller to service to repository, all injected by class type; an event and job bus keyed by string names (`@OnEvent({ name: 'ConfigUpdate' })`, `@OnEvent({ name: 'JobRun' })`, 163 uses of `@OnEvent`/`@OnJob`) decouples producers from handlers. |
| Validation | Strong: 120 unit specs plus 78 DB-backed medium specs and an e2e project; |
| Risks | Job and event dispatch is by name, so J5 style journeys will have no static link between producer and handler (this is a known blind spot, useful to measure). Workspace packages and `skipLibCheck` produce `any` if not built.  |

## 3. Docmost (`apps/server`)
| | |
|---|---|
| Repository, commit | https://github.com/docmost/docmost, `9974682ab98b9bf1f7eb4f7f62fc475e07738c4a` (main, pushed 2026-12-04) |
| License | AGPL-3.0. `apps/server/src/ee` is a git submodule (`docmost/ee`) with a separate license and is not in the repository checkout. |
| Purpose, workflows | Collaborative wiki / documentation (spaces, pages, comments, sharing, search, export, real-time editing). |
| Size, tests | `apps/server`: 527 non-test TS files, 183 spec files (many in `collaboration/`), one e2e spec in `test/`. Coverage unmeasured. The e2e side is the thinnest of the five. |
| tsconfig | `apps/server/tsconfig.json` (no `include`; `paths` for `@docmost/db/*`, `@docmost/transactional/*`, `@docmost/ee/*`, and two built `dist/*.d.ts` files of `packages/base-formula`). One-tsconfig is feasible only after building that package; the `ee` paths do not resolve. 16 files load enterprise modules through optional `require('./ee/...')` calls, which the analyzer will report as unresolved `require` sites. |
| Proposed journeys | **J1 Create a page:** `PageController.create` (`core/page/page.controller.ts:208`) then `PageService.create` (`core/page/services/page.service.ts:129`). **J2 Sign in:** `AuthController.login` (`core/auth/auth.controller.ts:57`). **J3 Comment on a page:** `CommentController.create` (`core/comment/comment.controller.ts:55`). **J4 Share a page:** `ShareController.create` (`core/share/share.controller.ts:165`). **J5 Search and export:** `SearchController.pageSearch` (`core/search/search.controller.ts:60`), `ExportController.exportPage` (`integrations/export/export.controller.ts:54`). |
| Cross-module and dispatch | Controller to service to repo (Kysely); `@OnEvent` listeners (7) fire on `eventEmitter.emit(EventName.PAGE_CREATED, ...)` in `page.service.ts:1102`; the audit service is injected through a token to an interface (`@Inject(AUDIT_SERVICE) private readonly auditService: IAuditService`), a real interface-dispatch case; queues and the collaboration gateway add runtime paths. |
| Validation | Unit specs exist but cover editing and collaboration internals more than the HTTP journeys; only one e2e spec. Behavior is documented in the product docs, not in a machine-readable spec. |
| Risks | Missing `ee` submodule and unbuilt package make some imports unresolved; weak journey-level tests; event-name dispatch. |

## 4. Rallly (`apps/web`)
| | |
|---|---|
| Repository, commit | https://github.com/lukevella/rallly, `72f6d1702d3c9d4ac88f5a68e77ae1d11fc612cd` (main, pushed 2026-12-06) |
| License | AGPL-3.0. |
| Purpose, workflows | Scheduling and booking: create a poll for finding a meeting time, invite, vote, finalize and book, event types and calendar connections, spaces and billing. |
| Size, tests | `apps/web`: 845 non-test TS/TSX files, 99 unit test files under `src`, 37 Playwright spec files in `apps/web/tests` (for example `create-delete-poll`, `invite-ballot`, `authentication`, `closed-poll-writes`, `edit-options`, `email-invites`) that read as user journeys. Coverage unmeasured. |
| tsconfig | `apps/web/tsconfig.json` extends `@rallly/tsconfig/next.json` which extends `@tsconfig/next`; includes all `.ts`/`.tsx`/`.js` under `apps/web`; `paths` `@/*`. Feasible after a pnpm install; workspace packages `@rallly/ui` (146 imports), `@rallly/database` (101), `@rallly/emails` and others must resolve (symlinks into `packages/*`). |
| Proposed journeys | **J1 Create a poll:** the `polls.make` procedure (`src/trpc/routers/polls.ts:184`). **J2 Vote on a poll (participant):** the procedures that record a ballot were not located in the files read (the `polls/` folder holds `invites.ts`, `schema.ts` and scheduling helpers); the Playwright spec `invite-ballot.spec.ts` covers the flow, so the entry must be found before this journey is declared. **J3 Finalize and book:** `polls.book` (`polls.ts:1134`) and the finalize flow. **J4 Close and reopen a poll:** `polls.close` (`:1701`), `polls.reopen` (`:1587`). **J5 Sign up:** the auth router and `features/auth`. |
| Cross-module and dispatch | tRPC routers are object literals: `export const polls = router({ make: possiblyPublicProcedure...mutation(...) })`; `appRouter = mergeRouters(router({ auth, billing, ... }))`; procedures chain middleware (`publicProcedure`, `privateProcedure`, `spaceProcedure`). Feature modules under `src/features/*` hold services; emails are queued. |
| Validation | The Playwright journeys are the best documented user behavior of the five and map almost one to one onto journeys. |
| Risks | The analyzer indexes functions, methods, classes and variables, not members of an object literal, so a journey entry can only be the whole `polls` router const (owner-symbol attribution), which loses precision exactly where the application is organized. This is a real finding about fit, not a reason to hide it. Next.js App Router with server and client code in one tsconfig; AGPL; heavy dependency graph. |

## 5. RealWorld NestJS + MikroORM
| | |
|---|---|
| Repository, commit | https://github.com/mikro-orm/nestjs-realworld-example-app, `7a35be881af7ad755ce317cd34e205328ebe1bcb` (master, pushed 2026-11-25) |
| License | MIT (Martin Adámek). |
| Purpose, workflows | The "Conduit" blogging API from the RealWorld spec: register, log in, articles, comments, favorites, follow, tags. |
| Size, tests | 39 non-test TS files in `src/`; 3 spec files (user controller, user service, tag controller). Coverage unmeasured. The documented behavior is the RealWorld API spec and its Postman collection (external). |
| tsconfig | `tsconfig.json` (include `src/**/*`, `types: ["vitest/globals"]`). One-tsconfig feasible, but `src/config.ts` and `src/mikro-orm.config.ts` exist only as `.example` files (imported by `auth.middleware.ts`, `user.service.ts`, `app.module.ts`), so they must be created from the examples or the imports are unresolved. |
| Proposed journeys | **J1 Register and sign in:** `UserController.create` (`user/user.controller.ts:27`), `login` (`:38`), then `UserService.create`, `findOne`, `generateJWT`. **J2 Publish an article:** `ArticleController.create` (`article/article.controller.ts:46`), `ArticleService.create`. **J3 Read the feed:** `ArticleController.findAll` (`:20`), `getFeed` (`:28`), `ArticleService.findAll`, `findFeed`. **J4 Comment and favorite:** `ArticleController.createComment` (`:75`), `favorite` (`:95`). **J5 Follow an author:** `ProfileController.follow` (`profile/profile.controller.ts:18`), `ProfileService.follow`. |
| Cross-module and dispatch | Controller to service to entity manager across `article/`, `user/`, `profile/`, `tag/`; `AuthMiddleware implements NestMiddleware` is attached by the module and called by the framework (runtime dispatch); constructor injection is by class type, so most calls resolve. |
| Validation | Documented by the RealWorld spec, and its API test collection can be run against the server (needs MySQL via the provided docker-compose). Unit tests are few. |
| Risks | Too small to carry a G1b conclusion alone (39 files, few cross-module chains). Good as a dry run of the protocol. |

---

## Comparison
| | Vendure core | Immich server | Docmost server | Rallly web | RealWorld |
|---|---|---|---|---|---|
| License | GPLv3 or commercial | AGPL-3.0 | AGPL-3.0 (+ separate ee) | AGPL-3.0 | MIT |
| Non-test TS files | 728 | 479 | 527 | 845 | 39 |
| Unit specs / e2e-style specs | 132 / 131 | 120 / 78 medium + e2e project | 183 / 1 | 99 / 37 Playwright | 3 / external |
| Journey-level scenarios exist | Yes (e2e) | Yes (medium, e2e) | Weak | Yes (Playwright) | Spec, thin tests |
| Entrypoints are class methods | Yes | Yes | Yes | No (object-literal procedures) | Yes |
| Interface or strategy dispatch | Handlers, strategies, event bus | Event and job bus | `IAuditService` token, events | Middleware chains | Middleware |
| One-tsconfig feasible | Yes, after install and a possible build | Yes, after install and workspace build | Yes, after building one package; `ee` unresolved | Yes, after install | Yes, after creating two config files |
| Main blocker | Size, runtime wiring | Workspace and native packages | Missing submodule | Object-literal routers | Too small |

## Recommendation (not a selection)
For validating journey-level impact, Vendure core is the best fit on scenario strength and domain match (e-commerce was your first preference); Immich is the best second. Rallly is the most journey-shaped test suite but the analyzer's limitation on object-literal members would dominate its results, so it is more useful as a deliberate "known gap" test than as the primary target. RealWorld is a cheap way to rehearse the G1b protocol (declare journeys, label changes, run, compare with coverage) before a heavy run. No target is chosen until you approve one; if you choose, the scope lock (tsconfig, packages, install and build commands, pinned commit, journeys, labeled changes and expected impact recorded before any run) should be written before anything is measured, as in G1a.

## What was not done
No install, build, test run, coverage run, analyzer run or measurement. No journey was validated; the entrypoint names above were read from the source at the pinned commits. Coverage values, whether the e2e suites run on this machine, and whether workspace packages resolve are all unverified.
