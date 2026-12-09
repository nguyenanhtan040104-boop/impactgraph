import { ReportService } from "../src/reports/report-service.js";

describe("ReportService", () => {
  it("renders a receipt", () => {
    expect(new ReportService().render(["a", "b"])).toBe("a | b");
  });
});
