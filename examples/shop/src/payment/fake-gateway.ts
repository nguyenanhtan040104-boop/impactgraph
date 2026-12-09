import type { PaymentGateway } from "./payment-gateway.js";

export class FakeGateway implements PaymentGateway {
  async charge(amount: number, token: string): Promise<string> {
    return `fake:${token}:${amount}`;
  }
}
