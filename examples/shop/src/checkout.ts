import type { CartItem } from "./cart/cart-item.js";
import { CartService } from "./cart/cart-service.js";
import { OrderService } from "./order/order-service.js";
import { PaymentService } from "./payment/payment-service.js";
import { PricingService } from "./pricing/pricing-service.js";

export class Checkout {
  private readonly cart: CartService;
  private readonly pricing: PricingService;
  private readonly payment: PaymentService;
  private readonly orders: OrderService;

  constructor(cart: CartService, pricing: PricingService, payment: PaymentService, orders: OrderService) {
    this.cart = cart;
    this.pricing = pricing;
    this.payment = payment;
    this.orders = orders;
  }

  async run(items: CartItem[], token: string): Promise<string> {
    for (const item of items) {
      this.cart.addItem(item);
    }
    const total = this.pricing.calculate(this.cart.list());
    await this.payment.charge(total, token);
    return this.orders.confirm("order-1", "email");
  }
}
