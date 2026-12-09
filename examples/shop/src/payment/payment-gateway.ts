export interface PaymentGateway {
  charge(amount: number, token: string): Promise<string>;
}
