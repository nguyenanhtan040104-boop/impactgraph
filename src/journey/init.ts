import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { AdapterName } from "../adapters/types.js";
import { loadProject } from "../ts/program.js";
import { buildIndex } from "../ts/symbols.js";
import { discoverJourneys, renderJourneyYaml } from "./autodiscover.js";
import { loadConfig } from "./config.js";

function renderConfig(adapters: readonly AdapterName[]): string {
  const adapterBlock = adapters.length > 0
    ? `adapters:\n${adapters.map((a) => `  - ${a}`).join("\n")}\n`
    : "";
  return `# ImpactGraph configuration. Every field is optional.
version: 1
tsconfig: tsconfig.json     # exactly one tsconfig per analysis
tests:
  include: ["**/*.test.ts", "**/*.spec.ts", "**/__tests__/**/*.ts"]
analysis:
  maxDepth: 12              # reporting limit only; a placeholder until the first benchmark
${adapterBlock}`;
}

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

export interface InitOptions {
  /** Auto-discover candidate journeys from NestJS/GraphQL/Express/Next.js entrypoints. */
  auto?: boolean;
}

export interface InitResult {
  created: string[];
  skipped: string[];
  discoveredJourneys?: number;
  discoveredSteps?: number;
  detectedAdapters?: AdapterName[];
}

/** Create the config and example (or auto-discovered) journeys. Never overwrites existing files. */
export function initProject(dir: string, opts: InitOptions = {}): InitResult {
  const out: InitResult = { created: [], skipped: [] };
  const writeOnce = (rel: string, body: string): void => {
    const p = join(dir, rel);
    if (existsSync(p)) { out.skipped.push(rel); return; }
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body, { flag: "wx" });
    out.created.push(rel);
  };

  if (!opts.auto) {
    writeOnce(".impactgraph/config.yml", renderConfig([]));
    writeOnce(".impactgraph/journeys/example.yml", EXAMPLE);
    return out;
  }

  const cfg = loadConfig(dir);
  const project = loadProject({ root: dir, tsconfig: cfg.tsconfig, testPatterns: cfg.testPatterns });
  const index = buildIndex(project);
  const discovered = discoverJourneys(project, index);

  writeOnce(".impactgraph/config.yml", renderConfig(discovered.detectedAdapters));
  if (discovered.journeys.length === 0) {
    writeOnce(".impactgraph/journeys/example.yml", EXAMPLE);
  } else {
    for (const j of discovered.journeys) {
      writeOnce(`.impactgraph/journeys/auto-${j.journey}.yml`, renderJourneyYaml(j));
    }
  }

  out.discoveredJourneys = discovered.journeys.length;
  out.discoveredSteps = discovered.journeys.reduce((acc, j) => acc + j.steps.length, 0);
  out.detectedAdapters = discovered.detectedAdapters;
  return out;
}
