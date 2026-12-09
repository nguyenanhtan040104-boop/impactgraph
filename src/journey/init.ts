import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const CONFIG = `# ImpactGraph configuration. Every field is optional.
version: 1
tsconfig: tsconfig.json     # exactly one tsconfig per analysis
tests:
  include: ["**/*.test.ts", "**/*.spec.ts", "**/__tests__/**/*.ts"]
analysis:
  maxDepth: 12              # reporting limit only; a placeholder until the first benchmark
`;

const EXAMPLE = `# Example journey. This file is all comments, so it declares nothing until you uncomment it.
# One journey per file in .impactgraph/journeys/. Copy this file, rename it, and edit.
#
# version: 1
# journey: checkout
# description: Customer pays for the items in the cart.
# criticality: high          # high | medium | low ; optional
# steps:
#   - name: add_to_cart
#     entrypoint: CartService.addItem
#   - name: process_payment
#     entrypoint: PaymentService.charge
#     file: src/payment/payment-service.ts    # only needed when the name is ambiguous
#
# Names use lower-case letters, digits and underscores. Check your file with: impactgraph journey validate
`;

export interface InitResult { created: string[]; skipped: string[] }

/** Create the config and the example journey. Never overwrites: existing files are reported as skipped. */
export function initProject(dir: string): InitResult {
  const out: InitResult = { created: [], skipped: [] };
  for (const [rel, body] of [[".impactgraph/config.yml", CONFIG], [".impactgraph/journeys/example.yml", EXAMPLE]] as const) {
    const p = join(dir, rel);
    if (existsSync(p)) { out.skipped.push(rel); continue; }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body, { flag: "wx" });
    out.created.push(rel);
  }
  return out;
}
