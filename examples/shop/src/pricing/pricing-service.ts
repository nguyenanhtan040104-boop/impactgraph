import type { CartItem } from "../cart/cart-item.js";
import { roundCurrency } from "../util/money.js";

export class PricingService {
  private readonly taxRate: number;

  constructor(taxRate: number = 0.1) {
    this.taxRate = taxRate;
  }

  calculate(items: CartItem[]): number {
    const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    return roundCurrency(subtotal * (1 + this.taxRate));
  }
}
