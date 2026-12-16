import ts from "typescript";
import { edgeId } from "../graph/model.js";
import type { ProjectIndex } from "../ts/symbols.js";
import { makeAdapterEvidence, type AdapterContext, type AdapterEdgeInput, type AdapterOutput, type AdapterUnresolvedInput, type FrameworkAdapter } from "./types.js";

type LifecycleOp = "insert" | "update" | "remove" | "load";

const WRITE_METHOD_OPS: Record<string, readonly LifecycleOp[]> = {
  save: ["insert", "update"],
  insert: ["insert"],
  upsert: ["insert", "update"],
  update: ["update"],
  remove: ["remove"],
  softRemove: ["remove"],
  find: ["load"],
  findOne: ["load"],
  findOneBy: ["load"],
  findOneOrFail: ["load"],
  findBy: ["load"],
  findAndCount: ["load"],
  getOne: ["load"],
  getMany: ["load"],
};

const TYPEORM_RECEIVER_NAMES = new Set([
  "Repository",
  "TreeRepository",
  "MongoRepository",
  "EntityManager",
  "QueryBuilder",
  "SelectQueryBuilder",
  "InsertQueryBuilder",
  "UpdateQueryBuilder",
  "DeleteQueryBuilder",
  "SoftDeleteQueryBuilder",
  "DataSource",
  "Connection",
]);

function isTypeOrmReceiverType(type: ts.Type, depth = 0): boolean {
  if (depth > 3) return false;
  if (type.isUnionOrIntersection()) return type.types.some((t) => isTypeOrmReceiverType(t, depth + 1));
  const sym = type.getSymbol();
  if (!sym) return false;
  const name = sym.getName();
  if (TYPEORM_RECEIVER_NAMES.has(name)) return true;
  if (name === "Array" || name === "ReadonlyArray" || name === "Map" || name === "Set" || name === "WeakMap" || name === "WeakSet" || name === "Promise") {
    return false;
  }
  const baseTypes = type.getBaseTypes?.() ?? [];
  return baseTypes.some((b) => isTypeOrmReceiverType(b, depth + 1));
}

const SUBSCRIBER_HOOK_OPS: Record<string, LifecycleOp> = {
  beforeInsert: "insert",
  afterInsert: "insert",
  beforeUpdate: "update",
  afterUpdate: "update",
  beforeRemove: "remove",
  afterRemove: "remove",
  beforeSoftRemove: "remove",
  afterSoftRemove: "remove",
  afterLoad: "load",
};

const ENTITY_DECORATOR_OPS: Record<string, LifecycleOp> = {
  BeforeInsert: "insert",
  AfterInsert: "insert",
  BeforeUpdate: "update",
  AfterUpdate: "update",
  BeforeRemove: "remove",
  AfterRemove: "remove",
  BeforeSoftRemove: "remove",
  AfterSoftRemove: "remove",
  AfterLoad: "load",
};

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

function resolveClassFromType(type: ts.Type, index: ProjectIndex): string[] {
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
    // Unwrap Repository<Entity>, Promise<Entity>, Array<Entity>, etc.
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

/** Extract the single concrete entity class returned by `listenTo()` in an `@EventSubscriber()` class. */
function extractListenToEntity(
  decl: ts.ClassDeclaration,
  checker: ts.TypeChecker,
  index: ProjectIndex,
): { kind: "resolved"; entityClassId: string; node: ts.Node } | { kind: "dynamic"; node: ts.Node } | { kind: "none" } {
  for (const m of decl.members) {
    if (!ts.isMethodDeclaration(m)) continue;
    if (!(ts.isIdentifier(m.name) || ts.isStringLiteralLike(m.name)) || m.name.text !== "listenTo") continue;
    if (!m.body) return { kind: "none" };
    const returned: ts.Expression[] = [];
    const scan = (n: ts.Node): void => {
      if (ts.isReturnStatement(n) && n.expression) returned.push(n.expression);
      if (!ts.isFunctionLike(n) || n === m) ts.forEachChild(n, scan);
    };
    scan(m.body);
    if (returned.length !== 1) return { kind: "dynamic", node: m };
    const entityId = resolveClassExpr(returned[0]!, checker, index);
    if (!entityId) return { kind: "dynamic", node: m };
    return { kind: "resolved", entityClassId: entityId, node: returned[0]! };
  }
  return { kind: "none" };
}

interface HookTarget {
  hookMethodId: string;
  op: LifecycleOp;
  label: string;
}

/**
 * Built-in opt-in TypeORM Subscribers & Entity Lifecycle adapter (`orm-entity-lifecycle`).
 * Resolves bounded, explicit TypeORM lifecycle hooks:
 * 1. `@EventSubscriber()` classes whose `listenTo()` unambiguously returns a single project entity class `E`.
 * 2. `@Entity()` classes with explicit lifecycle decorator methods (`@BeforeInsert`, `@AfterInsert`, `@BeforeUpdate`,
 *    `@AfterUpdate`, `@BeforeRemove`, `@AfterRemove`, `@AfterLoad`).
 * Connects methods performing repository/manager lifecycle calls (`save`, `insert`, `update`, `remove`, `find*`, etc.)
 * targeting entity `E` to matching lifecycle hooks at `strongly_supported` (never `confirmed`).
 * Dynamic or global subscribers without a concrete `listenTo()` entity emit no edges and record an unresolved site.
 */
export const typeormSubscribersAdapter: FrameworkAdapter = {
  id: "typeorm-subscribers",
  reasonCode: "orm-entity-lifecycle",

  extract(ctx: AdapterContext): AdapterOutput {
    const { project, index } = ctx;
    const checker = project.checker;
    const edges: AdapterEdgeInput[] = [];
    const unresolved: AdapterUnresolvedInput[] = [];

    // entityClassId -> HookTarget[]
    const hooksByEntity = new Map<string, HookTarget[]>();
    const addHook = (entityId: string, h: HookTarget): void => {
      let list = hooksByEntity.get(entityId);
      if (!list) { list = []; hooksByEntity.set(entityId, list); }
      list.push(h);
    };

    // Pass 1: collect @EventSubscriber() hooks and @Entity() lifecycle decorator hooks.
    for (const pf of project.files) {
      if (pf.role !== "source") continue;
      const sf = pf.sourceFile;
      const visit = (node: ts.Node): void => {
        if (ts.isClassDeclaration(node)) {
          const classId = index.declToId.get(node);
          if (classId) {
            const decs = getDecorators(node);
            const isSubscriber = decs.some((d) => decoratorName(d) === "EventSubscriber");
            const isEntity = decs.some((d) => decoratorName(d) === "Entity");

            if (isSubscriber) {
              const listen = extractListenToEntity(node, checker, index);
              if (listen.kind === "resolved") {
                for (const m of node.members) {
                  if (!ts.isMethodDeclaration(m)) continue;
                  if (!(ts.isIdentifier(m.name) || ts.isStringLiteralLike(m.name))) continue;
                  const op = SUBSCRIBER_HOOK_OPS[m.name.text];
                  if (!op) continue;
                  const mId = index.declToId.get(m);
                  if (mId) addHook(listen.entityClassId, { hookMethodId: mId, op, label: `@EventSubscriber ${m.name.text}` });
                }
              } else if (listen.kind === "dynamic" || listen.kind === "none") {
                const locNode = listen.kind === "dynamic" ? listen.node : node;
                const start = locNode.getStart(sf);
                const end = locNode.getEnd();
                const pos = sf.getLineAndCharacterOfPosition(start);
                unresolved.push({
                  id: `unresolved-symbol:${classId}@${pf.path}:${pos.line + 1}:${pos.character + 1}`,
                  enclosing: classId,
                  reason: "unresolved-symbol",
                  evidence: makeAdapterEvidence(
                    sf,
                    pf.path,
                    "declaration",
                    start,
                    end,
                    listen.kind === "none"
                      ? "TypeORM global @EventSubscriber without listenTo() is not expanded statically"
                      : "TypeORM @EventSubscriber listenTo() does not resolve to a single project entity",
                  ),
                  method: "typeorm-subscribers:listenTo",
                });
              }
            }

            if (isEntity) {
              for (const m of node.members) {
                if (!ts.isMethodDeclaration(m)) continue;
                const mId = index.declToId.get(m);
                if (!mId) continue;
                for (const d of getDecorators(m)) {
                  const dn = decoratorName(d);
                  if (!dn) continue;
                  const op = ENTITY_DECORATOR_OPS[dn];
                  if (op) addHook(classId, { hookMethodId: mId, op, label: `@${dn}` });
                }
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    if (hooksByEntity.size === 0) return { edges, unresolved };

    // Pass 2: find repository/manager lifecycle calls targeting a hooked entity inside source functions/methods.
    for (const pf of project.files) {
      if (pf.role !== "source") continue;
      const sf = pf.sourceFile;

      const scanCalls = (node: ts.Node, enclosingId: string): void => {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
          const methodName = node.expression.name.text;
          const ops = WRITE_METHOD_OPS[methodName];
          if (ops) {
            const recvType = checker.getTypeAtLocation(node.expression.expression);
            // Guard against false positives on Array.find, Map.delete, cache.save, etc.
            if (!isTypeOrmReceiverType(recvType)) {
              ts.forEachChild(node, (child) => scanCalls(child, enclosingId));
              return;
            }
            const matchedEntities = new Set<string>();

            // (a) Check receiver type (e.g., Repository<Order>)
            for (const eid of resolveClassFromType(recvType, index)) {
              if (hooksByEntity.has(eid)) matchedEntities.add(eid);
            }

            // (b) Check first argument (e.g., manager.save(Order, entity) or repo.save(orderInstance))
            if (node.arguments.length > 0) {
              const arg0 = node.arguments[0]!;
              const directClass = resolveClassExpr(arg0, checker, index);
              if (directClass && hooksByEntity.has(directClass)) matchedEntities.add(directClass);
              const argType = checker.getTypeAtLocation(arg0);
              for (const eid of resolveClassFromType(argType, index)) {
                if (hooksByEntity.has(eid)) matchedEntities.add(eid);
              }
            }

            // Emit edges only when matched to hooked entity(ies) and matching lifecycle operation; dedupe by hookMethodId.
            if (matchedEntities.size > 0) {
              const start = node.getStart(sf);
              const end = node.getEnd();
              const pos = sf.getLineAndCharacterOfPosition(start);
              const emittedHooks = new Set<string>();
              for (const eid of matchedEntities) {
                const hooks = hooksByEntity.get(eid) ?? [];
                for (const h of hooks) {
                  if (!ops.includes(h.op)) continue;
                  if (enclosingId === h.hookMethodId || emittedHooks.has(h.hookMethodId)) continue;
                  emittedHooks.add(h.hookMethodId);
                  edges.push({
                    id: edgeId("calls", enclosingId, h.hookMethodId, pf.path, pos.line + 1, pos.character + 1),
                    type: "calls",
                    from: enclosingId,
                    to: h.hookMethodId,
                    confidence: "strongly_supported",
                    reason: "orm-entity-lifecycle",
                    evidence: makeAdapterEvidence(sf, pf.path, "call-site", start, end, `TypeORM ${methodName}() triggers ${h.label}`),
                    method: `typeorm-subscribers:${methodName}`,
                  });
                }
              }
            }
          }
        }
        ts.forEachChild(node, (child) => {
          const childId = index.declToId.get(child);
          const nextEnclosing =
            childId && (ts.isFunctionDeclaration(child) || ts.isMethodDeclaration(child) || ts.isConstructorDeclaration(child))
              ? childId
              : enclosingId;
          scanCalls(child, nextEnclosing);
        });
      };

      const fileIndex = index.byFile.get(pf.path);
      const moduleId = fileIndex?.module.id;
      if (moduleId) scanCalls(sf, moduleId);
    }

    return { edges, unresolved };
  },
};
