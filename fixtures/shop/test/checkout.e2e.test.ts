import { CartService } from "../src/cart/cart-service.js";
import { Checkout } from "../src/checkout.js";
import { OrderService } from "../src/order/order-service.js";
import { StripeGateway } from "../src/payment/stripe-gateway.js";
import { PaymentService } from "../src/payment/payment-service.js";
import { PricingService } from "../src/pricing/pricing-service.js";

jest.mock("../src/payment/payment-service.js");

describe("checkout", () => {
  it("places an order", async () => {
    const checkout = new Checkout(
      new CartService(),
      new PricingService(),
      new PaymentService(new StripeGateway()),
      new OrderService(),
    );
    expect(await checkout.run([{ sku: "a", unitPrice: 1, quantity: 1 }], "tok")).toBe("order:order-1");
  });
});
