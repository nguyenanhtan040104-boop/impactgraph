# Journey owner answer sheet (Vendure journeys J1 to J4)

Status: BLANK. To be filled by the journey owner only, in their own words. The analyzer author and any AI assistant must not fill, edit or pre-fill any answer. Nothing here is confirmed until the journey owner writes it. Source: `G1B_SCOPE_LOCK_vendure.md` section 4 (verification status) and 8.3.

## 1. Qualification statement (one sentence, written by the journey owner)

(blank)

## 2. Attestation (journey owner)

"I have not seen any ImpactGraph output for Vendure. I will not look at any until the label file is frozen and hashed. I did not write the analyzer or its benchmark scripts. I will not label changes or edit a label or a verdict."

Signed by: (blank)   Date: (blank)

## 3. Answers to the questions

Write the answer under each question. "I do not know" is an acceptable answer and is recorded as INFO, not as confirmation.

**Q1.1 Is "add to cart" best represented by `addItemToOrder` alone, or by the pair of `addItemToOrder` and `adjustOrderLine`/`removeOrderLine` (the latter are in J4)?**

Answer: (blank)

**Q1.2 Is J1-S2 one step (set shipping address and method), two steps (address; method) or three (with `eligibleShippingMethods`)? In the usual storefront order, does the address come before the method, and is `eligibleShippingMethods` a step or a read? I did not guess the business order.**

Answer: (blank)

**Q1.3 Is `transitionOrderToState` to `ArrangingPayment` required before `addPaymentToOrder` in the default order process, or only in some configurations?**

Answer: (blank)

**Q1.4 Is "pay" best defined as `addPaymentToOrder` alone, or should the follow-on effects it triggers (customer addresses, unsetting the active order) be left out of the step definition?**

Answer: (blank)

**Q2.1 to Q2.2 Is verification part of the same journey as registration in the default configuration, or does it depend on `requireVerification`?**

Answer: (blank)

**Q2.3 Use `login`, `authenticate`, or both as one step?**

Answer: (blank)

**Q2.4 Are request and reset one step or two?**

Answer: (blank)

**Q3.1 Is J3 meant to start from an already placed order (set up by the spec) or from settlement? `settlePayment` applies to an authorized payment; confirm the intended starting state.**

Answer: (blank)

**Q3.2 Is moving a fulfilment through `Shipped` and `Delivered` one step (`transitionFulfillmentToState`) or two?**

Answer: (blank)

**Q3.3 Confirm that cancellation (`cancelOrder`, by order or by line) and refund (`refundOrder`) are distinct user-visible actions, with the boundary that cancelling can trigger a refund path while a refund is a separate admin mutation. The expert decides whether `settleRefund` and `cancelPayment` belong to J3.**

Answer: (blank)

**Q4.1 Is `removeCouponCode` part of J4?**

Answer: (blank)

**Q4.2 Are `adjustOrderLine` and `removeOrderLine` separate steps (as drafted), and is `removeAllOrderLines` out of scope?**

Answer: (blank)

**QX Is `promotion.e2e-spec.ts` a driver of any J4 step (see corrections above)?**

Answer: (blank)

## 4. Step confirmation

For each step write the confirmed entrypoint symbol (class.method) exactly as it should be bound, or write the corrected symbol, or write REMOVE. Status: EXP only when you have filled the confirmed symbol and answered the linked question.

| Step | Proposed (from source, not confirmed) | Confirmed symbol or REMOVE | Linked question | Status |
|---|---|---|---|---|
| J1-S1 | `ShopOrderResolver.addItemToOrder` (335) | (blank) | Q1.1 | (blank) |
| J1-S2 | `ShopOrderResolver.setOrderShippingAddress` (150) and `ShopOrderResolver.setOrderShippingMethod` (262), with query `eligibleShippingMethods` (225) | (blank) | Q1.2 | (blank) |
| J1-S3 | `ShopOrderResolver.transitionOrderToState` (318) | (blank) | Q1.3 | (blank) |
| J1-S4 | `ShopOrderResolver.addPaymentToOrder` (485) | (blank) | Q1.4 | (blank) |
| J2-S1 | `ShopAuthResolver.registerCustomerAccount` (113) | (blank) | Q2.1 | (blank) |
| J2-S2 | `ShopAuthResolver.verifyCustomerAccount` (136) | (blank) | Q2.2 | (blank) |
| J2-S3 | `ShopAuthResolver.login` (68) or `authenticate` (84) | (blank) | Q2.3 | (blank) |
| J2-S4 | `ShopAuthResolver.requestPasswordReset` (199) then `resetPassword` (214) | (blank) | Q2.4 | (blank) |
| J3-S1 | `OrderResolver.settlePayment` (88) | (blank) | Q3.1 | (blank) |
| J3-S2 | `OrderResolver.addFulfillmentToOrder` (108) | (blank) | Q3.2 | (blank) |
| J3-S3 | `OrderResolver.transitionFulfillmentToState` (190) | (blank) | Q3.2 | (blank) |
| J3-S4 | `OrderResolver.cancelOrder` (118) | (blank) | Q3.3 | (blank) |
| J3-S5 | `OrderResolver.refundOrder` (128) | (blank) | Q3.3 | (blank) |
| J4-S1 | `ShopOrderResolver.applyCouponCode` (455) | (blank) | Q4.1 | (blank) |
| J4-S2 | `ShopOrderResolver.adjustOrderLine` (398) | (blank) | Q4.2 | (blank) |
| J4-S3 | `ShopOrderResolver.removeOrderLine` (425) | (blank) | Q4.2 | (blank) |

## 5. Step list changes

Any step added, merged, split or removed, with the reason: (blank)

## 6. C1 note

C1 (resolvers present in the TypeScript Program) is checked later with the compiler, not by the journey owner.
