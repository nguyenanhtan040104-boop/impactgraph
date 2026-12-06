import { PricingService } from "../src/pricing/pricing-service.js";

describe("PricingService", () => {
  it("calculates tax", () => {
    const total = new PricingService(0.1).calculate([{ sku: "a", unitPrice: 10, quantity: 2 }]);
    expect(total).toBe(22);
  });
});
