import ts from "typescript";
import type { AdapterName } from "../adapters/types.js";
import { cmp } from "../graph/model.js";
import type { LoadedProject } from "../ts/program.js";
import type { ProjectIndex } from "../ts/symbols.js";

const NEST_HANDLER_DECORATORS = new Set([
  "Get", "Post", "Put", "Patch", "Delete", "Options", "Head", "All",
  "Query", "Mutation", "Subscription",
]);

const HTTP_ROUTE_METHODS = new Set(["get", "post", "put", "patch", "delete", "all"]);
const NEXTJS_HTTP_HANDLERS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

export interface DiscoveredStep {
  name: string;
  entrypoint: string;
  file?: string;
  source: string;
}

export interface DiscoveredJourney {
  journey: string;
  description: string;
  steps: DiscoveredStep[];
}

export interface AutoDiscoverResult {
  journeys: DiscoveredJourney[];
  detectedAdapters: AdapterName[];
}

function getDecorators(node: ts.Node): readonly ts.Decorator[] {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
}

function decoratorName(dec: ts.Decorator): string | null {
  const expr = dec.expression;
  if (ts.isCallExpression(expr)) {
    if (ts.isIdentifier(expr.expression)) return expr.expression.text;
    if (ts.isPropertyAccessExpression(expr.expression)) return expr.expression.name.text;
    return null;
  }
  if (ts.isIdentifier(expr)) return expr.text;
  return null;
}

function isNonPublic(m: ts.MethodDeclaration): boolean {
  if (!ts.canHaveModifiers(m)) return false;
  return (ts.getModifiers(m) ?? []).some(
    (mod) => mod.kind === ts.SyntaxKind.PrivateKeyword || mod.kind === ts.SyntaxKind.ProtectedKeyword,
  );
}

function isExported(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  return (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

/** Normalize an arbitrary identifier or file stem into a valid ImpactGraph journey/step name (`/^[a-z][a-z0-9_]*$/`). */
export function toValidName(raw: string, fallback = "flow"): string {
  const s = raw
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!s) return fallback;
  return /^[a-z]/.test(s) ? s : `${fallback}_${s}`;
}

function uniqueName(base: string, used: Set<string>): string {
  if (!used.has(base)) { used.add(base); return base; }
  for (let i = 2; ; i++) {
    const candidate = `${base}_${i}`;
    if (!used.has(candidate)) { used.add(candidate); return candidate; }
  }
}

/**
 * Automatically discover candidate user-journey entrypoints from common TypeScript frameworks:
 * 1. NestJS / GraphQL `@Controller` and `@Resolver` handler methods.
 * 2. Express / Fastify / Hono / Koa route registrations (`app.get/post/...(path, handler)`).
 * 3. Next.js App Router route handlers (`export function GET/POST/...` in `route.ts(x)`).
 * Also detects whether NestJS DI, TypeORM subscribers, or GraphQL field decorators are present.
 */
export function discoverJourneys(project: LoadedProject, index: ProjectIndex): AutoDiscoverResult {
  const checker = project.checker;
  const detectedAdapters = new Set<AdapterName>();

  // Count symbol name occurrences across source files to know when `file:` is needed for disambiguation.
  const nameCounts = new Map<string, number>();
  for (const fi of index.files) {
    if (fi.role !== "source") continue;
    for (const sym of fi.symbols) {
      nameCounts.set(sym.name, (nameCounts.get(sym.name) ?? 0) + 1);
    }
  }

  const rawGroups = new Map<string, { description: string; items: Array<{ rawStep: string; entrypoint: string; file: string; source: string }> }>();
  const addItem = (groupKey: string, description: string, rawStep: string, entrypoint: string, file: string, source: string): void => {
    let g = rawGroups.get(groupKey);
    if (!g) { g = { description, items: [] }; rawGroups.set(groupKey, g); }
    if (!g.items.some((x) => x.entrypoint === entrypoint && x.file === file)) {
      g.items.push({ rawStep, entrypoint, file, source });
    }
  };

  for (const pf of project.files) {
    if (pf.role !== "source") continue;
    const sf = pf.sourceFile;
    const isNextRoute = /(?:^|\/)route\.tsx?$/.test(pf.path);

    const visit = (node: ts.Node): void => {
      // Detect framework adapter signals across source files.
      if (ts.isClassDeclaration(node)) {
        const decs = getDecorators(node);
        const decNames = decs.map(decoratorName).filter((x): x is string => x !== null);
        if (decNames.some((n) => n === "Module" || n === "Injectable" || n === "Controller" || n === "UseGuards")) {
          detectedAdapters.add("nestjs-di");
        }
        if (decNames.some((n) => n === "EventSubscriber")) {
          detectedAdapters.add("typeorm-subscribers");
        }
        if (decNames.some((n) => n === "Resolver" || n === "ObjectType")) {
          detectedAdapters.add("graphql-fields");
        }

        // Pattern 1: NestJS @Controller / @Resolver classes
        const isEntryClass = decNames.includes("Controller") || decNames.includes("Resolver");
        if (isEntryClass && node.name) {
          const className = node.name.text;
          const methods: ts.MethodDeclaration[] = [];
          for (const m of node.members) {
            if (ts.isMethodDeclaration(m) && (ts.isIdentifier(m.name) || ts.isStringLiteralLike(m.name))) {
              methods.push(m);
            }
          }
          const decorated = methods.filter((m) =>
            getDecorators(m).some((d) => {
              const dn = decoratorName(d);
              return dn !== null && NEST_HANDLER_DECORATORS.has(dn);
            }),
          );
          const chosen = decorated.length > 0 ? decorated : methods.filter((m) => !isNonPublic(m));
          const groupKey = toValidName(className, "controller");
          const kindLabel = decNames.includes("Resolver") ? "GraphQL resolver" : "NestJS controller";
          for (const m of chosen) {
            const symId = index.declToId.get(m);
            const rec = symId ? index.byId.get(symId) : undefined;
            if (!rec) continue;
            const mName = (m.name as ts.Identifier | ts.StringLiteralLike).text;
            addItem(groupKey, `Auto-discovered ${kindLabel} ${className} (${pf.path})`, mName, rec.name, pf.path, kindLabel);
          }
        }
      }

      // Pattern 2: Express / Fastify / Hono route registration `router.get("/path", handler)`
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const verb = node.expression.name.text;
        if (HTTP_ROUTE_METHODS.has(verb) && node.arguments.length >= 2 && ts.isStringLiteralLike(node.arguments[0]!)) {
          const routePath = node.arguments[0]!.text;
          const handlerArg = node.arguments[node.arguments.length - 1]!;
          let sym = checker.getSymbolAtLocation(handlerArg);
          if (sym && (sym.flags & ts.SymbolFlags.Alias)) sym = checker.getAliasedSymbol(sym);
          if (sym) {
            for (const d of sym.declarations ?? []) {
              const symId = index.declToId.get(d);
              const rec = symId ? index.byId.get(symId) : undefined;
              if (rec && rec.role === "source" && (rec.kind === "function" || rec.kind === "method")) {
                const stem = pf.path.replace(/\.[^.]+$/, "").split("/").pop() ?? "routes";
                const groupKey = toValidName(stem, "routes");
                addItem(groupKey, `Auto-discovered HTTP routes in ${pf.path}`, `${verb}_${routePath}`, rec.name, rec.file, `HTTP ${verb.toUpperCase()}`);
                break;
              }
            }
          }
        }
      }

      // Pattern 3: Next.js App Router `route.ts(x)` exported GET/POST/PUT/PATCH/DELETE functions or const arrows
      if (isNextRoute && ts.isFunctionDeclaration(node) && node.name && isExported(node) && NEXTJS_HTTP_HANDLERS.has(node.name.text)) {
        const symId = index.declToId.get(node);
        const rec = symId ? index.byId.get(symId) : undefined;
        if (rec) {
          const dirParts = pf.path.split("/").slice(0, -1).filter((p) => p && p !== "src" && p !== "app");
          const groupKey = toValidName(dirParts.join("_") || "api_root", "route");
          addItem(groupKey, `Auto-discovered Next.js App Router handlers (${pf.path})`, node.name.text.toLowerCase(), rec.name, pf.path, "Next.js route");
        }
      }
      if (isNextRoute && ts.isVariableStatement(node) && isExported(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && NEXTJS_HTTP_HANDLERS.has(decl.name.text)) {
            const symId = index.declToId.get(decl);
            const rec = symId ? index.byId.get(symId) : undefined;
            if (rec) {
              const dirParts = pf.path.split("/").slice(0, -1).filter((p) => p && p !== "src" && p !== "app");
              const groupKey = toValidName(dirParts.join("_") || "api_root", "route");
              addItem(groupKey, `Auto-discovered Next.js App Router handlers (${pf.path})`, decl.name.text.toLowerCase(), rec.name, pf.path, "Next.js route");
            }
          }
        }
      }

      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  const usedJourneyNames = new Set<string>();
  const journeys: DiscoveredJourney[] = [];
  for (const key of [...rawGroups.keys()].sort(cmp)) {
    const g = rawGroups.get(key)!;
    if (g.items.length === 0) continue;
    const jName = uniqueName(key, usedJourneyNames);
    const usedSteps = new Set<string>();
    const steps: DiscoveredStep[] = g.items
      .sort((a, b) => cmp(a.file, b.file) || cmp(a.entrypoint, b.entrypoint))
      .map((item) => {
        const stepName = uniqueName(toValidName(item.rawStep, "step"), usedSteps);
        const ambiguous = (nameCounts.get(item.entrypoint) ?? 0) > 1;
        return {
          name: stepName,
          entrypoint: item.entrypoint,
          ...(ambiguous ? { file: item.file } : {}),
          source: item.source,
        };
      });
    journeys.push({ journey: jName, description: g.description, steps });
  }

  return {
    journeys,
    detectedAdapters: [...detectedAdapters].sort(cmp) as AdapterName[],
  };
}

export function renderJourneyYaml(j: DiscoveredJourney): string {
  const lines = [
    `# Auto-discovered by \`impactgraph init --auto\`. Review criticality and edit freely.`,
    `version: 1`,
    `journey: ${j.journey}`,
    `description: ${JSON.stringify(j.description)}`,
    `criticality: medium`,
    `steps:`,
  ];
  for (const s of j.steps) {
    lines.push(`  - name: ${s.name}`);
    lines.push(`    entrypoint: ${s.entrypoint}`);
    if (s.file) lines.push(`    file: ${JSON.stringify(s.file)}`);
  }
  return lines.join("\n") + "\n";
}
