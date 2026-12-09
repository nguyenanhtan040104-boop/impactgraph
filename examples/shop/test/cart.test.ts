import { CartService } from "../src/cart/cart-service.js";

describe("CartService", () => {
  it("adds items", () => {
    const cart = new CartService();
    cart.addItem({ sku: "a", unitPrice: 2, quantity: 1 });
    expect(cart.list().length).toBe(1);
  });
});
