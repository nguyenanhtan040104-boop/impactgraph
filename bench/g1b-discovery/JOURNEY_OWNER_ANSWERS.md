# Journey owner answer sheet (Vendure journeys J1 to J4)

Status: SUBMITTED BY THE OWNER (message of 2026-12-09), TRANSCRIBED, UNDER REVIEW. The sheet's own header read "drafted for review (to be reviewed and submitted by the journey owner)". Sections 1 to 6 below are the owner's text, transcribed without change of meaning. Section 7 is analyzer-side review notes and is not part of the owner's answers. No step is accepted as confirmed yet (see section 7). The previous blank template is in git history (commit b96824f).

Source: `G1B_SCOPE_LOCK_vendure.md` section 4 (verification status) and 8.3.

## 1. Qualification statement (one sentence, written by the journey owner)

I am a full-stack web developer and Computer Engineering graduate ([university removed]) with hands-on experience building TypeScript/Node.js applications and evaluating e-commerce backend workflows and GraphQL API architectures.

**Added sentence on Vendure experience (owner-confirmed 2026-12-09).** The text was first supplied as a conditional template ("use only if true") and was not the owner's wording; the owner then confirmed that it is true and asked that it be recorded verbatim: "Tôi chưa từng vận hành dự án Vendure thực tế trên môi trường production, nhưng đã tự cài đặt và chạy thử Vendure local để nghiên cứu luồng giỏ hàng, thanh toán và xử lý đơn hàng (order/payment/fulfilment) phục vụ cho việc phân tích kiến trúc GraphQL API."

## 2. Attestation (journey owner)

"I have not seen any ImpactGraph output for Vendure. I will not look at any until the label file is frozen and hashed. I did not write the analyzer or its benchmark scripts. I will not label changes or edit a label or a verdict."

Signed by: [name removed]   Date: 2026-12-09

## 3. Answers to the questions

**Q1.1** Is "add to cart" best represented by `addItemToOrder` alone, or by the pair of `addItemToOrder` and `adjustOrderLine`/`removeOrderLine` (the latter are in J4)?
Answer: `addItemToOrder` alone best represents the primary "add to cart" action in J1. `adjustOrderLine` and `removeOrderLine` are distinct cart-modification actions and are appropriately separated into J4.

**Q1.2** Is J1-S2 one step (set shipping address and method), two steps (address; method) or three (with `eligibleShippingMethods`)? In the usual storefront order, does the address come before the method, and is `eligibleShippingMethods` a step or a read?
Answer: J1-S2 should be split into two mutation steps: first `setOrderShippingAddress`, followed by `setOrderShippingMethod`. In the standard storefront checkout flow, setting the shipping address must come before selecting the shipping method because shipping eligibility and rates depend on the destination address. `eligibleShippingMethods` is a read-only GraphQL query used by the UI to fetch available options, not a state-mutating journey step.

**Q1.3** Is `transitionOrderToState` to `ArrangingPayment` required before `addPaymentToOrder` in the default order process, or only in some configurations?
Answer: Yes, in Vendure's default order process (`defaultOrderProcess`), transitioning the order state to `ArrangingPayment` via `transitionOrderToState` is strictly required before calling `addPaymentToOrder`. Calling `addPaymentToOrder` while the order is still in `AddingItems` will be rejected by the state machine.

**Q1.4** Is "pay" best defined as `addPaymentToOrder` alone, or should the follow-on effects it triggers (customer addresses, unsetting the active order) be left out of the step definition?
Answer: "Pay" is best defined as the `ShopOrderResolver.addPaymentToOrder` mutation entrypoint alone. Internal side effects triggered during payment settlement, such as saving customer addresses, updating stock levels, or unsetting the active session order, are downstream domain events/effects and should be excluded from the step boundary definition.

**Q2.1 to Q2.2** Is verification part of the same journey as registration in the default configuration, or does it depend on `requireVerification`?
Answer: In Vendure's default `authOptions` configuration, `requireVerification` defaults to `true`. Therefore, `verifyCustomerAccount` is a mandatory subsequent step to complete account activation in the default registration journey (whereas if `requireVerification` is explicitly set to `false`, registration completes immediately without verification).

**Q2.3** Use `login`, `authenticate`, or both as one step?
Answer: Use `ShopAuthResolver.login` for standard native username/password authentication. `authenticate` is the generalized multi-strategy authentication entrypoint (used for external/custom strategies like OAuth, Google, or SSO), so `login` is the canonical step for the standard storefront journey.

**Q2.4** Are request and reset one step or two?
Answer: They are two distinct sequential steps: `requestPasswordReset` initiates the flow and dispatches the reset token (typically via email), while `resetPassword` is executed later by the user with that token and the new password to complete the state change.

**Q3.1** Is J3 meant to start from an already placed order (set up by the spec) or from settlement? `settlePayment` applies to an authorized payment; confirm the intended starting state.
Answer: J3 starts from an already placed order in the `PaymentAuthorized` state (where `addPaymentToOrder` in the storefront has authorized funds via a two-step payment handler, rather than immediately settling). `OrderResolver.settlePayment` is the initial Admin API fulfillment/operations action that captures the authorized payment and transitions the order to `PaymentSettled`.

**Q3.2** Is moving a fulfilment through `Shipped` and `Delivered` one step (`transitionFulfillmentToState`) or two?
Answer: It is a single resolver entrypoint (`OrderResolver.transitionFulfillmentToState`) invoked across distinct lifecycle transitions (Pending to Shipped, and later Shipped to Delivered). As a journey step definition bound to the resolver method, J3-S3 represents the `transitionFulfillmentToState` operation.

**Q3.3** Confirm that cancellation (`cancelOrder`, by order or by line) and refund (`refundOrder`) are distinct user-visible actions, with the boundary that cancelling can trigger a refund path while a refund is a separate admin mutation. The expert decides whether `settleRefund` and `cancelPayment` belong to J3.
Answer: Confirmed: `cancelOrder` and `refundOrder` are distinct administrative actions with separate mutations and permissions (UpdateOrder vs. refund handling), even though `cancelOrder` can optionally trigger a refund when cancelling paid lines. `settleRefund` and `cancelPayment` are auxiliary payment-reconciliation edge cases and should remain outside the core J3 journey scope.

**Q4.1** Is `removeCouponCode` part of J4?
Answer: Yes, `ShopOrderResolver.removeCouponCode` is part of J4 alongside `applyCouponCode`, as reversing or swapping an applied promotional code is a standard cart-adjustment action.

**Q4.2** Are `adjustOrderLine` and `removeOrderLine` separate steps (as drafted), and is `removeAllOrderLines` out of scope?
Answer: Yes, `adjustOrderLine` (updating line item quantity or custom fields) and `removeOrderLine` (deleting a specific line item) are separate steps as drafted. `removeAllOrderLines` is a bulk-clear convenience mutation and is out of scope for the core J4 step set.

**QX** Is `promotion.e2e-spec.ts` a driver of any J4 step?
Answer: `promotion.e2e-spec.ts` primarily tests Admin API promotion creation, conditions, and actions; coupon application and removal (`applyCouponCode` / `removeCouponCode`) in the Shop API are primarily driven by order/checkout e2e specs (such as `order.e2e-spec.ts`), though promotion e2e tests may exercise coupon validation indirectly.

## 4. Step confirmation (owner's table)

| Step | Confirmed symbol (owner) | Linked question | Status written by the owner |
|---|---|---|---|
| J1-S1 | `ShopOrderResolver.addItemToOrder` | Q1.1 | EXP |
| J1-S2 | split: J1-S2a `ShopOrderResolver.setOrderShippingAddress`, J1-S2b `ShopOrderResolver.setOrderShippingMethod` | Q1.2 | EXP |
| J1-S3 | `ShopOrderResolver.transitionOrderToState` | Q1.3 | EXP |
| J1-S4 | `ShopOrderResolver.addPaymentToOrder` | Q1.4 | EXP |
| J2-S1 | `ShopAuthResolver.registerCustomerAccount` | Q2.1 | EXP |
| J2-S2 | `ShopAuthResolver.verifyCustomerAccount` | Q2.2 | EXP |
| J2-S3 | `ShopAuthResolver.login` | Q2.3 | EXP |
| J2-S4 | split: J2-S4a `ShopAuthResolver.requestPasswordReset`, J2-S4b `ShopAuthResolver.resetPassword` | Q2.4 | EXP |
| J3-S1 | `OrderResolver.settlePayment` | Q3.1 | EXP |
| J3-S2 | `OrderResolver.addFulfillmentToOrder` | Q3.2 | EXP |
| J3-S3 | `OrderResolver.transitionFulfillmentToState` | Q3.2 | EXP |
| J3-S4 | `OrderResolver.cancelOrder` | Q3.3 | EXP |
| J3-S5 | `OrderResolver.refundOrder` | Q3.3 | EXP |
| J4-S1 | `ShopOrderResolver.applyCouponCode` | Q4.1 | EXP |
| J4-S2 | `ShopOrderResolver.adjustOrderLine` | Q4.2 | EXP |
| J4-S3 | `ShopOrderResolver.removeOrderLine` | Q4.2 | EXP |

## 5. Step list changes (owner)

- Split J1-S2 (`setOrderShippingAddress` and `setOrderShippingMethod`) and excluded `eligibleShippingMethods`: it is a read-only query, whereas the other two are ordered mutations where the address must be persisted before a shipping method can be validated and applied.
- Resolved J2-S3 to `ShopAuthResolver.login`: chosen over `authenticate` as the standard native password login entrypoint in the default storefront configuration.
- Split J2-S4 (`requestPasswordReset` and `resetPassword`): requesting a reset token and submitting the new password with that token occur as separate user interactions across an external email verification boundary.
- Added J4-S4 (`ShopOrderResolver.removeCouponCode`): paired with `applyCouponCode` for complete coupon management within cart adjustments.

Resulting step list as declared by the owner: J1 5 steps, J2 5 steps, J3 5 steps, J4 4 steps, 19 steps in total.

## 6. C1 note

C1 (resolvers present in the TypeScript Program) is checked later with the compiler, not by the journey owner.

## 7. Analyzer-side review notes (not part of the owner's answers; written 2026-12-09)

These notes read the pinned source only. I did not run anything. Their purpose is to say what is supported, what is not, and what is open, so the owner can decide.

**7.1 Status: not yet accepted as confirmed.** Two reasons.

1. *Qualification.* The condition proposed in section 8.3 of the scope lock is hands-on **Vendure** experience on the order, payment and fulfilment flow. The sentence in section 1 describes TypeScript, Node.js, e-commerce backends and GraphQL, and does not mention Vendure. By the condition as written the qualification is not yet shown. (Update: the owner has now added one, see section 1 and 7.1b.) The owner can add one sentence of concrete Vendure experience (for example a project built or run on Vendure) or decide that the condition is met on other grounds. Because the project owner is also the person accepting the qualification, I recommend a second person, or a concrete artifact, to support it; this is a recommendation, not a requirement.
2. *Authorship of the answers.* The sheet header says "drafted for review (to be reviewed and submitted by the journey owner)" and the answers cite many Vendure internals in a uniform style. The rule is that the journey owner writes the answers in their own words and no assistant drafts them. I cannot tell who drafted the text. Please confirm in writing that the answers are yours, checked by you against Vendure, so the attestation stays true.

**7.1a Owner reply, 2026-12-09.** The owner confirmed and added to the request in 7.1. Recorded: (1) authorship: the owner confirms the answers are theirs (point 2 of 7.1 is answered by this reply). (2) qualification: the owner will add a sentence of Vendure experience, but **no such sentence has been provided yet**, so point 1 of 7.1 is still open. I have not written or suggested its content. When the owner supplies it, it goes into section 1 in their words.

**7.1b Qualification, status after the added sentence.** The owner states local, non-production use of Vendure to study the order, payment and fulfilment flow, and states no production or project work. Condition 8.3 asks for hands-on Vendure experience (built, run or maintained a project, or contributed to core). "Installed and ran locally" is run experience, at the light end. I do not decide whether it meets 8.3: the project owner decides, and I keep my recommendation of an independent check (a second Vendure-aware person, or a concrete artifact such as the local setup or notes). The qualification is therefore **stated, not yet accepted**. I did not see any trace of the local Vendure run in this environment (Bun is not installed here and no Vendure install exists outside the sparse clone), which is consistent with a run on another machine and is not evidence either way.

**7.1c Acceptance (2026-12-09).** The project owner accepted the journey owner qualification (7.1b) and the answers. Recorded: the journey owner and the accepting person are the same, with no independent check; the two unsupported statements in 7.2 and the unchecked items remain on record. The scope lock adopts step list R3.

**7.2 Claims checked against the pinned source (read only).**

| Owner's statement | What the source shows | Result |
|---|---|---|
| `requireVerification` defaults to true | `src/config/default-config.ts` line 119: `requireVerification: true` | Supported |
| `addPaymentToOrder` needs the order in `ArrangingPayment` | `order.service.ts` line 1711 rejects unless the state is `ArrangingAdditionalPayment` or `ArrangingPayment` | Supported (also `ArrangingAdditionalPayment`, used for order modification) |
| `login` is the native strategy entrypoint, `authenticate` is generic | `shop-auth.resolver.ts`: `login` calls `requireNativeAuthStrategy()` then `baseLogin`; `authenticate` calls `authenticateAndCreateSession` | Supported |
| Fulfilment lifecycle Pending to Shipped to Delivered | `default-fulfillment-process.ts`: Created to Pending; Pending to Shipped, Delivered or Cancelled; Shipped to Delivered or Cancelled | Supported; note Pending can go straight to Delivered |
| `cancelOrder` and `refundOrder` have separate permissions ("UpdateOrder vs. refund handling") | In `admin/order.resolver.ts` both `cancelOrder` (line 117) and `refundOrder` (line 127) are `@Allow(Permission.UpdateOrder)` | **Not supported**: the same permission. They are still two separate mutations. |
| Coupon mutations are driven primarily by `order.e2e-spec.ts` (QX) | Name counts of `couponCode`: `order-promotion.e2e-spec.ts` 337, `order.e2e-spec.ts` 3, `promotion.e2e-spec.ts` 8 | **Not supported as written**: `order-promotion.e2e-spec.ts` is the main driver. The statement that `promotion.e2e-spec.ts` mostly tests admin promotion setup is consistent with these counts. |
| J3 starts in `PaymentAuthorized` | Not read by me | Unchecked |
| Side effects of `addPaymentToOrder` such as stock updates | I read only the resolver (customer addresses, unsetting the active order) | Unchecked beyond the resolver |

**7.3 Effects if the owner's step list is accepted (not applied to the J tables until then).** J1 to J4 become 19 steps (5, 5, 5, 4). `eligibleShippingMethods`, `authenticate`, `removeAllOrderLines`, `settleRefund`, `cancelPayment` and `refreshCustomerVerification` are out of the step set. Must-reach needs at least 3 symbols per step, so at least 57 pairs instead of 48. The universe of pairs P grows with the step count. No seed has been used yet, so nothing is invalidated. The answer to QX means `promotion.e2e-spec.ts` is to be removed from J4's drivers, and `order-promotion.e2e-spec.ts` stays.

**7.4 What is still open for U14a.** Acceptance of the qualification (7.1 point 1), confirmation of authorship (7.1 point 2), the two unsupported statements in 7.2 (the owner may keep or correct them; they do not change a symbol), and the C1 compiler check, which needs the environment step and is not authorized.
