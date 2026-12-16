import ts from "typescript";
import { edgeId } from "../graph/model.js";
import type { ProjectIndex } from "../ts/symbols.js";
import { makeAdapterEvidence, type AdapterContext, type AdapterEdgeInput, type AdapterOutput, type FrameworkAdapter } from "./types.js";

const RESOLVER_METHOD_DECORATORS = new Set(["Query", "Mutation", "ResolveField", "Subscription"]);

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

function resolveClassExpr(expr: ts.Expression, checker: ts.TypeChecker, index: ProjectIndex): string | null {
  let sym = checker.getSymbolAtLocation(expr);
  if (!sym) return null;
  if (sym.flags & ts.SymbolFlags.Alias) sym = checker.getAliasedSymbol(sym);
  for (const d of sym.declarations ?? []) {
    if (ts.isClassDeclaration(d)) {
      const id = index.declToId.get(d);
      if (id) return id;
    }
  }
  return null;
}

/** Extract project class(es) from a GraphQL type-factory arrow `() => Order` or `() => [Order]`. */
function extractFactoryClasses(expr: ts.Expression, checker: ts.TypeChecker, index: ProjectIndex): string[] {
  const out = new Set<string>();
  const scanExpr = (e: ts.Expression): void => {
    if (ts.isArrayLiteralExpression(e)) {
      for (const el of e.elements) scanExpr(el);
      return;
    }
    if (ts.isParenthesizedExpression(e)) { scanExpr(e.expression); return; }
    const id = resolveClassExpr(e, checker, index);
    if (id) out.add(id);
  };
  if (ts.isArrowFunction(expr)) {
    if (ts.isBlock(expr.body)) {
      for (const st of expr.body.statements) {
        if (ts.isReturnStatement(st) && st.expression) scanExpr(st.expression);
      }
    } else {
      scanExpr(expr.body);
    }
  } else {
    scanExpr(expr);
  }
  return [...out];
}

function extractReturnClasses(type: ts.Type, index: ProjectIndex): string[] {
  const out = new Set<string>();
  const visit = (t: ts.Type, depth: number): void => {
    if (depth > 4) return;
    if (t.isUnionOrIntersection()) {
      for (const sub of t.types) visit(sub, depth + 1);
      return;
    }
    const sym = t.getSymbol();
    if (sym) {
      for (const d of sym.declarations ?? []) {
        if (ts.isClassDeclaration(d)) {
          const id = index.declToId.get(d);
          if (id) out.add(id);
        }
      }
    }
    if ((t.flags & ts.TypeFlags.Object) !== 0) {
      const ref = t as ts.TypeReference;
      if (ref.typeArguments) {
        for (const arg of ref.typeArguments) visit(arg, depth + 1);
      }
    }
  };
  visit(type, 0);
  return [...out];
}

function isNonPublic(m: ts.ClassElement): boolean {
  if (!ts.canHaveModifiers(m)) return false;
  return (ts.getModifiers(m) ?? []).some(
    (mod) => mod.kind === ts.SyntaxKind.PrivateKeyword || mod.kind === ts.SyntaxKind.ProtectedKeyword,
  );
}

/**
 * Built-in opt-in GraphQL Field Serialization & Resolver adapter (`graphql-field-serialization`).
 * Resolves runtime GraphQL field serialization paths that have zero static property reads:
 * 1. `@ObjectType()` (or `@Entity()` returned by a `@Resolver()` method) public getters and `@Field()` methods.
 * 2. `@Resolver(() => Type)` `@ResolveField()` methods.
 * Connects `@Resolver()` handler methods whose return type (via TypeScript signature or `@Query(() => T)` /
 * `@Mutation(() => T)` factory) includes concrete project class `T` to `T`'s serialized fields and field resolvers
 * at `strongly_supported` (never `confirmed`).
 */
export const graphqlFieldsAdapter: FrameworkAdapter = {
  id: "graphql-fields",
  reasonCode: "graphql-field-serialization",

  extract(ctx: AdapterContext): AdapterOutput {
    const { project, index } = ctx;
    const checker = project.checker;
    const edges: AdapterEdgeInput[] = [];

    // classId -> serialized member symbol IDs (explicit @Field / @ResolveField -> strongly_supported;
    // un-decorated public getters on schema-first @Entity classes -> potential).
    const serializedFieldsByClass = new Map<string, Array<{ memberId: string; label: string; confidence: "strongly_supported" | "potential" }>>();
    const addField = (classId: string, memberId: string, label: string, confidence: "strongly_supported" | "potential"): void => {
      let list = serializedFieldsByClass.get(classId);
      if (!list) { list = []; serializedFieldsByClass.set(classId, list); }
      if (!list.some((x) => x.memberId === memberId)) list.push({ memberId, label, confidence });
    };

    // Map simple class name -> classId[] so schema-first @Resolver('Order') resolves unambiguously when unique.
    const classesBySimpleName = new Map<string, string[]>();
    for (const pf of project.files) {
      if (pf.role !== "source") continue;
      const collectNames = (node: ts.Node): void => {
        if (ts.isClassDeclaration(node) && node.name) {
          const cid = index.declToId.get(node);
          if (cid) {
            const arr = classesBySimpleName.get(node.name.text) ?? [];
            arr.push(cid);
            classesBySimpleName.set(node.name.text, arr);
          }
        }
        ts.forEachChild(node, collectNames);
      };
      collectNames(pf.sourceFile);
    }

    // Pass 1: collect @Field members, schema-first @Entity getters (capped at potential), and @Resolver(...) @ResolveField() methods.
    for (const pf of project.files) {
      if (pf.role !== "source") continue;
      const sf = pf.sourceFile;
      const visit = (node: ts.Node): void => {
        if (ts.isClassDeclaration(node)) {
          const classId = index.declToId.get(node);
          if (classId) {
            const decs = getDecorators(node);
            const isObjectType = decs.some((d) => decoratorName(d) === "ObjectType");
            const isEntity = decs.some((d) => decoratorName(d) === "Entity");

            for (const m of node.members) {
              if (isNonPublic(m)) continue;
              const isGetter = ts.isGetAccessorDeclaration(m);
              const isMethod = ts.isMethodDeclaration(m);
              if (!isGetter && !isMethod) continue;
              const hasFieldDec = getDecorators(m).some((d) => decoratorName(d) === "Field");
              const mId = index.declToId.get(m);
              if (!mId) continue;
              if (hasFieldDec) {
                // Code-first @Field() is explicit GraphQL exposure -> strongly_supported.
                addField(classId, mId, "@Field", "strongly_supported");
              } else if (!isObjectType && isEntity && isGetter) {
                // Schema-first @Entity() public getter without @Field() -> potential (never strongly_supported).
                addField(classId, mId, "schema-first entity getter", "potential");
              }
            }

            // Collect @ResolveField() methods on @Resolver(() => TargetClass) or schema-first @Resolver('TargetClass')
            for (const d of decs) {
              if (decoratorName(d) !== "Resolver") continue;
              const arg0 = decoratorArgs(d)[0];
              if (!arg0) continue;
              let targetClasses: string[] = [];
              if (ts.isStringLiteralLike(arg0)) {
                const matches = classesBySimpleName.get(arg0.text) ?? [];
                if (matches.length === 1) targetClasses = matches;
              } else {
                targetClasses = extractFactoryClasses(arg0, checker, index);
              }
              if (targetClasses.length === 0) continue;
              for (const m of node.members) {
                if (!ts.isMethodDeclaration(m)) continue;
                if (!getDecorators(m).some((md) => decoratorName(md) === "ResolveField")) continue;
                const mId = index.declToId.get(m);
                if (!mId) continue;
                for (const tc of targetClasses) addField(tc, mId, "@ResolveField", "strongly_supported");
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    if (serializedFieldsByClass.size === 0) return { edges, unresolved: [] };

    // Pass 2: connect @Resolver() methods returning a class T to T's serialized fields / @ResolveField methods.
    for (const pf of project.files) {
      if (pf.role !== "source") continue;
      const sf = pf.sourceFile;
      const visit = (node: ts.Node): void => {
        if (ts.isClassDeclaration(node)) {
          const isResolver = getDecorators(node).some((d) => decoratorName(d) === "Resolver");
          if (isResolver) {
            for (const m of node.members) {
              if (!ts.isMethodDeclaration(m) || isNonPublic(m)) continue;
              const mId = index.declToId.get(m);
              if (!mId) continue;
              const mDecs = getDecorators(m);
              const handlerDec = mDecs.find((d) => {
                const dn = decoratorName(d);
                return dn !== null && RESOLVER_METHOD_DECORATORS.has(dn);
              });
              if (!handlerDec) continue;

              const returnedClasses = new Set<string>();
              // (a) From decorator type factory: @Query(() => Order) / @Mutation(() => [Order])
              const arg0 = decoratorArgs(handlerDec)[0];
              if (arg0) {
                for (const cid of extractFactoryClasses(arg0, checker, index)) returnedClasses.add(cid);
              }
              // (b) From TypeScript return type signature: Promise<Order | undefined>, Order[], etc.
              const sig = checker.getSignatureFromDeclaration(m);
              if (sig) {
                for (const cid of extractReturnClasses(checker.getReturnTypeOfSignature(sig), index)) {
                  returnedClasses.add(cid);
                }
              }

              if (returnedClasses.size === 0) continue;
              const start = m.getStart(sf);
              const end = (m.name ?? m).getEnd();
              const pos = sf.getLineAndCharacterOfPosition(start);

              for (const cid of returnedClasses) {
                const fields = serializedFieldsByClass.get(cid) ?? [];
                for (const f of fields) {
                  if (mId === f.memberId) continue;
                  edges.push({
                    id: edgeId("calls", mId, f.memberId, pf.path, pos.line + 1, pos.character + 1),
                    type: "calls",
                    from: mId,
                    to: f.memberId,
                    confidence: f.confidence,
                    reason: "graphql-field-serialization",
                    evidence: makeAdapterEvidence(sf, pf.path, "call-site", start, end, `GraphQL resolver serializes ${f.label}`),
                    method: `graphql-fields:${decoratorName(handlerDec)}`,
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

    return { edges, unresolved: [] };
  },
};
