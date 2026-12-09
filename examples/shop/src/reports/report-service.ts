import { formatReceipt } from "./receipt.js";

export class ReportService {
  render(lines: string[]): string {
    return formatReceipt(lines);
  }
}
