import type { PaymentGateway } from "./payment-gateway.js";

export class StripeGateway implements PaymentGateway {
  async charge(amount: number, token: string): Promise<string> {
    return `stripe:${token}:${amount}`;
  }
}
