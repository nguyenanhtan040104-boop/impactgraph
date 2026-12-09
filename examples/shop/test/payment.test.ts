import { FakeGateway } from "../src/payment/fake-gateway.js";
import { PaymentService } from "../src/payment/payment-service.js";

describe("PaymentService", () => {
  it("charges through the gateway", async () => {
    const service = new PaymentService(new FakeGateway());
    expect(await service.charge(5, "tok")).toBe("fake:tok:5");
  });
});
