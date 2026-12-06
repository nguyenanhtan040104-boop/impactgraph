import type { CartItem } from "./cart-item.js";

export class CartService {
  private items: CartItem[] = [];

  addItem(item: CartItem): void {
    this.items.push(item);
  }

  list(): CartItem[] {
    return [...this.items];
  }
}
