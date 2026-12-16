# Proposal: v0.2 Opt-In Framework Adapters (DRAFT — NOT APPROVED)

**Status:** DRAFT technical proposal for owner review. **Nothing here is approved, scheduled, or implemented in `src/`.** Core MVP v0.1.x behavior remains unchanged.

**Motivation (from G1b `run-2` diagnostics):** In `bench/g1b-discovery/GATE_RUN2_FINAL_REPORT.md` (STOPPED AT S10, frozen labels) and `docs/DECISIONS.md` row `fe`, all 71 false negatives on Vendure core came from four framework/runtime boundaries rather than core TypeScript extractor defects:

| Boundary | G1b `run-2` FNs | Representative changes |
|---|---:|---|
| TypeORM subscribers & entity hydration | 29 | `C20`, `C03`, `C15` |
| NestJS DI (`@Injectable`, `APP_GUARD`, constructor token injection) | 19 | `C13` |
| State-machine / strategy / cache hooks | 13 | `C17`, `C22`, `C07`, `C14` |
| GraphQL field serialization / getters | 10 | `C02` (0 static reads in `packages/core/src/`) |

---

## 1. Core Architecture: Built-In, Opt-In `FrameworkAdapter` Modules

Consistent with `docs/ARCHITECTURE.md` section 4 (no dynamic plugin loader in the MVP), v0.2 should **not** load arbitrary third-party plugins at runtime. Instead:

1. **Statically compiled, opt-in adapters:** Each framework adapter is a built-in module registered statically in the analyzer and **disabled by default**. Users opt in explicitly via `.impactgraph/config.yml`:
   ```yaml
   adapters:
     - nestjs-di
   ```
   With `adapters` omitted or empty, v0.2 produces byte-identical graphs and reports to v0.1.x.

2. **Adapter interface (`EvidenceProvider` extension):**
   - Receives the already-built TypeScript `Program`, `TypeChecker`, and core `SymbolIndex`.
   - Emits candidate edges tagged with `origin: "framework"`, an adapter ID, a mandatory reason code (`di-resolution`, `orm-entity-lifecycle`, `graphql-field-serialization`), and concrete source-location evidence (file, line, decorator/token expression).
   - **Unresolved sites still never become edges:** if a binding is dynamic, ambiguous, or multi-provider, the adapter records an unresolved site and emits no edge.

3. **Engine-enforced trust cap (critical invariant):**
   - The evidence ceiling is enforced centrally in the `graph` / `impact` classification layer, **not** inside individual adapters.
   - Any edge with `origin: "framework"` is clamped to **at most `strongly_supported`** (and `potential` for broad lifecycle hooks such as entity hydration).
   - **Never `confirmed`:** A mandatory invariant test must fail the build if any `origin: "framework"` edge or any path containing one is ever classified as `confirmed`. This preserves ImpactGraph's core trust contract even if an adapter contains a bug.

---

## 2. Prioritized Adapter Order (ROI vs. False-Positive Risk)

| Priority | Adapter | Reason code | G1b `run-2` FNs | Engineering complexity | FP risk | Recommendation |
|---|---|---|---:|---|---|---|
| **1** | **NestJS DI** | `di-resolution` *(already reserved in `ROADMAP.md`)* | 19 | Medium (bounded syntax: `@Injectable`, `@Module.providers`, `APP_GUARD`, constructor parameter tokens) | Low (if restricted to unambiguous single-provider bindings) | **Build first** to prove the `FrameworkAdapter` architecture with minimal FP risk. |
| **2** | **TypeORM subscribers** (then optional hydration) | `orm-entity-lifecycle` | 29 | Medium for subscribers (`@EventSubscriber` + `listenTo()`), High for hydration | Medium (subscribers) / High (hydration) | **Highest raw FN payoff.** Start with explicit `listenTo()` subscribers (`strongly_supported`); defer broad hydration or cap it at `potential` only. |
| **3** | **GraphQL field serialization** | `graphql-field-serialization` | 10 | Medium (schema/decorator `@ObjectType`/`@Field` + `@Resolver` return-type mapping) | Medium | Build third once DI and subscriber patterns are validated. |
| **4** | **State-machine / strategy / cache hooks** | *(none — do not build adapter)* | 13 | High (app-specific, non-standard conventions) | Very high | **Do not build a generic adapter.** Document as a known static boundary, or consider an optional user-declared hook map in `.impactgraph/config.yml`. |

*(Note for owner: TypeORM ranks #1 on raw FN count [29 vs 19], but NestJS DI is recommended first because its syntax is bounded and its FP risk is lower. The owner can invert #1 and #2 if raw recall on ORM-heavy apps is the primary goal.)*

---

## 3. Validation & Anti-Overfitting Discipline

Per `docs/ARCHITECTURE.md` §5.2 (`di-resolution` was deferred until ground truth exists) and `docs/IMPLEMENTATION_PLAN.md` §3:

1. **No tuning on the evaluation set:** Measuring FN reduction and FP delta against G1b `run-2` Vendure labels is diagnostic only. Never tune heuristics on Vendure and claim validated accuracy on Vendure.
2. **Fresh held-out ground truth per adapter:** Before any adapter moves from experimental to supported, evaluate it on a pre-registered, held-out open-source TypeScript app (for example, a small MIT/Apache NestJS or TypeORM app) with independent labels, reporting:
   - FN reduction,
   - FP delta (including any new `strongly_supported` / `potential` noise on unrelated changes),
   - Zero `confirmed` edges originating from framework adapters.
3. **Separate branch:** All v0.2 adapter work must live on a dedicated feature branch (e.g., `v0.2-adapters`) until the owner approves merging and releasing.
