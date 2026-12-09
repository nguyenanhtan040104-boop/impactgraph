import type { PaymentGateway } from "./payment-gateway.js";

export class PaymentService {
  private readonly gateway: PaymentGateway;

  constructor(gateway: PaymentGateway) {
    this.gateway = gateway;
  }

  async charge(amount: number, token: string): Promise<string> {
    if (amount <= 0) {
      throw new Error("amount must be positive");
    }
    return this.gateway.charge(amount, token);
  }
}
