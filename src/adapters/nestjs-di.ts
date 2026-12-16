import ts from "typescript";
import { edgeId } from "../graph/model.js";
import type { ProjectIndex } from "../ts/symbols.js";
import { makeAdapterEvidence, type AdapterContext, type AdapterEdgeInput, type AdapterOutput, type AdapterUnresolvedInput, type FrameworkAdapter } from "./types.js";

const GLOBAL_GUARD_TOKEN = "APP_GUARD";
const HANDLER_DECORATORS = new Set([
  "Get", "Post", "Put", "Patch", "Delete", "Options", "Head", "All",
  "Query", "Mutation", "ResolveField", "Subscription",
]);

function isNonPublic(m: ts.MethodDeclaration): boolean {
  if (!ts.canHaveModifiers(m)) return false;
  return (ts.getModifiers(m) ?? []).some(
    (mod) => mod.kind === ts.SyntaxKind.PrivateKeyword || mod.kind === ts.SyntaxKind.ProtectedKeyword,
  );
}

interface ResolvedClass {
  classId: string;
  decl: ts.ClassDeclaration;
}

interface ProviderBinding {
  implClassId: string;
  implDecl: ts.ClassDeclaration;
  filePath: string;
  sf: ts.SourceFile;
  evidenceNode: ts.Node;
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

function decoratorArgs(dec: ts.Decorator): readonly ts.Expression[] {
  return ts.isCallExpression(dec.expression) ? dec.expression.arguments : [];
}

function resolveClassExpr(
  expr: ts.Expression,
  checker: ts.TypeChecker,
  index: ProjectIndex,
): ResolvedClass | null {
  let sym = checker.getSymbolAtLocation(expr);
  if (!sym) return null;
  if (sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
  for (const d of sym.declarations ?? []) {
    if (ts.isClassDeclaration(d)) {
      const id = index.declToId.get(d);
      if (id) return { classId: id, decl: d };
    }
  }
  return null;
}

function findMethodId(decl: ts.ClassDeclaration, methodName: string, index: ProjectIndex): string | null {
  for (const m of decl.members) {
    if (ts.isMethodDeclaration(m) && (ts.isIdentifier(m.name) || ts.isStringLiteralLike(m.name)) && m.name.text === methodName) {
      const id = index.declToId.get(m);
      if (id) return id;
    }
  }
  return null;
}

function findConstructorId(decl: ts.ClassDeclaration, index: ProjectIndex): string | null {
  for (const m of decl.members) {
    if (ts.isConstructorDeclaration(m)) {
      const id = index.declToId.get(m);
      if (id) return id;
    }
  }
  return null;
}

function tokenKeyOf(expr: ts.Expression, checker: ts.TypeChecker, index: ProjectIndex): string | null {
  if (ts.isStringLiteralLike(expr)) {
    if (expr.text === GLOBAL_GUARD_TOKEN) return `global:${GLOBAL_GUARD_TOKEN}`;
    return `str:${expr.text}`;
  }
  if (ts.isIdentifier(expr)) {
    if (expr.text === GLOBAL_GUARD_TOKEN) return `global:${GLOBAL_GUARD_TOKEN}`;
    let sym = checker.getSymbolAtLocation(expr);
    if (sym && (sym.flags & ts.SymbolFlags.Alias)) sym = checker.getAliasedSymbol(sym);
    if (sym) {
      for (const d of sym.declarations ?? []) {
        // Normalize `const TOKEN = "LITERAL"` to `str:LITERAL` so literal and const references match.
        if (ts.isVariableDeclaration(d) && d.initializer && ts.isStringLiteralLike(d.initializer)) {
          const list = d.parent;
          if (ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0) {
            if (d.initializer.text === GLOBAL_GUARD_TOKEN) return `global:${GLOBAL_GUARD_TOKEN}`;
            return `str:${d.initializer.text}`;
          }
        }
        const id = index.declToId.get(d);
        if (id) return `sym:${id}`;
      }
      // Check if an external constant named APP_GUARD (e.g. imported from @nestjs/core)
      if (sym.getName() === GLOBAL_GUARD_TOKEN) return `global:${GLOBAL_GUARD_TOKEN}`;
    }
    return `ident:${expr.text}`;
  }
  return null;
}

function isParamProperty(p: ts.ParameterDeclaration): boolean {
  if (!ts.canHaveModifiers(p)) return false;
  return (ts.getModifiers(p) ?? []).some(
    (m) =>
      m.kind === ts.SyntaxKind.PrivateKeyword ||
      m.kind === ts.SyntaxKind.ProtectedKeyword ||
      m.kind === ts.SyntaxKind.PublicKeyword ||
      m.kind === ts.SyntaxKind.ReadonlyKeyword,
  );
}

function getProp(obj: ts.ObjectLiteralExpression, name: string): ts.Expression | null {
  for (const p of obj.properties) {
    if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteralLike(p.name)) && p.name.text === name) {
      return p.initializer;
    }
  }
  return null;
}

/**
 * Built-in opt-in NestJS DI adapter (`di-resolution`).
 * Resolves bounded, unambiguous static NestJS wiring:
 * 1. Global `{ provide: APP_GUARD, useClass: Guard }` -> `@Controller`/`@Resolver` handler methods.
 * 2. `@UseGuards(Guard)` on classes or methods -> `Guard.canActivate` (or `Guard`).
 * 3. `@Inject(TOKEN)` constructor parameters backed by a single unambiguous `{ provide: TOKEN, useClass/useExisting: Impl }`
 *    binding -> `Impl` (and `this.<prop>.<method>()` calls -> `Impl.<method>`).
 * Ambiguous multi-provider or dynamic (`useFactory`/`useValue`) bindings never emit edges; they emit unresolved sites instead.
 */
export const nestjsDiAdapter: FrameworkAdapter = {
  id: "nestjs-di",
  reasonCode: "di-resolution",

  extract(ctx: AdapterContext): AdapterOutput {
    const { project, index } = ctx;
    const checker = project.checker;
    const edges: AdapterEdgeInput[] = [];
    const unresolved: AdapterUnresolvedInput[] = [];

    const globalGuards = new Map<string, ProviderBinding>();
    const tokenProviders = new Map<string, Map<string, ProviderBinding>>();
    const useExistingAliases = new Map<string, Set<string>>();
    const dynamicTokens = new Set<string>();

    const bindingOrder = (b: ProviderBinding): string =>
      `${b.filePath}\0${String(b.evidenceNode.getStart(b.sf)).padStart(10, "0")}`;

    const recordTokenBinding = (key: string, b: ProviderBinding): void => {
      if (key === `global:${GLOBAL_GUARD_TOKEN}`) {
        const prev = globalGuards.get(b.implClassId);
        if (!prev || bindingOrder(b) < bindingOrder(prev)) globalGuards.set(b.implClassId, b);
        return;
      }
      let m = tokenProviders.get(key);
      if (!m) { m = new Map(); tokenProviders.set(key, m); }
      const prev = m.get(b.implClassId);
      if (!prev || bindingOrder(b) < bindingOrder(prev)) m.set(b.implClassId, b);
    };

    // Pass 1: scan @Module({ providers: [...] }) across source files.
    for (const pf of project.files) {
      if (pf.role !== "source") continue;
      const sf = pf.sourceFile;
      const visit = (node: ts.Node): void => {
        if (ts.isClassDeclaration(node)) {
          for (const dec of getDecorators(node)) {
            if (decoratorName(dec) !== "Module") continue;
            const arg = decoratorArgs(dec)[0];
            if (!arg || !ts.isObjectLiteralExpression(arg)) continue;
            const provExpr = getProp(arg, "providers");
            if (!provExpr || !ts.isArrayLiteralExpression(provExpr)) continue;
            for (const el of provExpr.elements) {
              if (ts.isObjectLiteralExpression(el)) {
                const provideExpr = getProp(el, "provide");
                if (!provideExpr) continue;
                const key = tokenKeyOf(provideExpr, checker, index);
                if (!key) continue;
                const useClass = getProp(el, "useClass");
                const useExisting = getProp(el, "useExisting");
                if (useClass) {
                  const resolved = resolveClassExpr(useClass, checker, index);
                  if (resolved) {
                    recordTokenBinding(key, {
                      implClassId: resolved.classId,
                      implDecl: resolved.decl,
                      filePath: pf.path,
                      sf,
                      evidenceNode: el,
                    });
                  } else {
                    dynamicTokens.add(key);
                  }
                } else if (useExisting) {
                  const targetKey = tokenKeyOf(useExisting, checker, index);
                  if (targetKey) {
                    let s = useExistingAliases.get(key);
                    if (!s) { s = new Set(); useExistingAliases.set(key, s); }
                    s.add(targetKey);
                  } else {
                    dynamicTokens.add(key);
                  }
                } else if (getProp(el, "useFactory") || getProp(el, "useValue")) {
                  dynamicTokens.add(key);
                }
              } else if (ts.isIdentifier(el)) {
                const resolved = resolveClassExpr(el, checker, index);
                if (resolved) {
                  recordTokenBinding(`sym:${resolved.classId}`, {
                    implClassId: resolved.classId,
                    implDecl: resolved.decl,
                    filePath: pf.path,
                    sf,
                    evidenceNode: el,
                  });
                }
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    // Build unambiguous single-provider lookup map (following useExisting chains with cycle detection).
    const singleProvider = new Map<string, ProviderBinding>();
    const ambiguousOrDynamicTokens = new Set<string>(dynamicTokens);

    const resolveTokenChain = (key: string, visiting: Set<string>): ProviderBinding | "ambiguous" | "none" => {
      if (visiting.has(key) || dynamicTokens.has(key)) return "ambiguous";
      visiting.add(key);
      const collected = new Map<string, ProviderBinding>();
      const direct = tokenProviders.get(key);
      if (direct) for (const [id, b] of direct.entries()) collected.set(id, b);
      const aliases = useExistingAliases.get(key);
      if (aliases) {
        for (const target of aliases) {
          const sub = resolveTokenChain(target, visiting);
          if (sub === "ambiguous") return "ambiguous";
          if (sub !== "none") collected.set(sub.implClassId, sub);
        }
      }
      visiting.delete(key);
      if (collected.size === 0) return "none";
      if (collected.size > 1) return "ambiguous";
      return [...collected.values()][0]!;
    };

    const allTokenKeys = new Set<string>([...tokenProviders.keys(), ...useExistingAliases.keys()]);
    for (const key of allTokenKeys) {
      const res = resolveTokenChain(key, new Set());
      if (res === "ambiguous") ambiguousOrDynamicTokens.add(key);
      else if (res !== "none") singleProvider.set(key, res);
    }

    const pushEdge = (
      type: "calls" | "references",
      from: string,
      to: string,
      sf: ts.SourceFile,
      filePath: string,
      locNode: ts.Node,
      method: string,
      note?: string,
    ): void => {
      if (from === to) return;
      const start = locNode.getStart(sf);
      const end = locNode.getEnd();
      const pos = sf.getLineAndCharacterOfPosition(start);
      edges.push({
        id: edgeId(type, from, to, filePath, pos.line + 1, pos.character + 1),
        type,
        from,
        to,
        confidence: "strongly_supported",
        reason: "di-resolution",
        evidence: makeAdapterEvidence(sf, filePath, type === "calls" ? "call-site" : "reference", start, end, note),
        method,
      });
    };

    // Pass 2: connect global guards, @UseGuards, and @Inject(TOKEN) constructor dependencies.
    for (const pf of project.files) {
      if (pf.role !== "source") continue;
      const sf = pf.sourceFile;
      const visit = (node: ts.Node): void => {
        if (ts.isClassDeclaration(node)) {
          const classId = index.declToId.get(node);
          if (classId) {
            const decs = getDecorators(node);
            const isEntryClass = decs.some((d) => {
              const n = decoratorName(d);
              return n === "Controller" || n === "Resolver";
            });

            // Collect all concrete non-constructor methods of this class.
            const methods: Array<{ id: string; decl: ts.MethodDeclaration }> = [];
            for (const m of node.members) {
              if (ts.isMethodDeclaration(m)) {
                const mId = index.declToId.get(m);
                if (mId) methods.push({ id: mId, decl: m });
              }
            }

            // (a) Global APP_GUARD -> handler methods on @Controller / @Resolver classes.
            // If any method carries a NestJS route/GraphQL handler decorator (@Get, @Query, ...), attach only to those;
            // otherwise attach to public methods (excluding private/protected helpers).
            if (isEntryClass && globalGuards.size > 0) {
              const decoratedHandlers = methods.filter((m) =>
                getDecorators(m.decl).some((d) => {
                  const dn = decoratorName(d);
                  return dn !== null && HANDLER_DECORATORS.has(dn);
                }),
              );
              const guardTargets = decoratedHandlers.length > 0
                ? decoratedHandlers
                : methods.filter((m) => !isNonPublic(m.decl));
              for (const g of globalGuards.values()) {
                const target = findMethodId(g.implDecl, "canActivate", index) ?? g.implClassId;
                for (const m of guardTargets) {
                  pushEdge(
                    "calls",
                    m.id,
                    target,
                    g.sf,
                    g.filePath,
                    g.evidenceNode,
                    "nestjs-di:APP_GUARD",
                    `NestJS global APP_GUARD registration`,
                  );
                }
              }
            }

            // (b) Class-level @UseGuards(...)
            for (const dec of decs) {
              if (decoratorName(dec) !== "UseGuards") continue;
              for (const arg of decoratorArgs(dec)) {
                const g = resolveClassExpr(arg, checker, index);
                if (!g) continue;
                const target = findMethodId(g.decl, "canActivate", index) ?? g.classId;
                for (const m of methods) {
                  pushEdge("calls", m.id, target, sf, pf.path, dec, "nestjs-di:UseGuards", "NestJS class @UseGuards");
                }
              }
            }

            // (c) Method-level @UseGuards(...)
            for (const m of methods) {
              for (const dec of getDecorators(m.decl)) {
                if (decoratorName(dec) !== "UseGuards") continue;
                for (const arg of decoratorArgs(dec)) {
                  const g = resolveClassExpr(arg, checker, index);
                  if (!g) continue;
                  const target = findMethodId(g.decl, "canActivate", index) ?? g.classId;
                  pushEdge("calls", m.id, target, sf, pf.path, dec, "nestjs-di:UseGuards", "NestJS method @UseGuards");
                }
              }
            }

            // (d) Constructor @Inject(TOKEN) bindings
            const ctorId = findConstructorId(node, index);
            const injectedProps = new Map<string, { binding: ProviderBinding; tokenText: string }>();
            for (const m of node.members) {
              if (!ts.isConstructorDeclaration(m)) continue;
              for (const p of m.parameters) {
                for (const dec of getDecorators(p)) {
                  if (decoratorName(dec) !== "Inject") continue;
                  const tokExpr = decoratorArgs(dec)[0];
                  if (!tokExpr) continue;
                  const key = tokenKeyOf(tokExpr, checker, index);
                  if (!key) continue;
                  const binding = singleProvider.get(key);
                  if (binding) {
                    pushEdge(
                      "references",
                      ctorId ?? classId,
                      binding.implClassId,
                      sf,
                      pf.path,
                      dec,
                      "nestjs-di:Inject",
                      `NestJS @Inject(${tokExpr.getText(sf)}) resolved to single provider`,
                    );
                    if (isParamProperty(p) && ts.isIdentifier(p.name)) {
                      injectedProps.set(p.name.text, { binding, tokenText: tokExpr.getText(sf) });
                    }
                  } else if (ambiguousOrDynamicTokens.has(key)) {
                    const start = dec.getStart(sf);
                    const end = dec.getEnd();
                    const pos = sf.getLineAndCharacterOfPosition(start);
                    unresolved.push({
                      id: `u:unresolved-symbol:${ctorId ?? classId}@${pf.path}:${pos.line + 1}:${pos.character + 1}`,
                      enclosing: ctorId ?? classId,
                      reason: "unresolved-symbol",
                      evidence: makeAdapterEvidence(
                        sf,
                        pf.path,
                        "reference",
                        start,
                        end,
                        `NestJS @Inject(${tokExpr.getText(sf)}) has ambiguous or dynamic provider binding`,
                      ),
                      method: "nestjs-di:Inject",
                    });
                  }
                }
              }
            }

            // Link `this.<injectedProp>.<method>(...)` inside class methods to the concrete provider's method.
            if (injectedProps.size > 0) {
              for (const m of methods) {
                const scanBody = (n: ts.Node): void => {
                  if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
                    const recv = n.expression.expression;
                    if (
                      ts.isPropertyAccessExpression(recv) &&
                      recv.expression.kind === ts.SyntaxKind.ThisKeyword &&
                      ts.isIdentifier(recv.name)
                    ) {
                      const hit = injectedProps.get(recv.name.text);
                      if (hit) {
                        const targetMethod = findMethodId(hit.binding.implDecl, n.expression.name.text, index);
                        if (targetMethod) {
                          pushEdge(
                            "calls",
                            m.id,
                            targetMethod,
                            sf,
                            pf.path,
                            n,
                            "nestjs-di:Inject-call",
                            `via @Inject(${hit.tokenText}) single provider`,
                          );
                        }
                      }
                    }
                  }
                  ts.forEachChild(n, scanBody);
                };
                if (m.decl.body) scanBody(m.decl.body);
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    return { edges, unresolved };
  },
};
