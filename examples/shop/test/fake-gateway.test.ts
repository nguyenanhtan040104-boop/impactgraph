import { FakeGateway } from "../src/payment/fake-gateway.js";

describe("FakeGateway", () => {
  it("returns a fake id", async () => {
    expect(await new FakeGateway().charge(1, "t")).toBe("fake:t:1");
  });
});
