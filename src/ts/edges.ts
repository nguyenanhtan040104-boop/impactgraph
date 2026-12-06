import ts from "typescript";
import { GraphBuilder, prov } from "../graph/builder.js";
import {
  edgeId, sha256, type EdgeType, type Evidence, type EvidenceKind, type Graph, type Level, type UnresolvedReason,
} from "../graph/model.js";
import { normalizeText } from "../util/text.js";
import type { LoadedProject, ProjectFile } from "./program.js";
import type { ProjectIndex, Range } from "./symbols.js";

export interface ExtractOptions {
  /**
   * Test-only seam (AC-27). When set, file order and AST child order are shuffled with this seed, so a
   * result that depended on visiting order would differ between seeds. Not a user option.
   */
  testShuffleSeed?: number;
  /**
   * Output only (used by the G1a benchmark): receives one record per call or `new` expression, with its class
   * (R, H, A, U or E; I for a call whose target lies inside the caller's own symbol). Does not affect the graph.
   */
  callSiteLog?: CallSiteRecord[];
}

export interface CallSiteRecord {
  file: string;
  line: number;
  col: number;
  class: "R" | "H" | "A" | "U" | "E" | "I";
  reason?: string;
  enclosing: string;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ANY_LIKE = ts.TypeFlags.Any | ts.TypeFlags.Unknown;

function unwrap(e: ts.Expression): ts.Expression {
  let x = e;
  for (;;) {
    if (ts.isParenthesizedExpression(x) || ts.isNonNullExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x)
      || ts.isTypeAssertionExpression(x)) x = x.expression;
    else return x;
  }
}

function isFnLike(e: ts.Expression | undefined): boolean {
  if (!e) return false;
  const x = unwrap(e);
  return ts.isArrowFunction(x) || ts.isFunctionExpression(x) || ts.isClassExpression(x);
}

function hasModifier(n: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === kind);
}

/** Can the target of a call to this declaration be named statically? (MVP_SPEC 3.5, `dynamic-callee`.) */
function staticallyBound(d: ts.Declaration): boolean {
  if (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d) || ts.isMethodSignature(d) || ts.isConstructorDeclaration(d)
    || ts.isClassDeclaration(d) || ts.isFunctionExpression(d)) return true;
  if (ts.isVariableDeclaration(d)) {
    const list = d.parent;
    const isConst = ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.Const) !== 0;
    return isConst && isFnLike(d.initializer);
  }
  // A mutable property can be reassigned, so its target is a runtime value. Only `readonly` with a function initializer is bound.
  if (ts.isPropertyDeclaration(d)) {
    return hasModifier(d, ts.SyntaxKind.ReadonlyKeyword) && isFnLike(d.initializer) && !reassignedInClass(d);
  }
  return false;
}

/**
 * TypeScript lets a constructor assign a `readonly` property even when it has an initializer. If the property's own class
 * assigns `this.<name> = ...` anywhere, its target is not fixed. This is a static check of one class only: assignments
 * from other classes, `any`, JavaScript or reflection are not detected (limitation `readonly-function-property-assumed-fixed`).
 */
function reassignedInClass(d: ts.PropertyDeclaration): boolean {
  const cls = d.parent;
  if (!ts.isClassLike(cls) || !(ts.isIdentifier(d.name) || ts.isStringLiteralLike(d.name))) return false;
  const name = d.name.text;
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment
      && n.operatorToken.kind <= ts.SyntaxKind.LastAssignment) {
      const l = n.left;
      if (ts.isPropertyAccessExpression(l) && l.expression.kind === ts.SyntaxKind.ThisKeyword && l.name.text === name) { found = true; return; }
    }
    ts.forEachChild(n, visit);
  };
  for (const m of cls.members) if (m !== d) visit(m);
  return found;
}

function isDeclaredMember(d: ts.Declaration): boolean {
  if (ts.isMethodSignature(d) || ts.isPropertySignature(d)) return true;
  return (ts.isMethodDeclaration(d) || ts.isPropertyDeclaration(d)) && hasModifier(d, ts.SyntaxKind.AbstractKeyword);
}

interface Target { viaContainer: boolean; declared: boolean }
interface Targets { ids: Map<string, Target>; external: boolean; dynamic: boolean }

class Extractor {
  readonly b = new GraphBuilder();
  private readonly checker: ts.TypeChecker;
  private readonly fileOfSf = new Map<ts.SourceFile, ProjectFile>();
  private readonly consumed = new Set<ts.Node>();
  private readonly rng?: () => number;
  private pf!: ProjectFile;

  constructor(private readonly project: LoadedProject, private readonly index: ProjectIndex, private readonly opts: ExtractOptions) {
    this.checker = project.checker;
    for (const f of project.files) this.fileOfSf.set(f.sourceFile, f);
    if (opts.testShuffleSeed !== undefined) this.rng = mulberry32(opts.testShuffleSeed);
  }

  private shuffled<T>(arr: T[]): T[] {
    if (!this.rng) return arr;
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  }

  // ---- positions and evidence ---------------------------------------------------------------
  private pos(offset: number): { line: number; col: number } {
    const lc = this.pf.sourceFile.getLineAndCharacterOfPosition(offset);
    return { line: lc.line + 1, col: lc.character + 1 };
  }

  private range(start: number, end: number): Range { return { start: this.pos(start), end: this.pos(end) }; }

  private evidence(kind: EvidenceKind, start: number, end: number, note?: string): Evidence {
    const text = normalizeText(this.pf.sourceFile.text.slice(start, end));
    const e: Evidence = {
      kind, file: this.pf.path, range: this.range(start, end),
      excerpt: text.length > 200 ? text.slice(0, 200) : text, excerptSha256: sha256(text),
    };
    if (note !== undefined) e.note = note;
    return e;
  }

  private addEdge(type: EdgeType, from: string, to: string, at: ts.Node, confidence: Level, reason: string,
    ev: Evidence, method: string): void {
    const p = this.pos(at.getStart(this.pf.sourceFile));
    this.b.addEdge({ id: edgeId(type, from, to, this.pf.path, p.line, p.col), type, from, to, confidence, reason, evidence: ev, method });
  }

  // ---- symbols and targets ------------------------------------------------------------------
  private resolveSymbol(node: ts.Node): ts.Symbol | undefined {
    let sym: ts.Symbol | undefined;
    if (ts.isIdentifier(node) && node.parent && ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node) {
      sym = this.checker.getShorthandAssignmentValueSymbol(node.parent);
    } else {
      sym = this.checker.getSymbolAtLocation(node);
    }
    if (sym && (sym.flags & ts.SymbolFlags.Alias) !== 0) {
      try { sym = this.checker.getAliasedSymbol(sym); } catch { return undefined; }
    }
    if (sym && (sym.declarations === undefined || sym.declarations.length === 0)) return undefined;
    return sym;
  }

  private ownerContainer(d: ts.Node): string | undefined {
    for (let n: ts.Node | undefined = d.parent; n; n = n.parent) {
      const id = this.index.declToId.get(n);
      if (id) return id;
    }
    return undefined;
  }

  private isObjectLiteralMember(d: ts.Node): boolean {
    return !!d.parent && ts.isObjectLiteralExpression(d.parent);
  }

  /**
   * A function-valued property declared directly in an interface is a declared member exactly like a method signature
   * (class H): the declaration is known, the implementation that runs is not. Only when the symbol has exactly one
   * declaration, the property is not optional, and the checker gives its type a call signature. Properties of classes,
   * object literals and type literals are not covered (DECISIONS item s).
   */
  private isCallableInterfaceProperty(d: ts.Node, sym: ts.Symbol): boolean {
    if (!ts.isPropertySignature(d) || !ts.isInterfaceDeclaration(d.parent) || d.questionToken !== undefined) return false;
    if (sym.declarations?.length !== 1) return false;
    return this.checker.getTypeAtLocation(d).getCallSignatures().length > 0;
  }

  private targets(sym: ts.Symbol, mode: "call" | "new" | "ref" | "type"): Targets {
    const out: Targets = { ids: new Map(), external: false, dynamic: false };
    for (const d of sym.declarations ?? []) {
      const id = this.index.declToId.get(d);
      if (id !== undefined) {
        if ((mode === "call" || mode === "new") && !staticallyBound(d) && !(mode === "call" && this.isCallableInterfaceProperty(d, sym))) { out.dynamic = true; continue; }
        let target = id;
        if (mode === "new" && ts.isClassDeclaration(d)) {
          const ctor = d.members.find(ts.isConstructorDeclaration);
          const cid = ctor ? this.index.declToId.get(ctor) : undefined;
          if (cid) target = cid;
        }
        out.ids.set(target, { viaContainer: false, declared: isDeclaredMember(d) });
        continue;
      }
      if (!this.fileOfSf.has(d.getSourceFile())) { out.external = true; continue; }
      if (mode === "type") continue;
      if ((mode === "call" || mode === "new") && !staticallyBound(d as ts.Declaration)) { out.dynamic = true; continue; }
      if (mode === "ref" && !this.isObjectLiteralMember(d)) continue;
      const owner = this.ownerContainer(d);
      if (owner) out.ids.set(owner, { viaContainer: true, declared: false });
    }
    return out;
  }

  // ---- walking --------------------------------------------------------------------------------
  run(): Graph {
    const files = this.shuffled(this.project.files);
    for (const f of files) {
      this.pf = f;
      this.addDeclarations(f);
      this.visit(f.sourceFile, `file:${f.path}`);
    }
    return this.b.finish(this.project.typescriptVersion);
  }

  private addDeclarations(f: ProjectFile): void {
    const fi = this.index.byFile.get(f.path)!;
    const sf = f.sourceFile;
    const node = (r: typeof fi.module, kind: "module" | typeof fi.symbols[number]["kind"]): void => {
      this.b.addNode({
        id: r.id, kind, name: r.name, file: r.file, range: r.range, role: r.role,
        ...(("parent" in r && r.parent !== undefined) ? { parent: r.parent } : {}),
        ...(("shapeMember" in r && r.shapeMember) ? { shapeMember: true } : {}),
        provenance: prov("ast-declaration"),
      });
    };
    node(fi.module, "module");
    for (const s of fi.symbols) {
      node(s, s.kind);
      const first = fi.declsById.get(s.id)?.[0];
      if (!first) continue;
      const nameNode = ts.getNameOfDeclaration(first as ts.Declaration) ?? first;
      const start = nameNode.getStart(sf);
      const p = this.pos(start);
      this.b.addEdge({
        id: edgeId("declares", fi.module.id, s.id, f.path, p.line, p.col), type: "declares", from: fi.module.id, to: s.id,
        confidence: "confirmed", reason: "declared-in-module",
        evidence: this.evidence("declaration", start, nameNode.getEnd()), method: "ast-declaration",
      });
    }
  }

  private visit(node: ts.Node, enclosing: string): void {
    const own = this.index.declToId.get(node);
    if (own !== undefined) enclosing = own;

    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) { this.onModuleDeclaration(node); return; }
    if (ts.isImportEqualsDeclaration(node)) {
      if (ts.isExternalModuleReference(node.moduleReference) && !node.isTypeOnly) this.onModuleSpecifier(node.moduleReference.expression);
      return;
    }
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) this.onCall(node, enclosing);
    else if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) this.onHeritage(node, own);
    else if (ts.isTypeReferenceNode(node)) {
      this.onTypeName(node.typeName, node, enclosing);
      for (const a of node.typeArguments ?? []) this.visit(a, enclosing);
      return;
    } else if (ts.isTypeQueryNode(node)) {
      this.onTypeName(node.exprName, node, enclosing);
      for (const a of node.typeArguments ?? []) this.visit(a, enclosing);
      return;
    } else if (ts.isExpressionWithTypeArguments(node)) {
      // Heritage names are handled in onHeritage; only the type arguments carry further relationships.
      for (const a of node.typeArguments ?? []) this.visit(a, enclosing);
      return;
    } else if (ts.isImportTypeNode(node)) return;
    else if (ts.isIdentifier(node)) { this.onIdentifier(node, enclosing); return; }

    const kids: ts.Node[] = [];
    ts.forEachChild(node, (c) => { kids.push(c); });
    for (const k of this.shuffled(kids)) this.visit(k, enclosing);
  }

  // ---- imports -----------------------------------------------------------------------------------
  private onModuleDeclaration(node: ts.ImportDeclaration | ts.ExportDeclaration): void {
    const spec = node.moduleSpecifier;
    if (!spec || !ts.isStringLiteralLike(spec)) return;
    if (ts.isImportDeclaration(node)) {
      const c = node.importClause;
      if (c) {
        if (c.isTypeOnly) return;
        const nb = c.namedBindings;
        if (!c.name && nb && ts.isNamedImports(nb) && nb.elements.length > 0 && nb.elements.every((e) => e.isTypeOnly)) return;
      }
    } else {
      if (node.isTypeOnly) return;
      const c = node.exportClause;
      if (c && ts.isNamedExports(c) && c.elements.length > 0 && c.elements.every((e) => e.isTypeOnly)) return;
    }
    this.onModuleSpecifier(spec);
  }

  /**
   * A genuine CommonJS `require`: the identifier has no symbol, or every declaration is ambient (`declare function require`,
   * or a declaration file such as @types/node). A function, variable or parameter named `require` that has a real body or
   * value shadows it and is an ordinary call.
   */
  private isGlobalRequire(id: ts.Identifier): boolean {
    const sym = this.checker.getSymbolAtLocation(id);
    const decls = sym?.declarations ?? [];
    return decls.length === 0 || decls.every((d) => d.getSourceFile().isDeclarationFile || (ts.getCombinedModifierFlags(d) & ts.ModifierFlags.Ambient) !== 0);
  }

  /** `require("./x")`: resolved with the compiler's module resolution; a failure is an explicit unresolved site. */
  private onRequire(spec: ts.StringLiteralLike, enclosing: string, call: ts.Node): void {
    const sf = this.pf.sourceFile;
    const r = ts.resolveModuleName(spec.text, sf.fileName, this.project.program.getCompilerOptions(), ts.sys).resolvedModule;
    if (!r) { this.site("unresolved-symbol", enclosing, spec, call); return; }
    const target = this.project.program.getSourceFile(r.resolvedFileName);
    const tf = target ? this.fileOfSf.get(target) : undefined;
    if (!tf || tf.path === this.pf.path) return; // outside the project: external, no edge
    this.addEdge("imports", `file:${this.pf.path}`, `file:${tf.path}`, spec, "potential", "module-level-change",
      this.evidence("import", spec.getStart(sf), spec.getEnd(), "require() with a literal path resolved to a project file"),
      "ts.resolveModuleName");
  }

  private onModuleSpecifier(spec: ts.Expression): void {
    if (!ts.isStringLiteralLike(spec)) return;
    const ms = this.checker.getSymbolAtLocation(spec);
    const target = ms?.declarations?.find(ts.isSourceFile);
    const tf = target ? this.fileOfSf.get(target) : undefined;
    if (!tf || tf.path === this.pf.path) return;
    const from = `file:${this.pf.path}`;
    this.addEdge("imports", from, `file:${tf.path}`, spec, "potential", "module-level-change",
      this.evidence("import", spec.getStart(this.pf.sourceFile), spec.getEnd(), "module specifier resolved to a project file"),
      "TypeChecker.getSymbolAtLocation(moduleSpecifier)");
  }

  // ---- heritage ------------------------------------------------------------------------------------
  private rightmost(e: ts.Node): ts.Node | undefined {
    if (ts.isIdentifier(e)) return e;
    if (ts.isPropertyAccessExpression(e)) return e.name;
    if (ts.isQualifiedName(e)) return e.right;
    return undefined;
  }

  private onHeritage(node: ts.ClassDeclaration | ts.InterfaceDeclaration, ownId: string | undefined): void {
    if (!ownId) return;
    const sf = this.pf.sourceFile;
    for (const clause of node.heritageClauses ?? []) {
      for (const t of clause.types) {
        const nameNode = this.rightmost(t.expression);
        if (nameNode) this.consumed.add(nameNode);
        if (clause.token === ts.SyntaxKind.ExtendsKeyword && nameNode) {
          const sym = this.resolveSymbol(nameNode);
          if (sym) {
            for (const [to] of this.targets(sym, "type").ids) {
              if (to === ownId) continue;
              this.addEdge("extends", ownId, to, nameNode, "strongly_supported", "type-reference",
                this.evidence("type-reference", t.getStart(sf), t.getEnd()), "TypeChecker.getSymbolAtLocation");
            }
          }
        }
        if (ts.isClassDeclaration(node)) this.implementsMembers(node, t, ownId);
      }
    }
  }

  private implementsMembers(cls: ts.ClassDeclaration, heritage: ts.ExpressionWithTypeArguments, _clsId: string): void {
    const baseType = this.checker.getTypeAtLocation(heritage);
    for (const m of cls.members) {
      if (ts.isConstructorDeclaration(m) || hasModifier(m, ts.SyntaxKind.StaticKeyword)) continue;
      const name = (m as ts.ClassElement).name;
      if (!name || ts.isPrivateIdentifier(name)) continue;
      const memberId = this.index.declToId.get(m);
      if (!memberId) continue;
      const own = this.checker.getSymbolAtLocation(name);
      if (!own) continue;
      const bp = this.checker.getPropertyOfType(baseType, own.name);
      if (!bp) continue;
      const declared = new Set<string>();
      for (const d of bp.declarations ?? []) {
        const id = this.index.declToId.get(d);
        if (id && id !== memberId) declared.add(id);
      }
      for (const to of declared) {
        this.addEdge("implements_member", memberId, to, name, "unknown", "dynamic-dispatch",
          this.evidence("declaration", name.getStart(this.pf.sourceFile), name.getEnd(),
            `member satisfies or overrides ${to}`), "TypeChecker.getPropertyOfType");
      }
    }
  }

  // ---- types ----------------------------------------------------------------------------------------
  private onTypeName(name: ts.Node, whole: ts.Node, enclosing: string): void {
    const nameNode = this.rightmost(name);
    if (!nameNode) return;
    const sym = this.resolveSymbol(nameNode);
    if (!sym) return;
    for (const [to] of this.targets(sym, "type").ids) {
      if (to === enclosing) continue;
      this.addEdge("references_type", enclosing, to, nameNode, "strongly_supported", "type-reference",
        this.evidence("type-reference", whole.getStart(this.pf.sourceFile), whole.getEnd()), "TypeChecker.getSymbolAtLocation");
    }
  }

  // ---- value references --------------------------------------------------------------------------
  private isDeclarationName(node: ts.Identifier): boolean {
    const p = node.parent as (ts.Node & { name?: ts.Node; propertyName?: ts.Node; label?: ts.Node }) | undefined;
    if (!p) return false;
    if (ts.isPropertyAccessExpression(p) || ts.isQualifiedName(p) || ts.isShorthandPropertyAssignment(p)) return false;
    return p.name === node || p.propertyName === node || p.label === node;
  }

  private onIdentifier(node: ts.Identifier, enclosing: string): void {
    if (this.consumed.has(node) || this.isDeclarationName(node)) return;
    const p = node.parent;
    if (p && (ts.isQualifiedName(p) || ts.isExportSpecifier(p) || ts.isImportSpecifier(p) || ts.isJsxClosingElement(p))) return;
    if (p && ts.isShorthandPropertyAssignment(p) && p.name !== node) return;
    const sym = this.resolveSymbol(node);
    if (!sym) return;
    const t = this.targets(sym, "ref");
    const ids = [...t.ids.entries()].filter(([id]) => id !== enclosing);
    if (ids.length === 0) return;
    const ambiguous = ids.length > 1;
    for (const [to, v] of ids) {
      this.addEdge("references", enclosing, to, node, ambiguous ? "unknown" : "strongly_supported",
        ambiguous ? "ambiguous-target" : v.viaContainer ? "owner-symbol-attribution" : "value-reference",
        this.evidence("reference", node.getStart(this.pf.sourceFile), node.getEnd(),
          v.viaContainer ? `owner-symbol attribution: the member is declared inside ${to}; this edge is to that symbol, not to the exact member` : undefined),
        "TypeChecker.getSymbolAtLocation");
    }
  }

  // ---- calls -------------------------------------------------------------------------------------------
  private log(cls: CallSiteRecord["class"], call: ts.Node, enclosing: string, reason?: string): void {
    if (!this.opts.callSiteLog) return;
    const p = this.pos(call.getStart(this.pf.sourceFile));
    this.opts.callSiteLog.push({ file: this.pf.path, line: p.line, col: p.col, class: cls, ...(reason ? { reason } : {}), enclosing });
  }

  private site(reason: UnresolvedReason, enclosing: string, at: ts.Node, call: ts.Node): void {
    this.log("U", call, enclosing, reason);
    const sf = this.pf.sourceFile;
    const p = this.pos(at.getStart(sf));
    this.b.addSite(`u:${reason}:${this.pf.path}@${p.line}:${p.col}`, enclosing, reason,
      this.evidence("call-site", call.getStart(sf), call.getEnd()));
    this.b.countUnresolved(reason);
  }

  private onCall(node: ts.CallExpression | ts.NewExpression, enclosing: string): void {
    const sf = this.pf.sourceFile;
    const isNew = ts.isNewExpression(node);
    const callee = unwrap(node.expression);

    if (ts.isCallExpression(node) && callee.kind === ts.SyntaxKind.ImportKeyword) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) this.onModuleSpecifier(arg);
      else this.site("dynamic-import", enclosing, callee, node);
      return;
    }
    if (ts.isIdentifier(callee) && callee.text === "require" && !isNew && this.isGlobalRequire(callee)) {
      const arg = node.arguments?.[0];
      this.consumed.add(callee);
      if (!arg || !ts.isStringLiteralLike(arg)) this.site("dynamic-import", enclosing, callee, node);
      else this.onRequire(arg, enclosing, node);
      return;
    }
    if (ts.isIdentifier(callee) && (callee.text === "eval" || callee.text === "Function")) {
      const sym = this.checker.getSymbolAtLocation(callee);
      const local = (sym?.declarations ?? []).some((d) => this.fileOfSf.has(d.getSourceFile()));
      if (!local) { this.consumed.add(callee); this.site("eval-like", enclosing, callee, node); return; }
    }

    let nameNode: ts.Node;
    let isMember = false;
    if (callee.kind === ts.SyntaxKind.SuperKeyword) {
      nameNode = callee;
    } else if (ts.isIdentifier(callee)) {
      nameNode = callee;
    } else if (ts.isPropertyAccessExpression(callee)) {
      nameNode = callee.name; isMember = true;
    } else if (ts.isElementAccessExpression(callee)) {
      const arg = callee.argumentExpression;
      if (!ts.isStringLiteralLike(arg) && !ts.isNumericLiteral(arg)) {
        this.site("computed-member-call", enclosing, arg, node);
        return;
      }
      nameNode = arg; isMember = true;
    } else if (ts.isFunctionExpression(callee) || ts.isArrowFunction(callee)) {
      this.b.callSites.internal++;
      this.log("I", node, enclosing);
      return;
    } else {
      const anyCallee = (this.checker.getTypeAtLocation(callee).flags & ANY_LIKE) !== 0;
      this.site(anyCallee ? "any-typed-call" : "dynamic-callee", enclosing, callee, node);
      return;
    }
    if (ts.isIdentifier(nameNode)) this.consumed.add(nameNode);
    if (ts.isPropertyAccessExpression(callee)) this.consumed.add(callee.name);

    let sym: ts.Symbol | undefined;
    if (callee.kind === ts.SyntaxKind.SuperKeyword) sym = this.checker.getTypeAtLocation(callee).getSymbol();
    else sym = this.resolveSymbol(nameNode);

    if (!sym) {
      const recvAny = isMember && (this.checker.getTypeAtLocation((callee as ts.PropertyAccessExpression | ts.ElementAccessExpression).expression).flags & ANY_LIKE) !== 0;
      this.site(recvAny ? "any-typed-call" : "unresolved-symbol", enclosing, nameNode, node);
      return;
    }
    if ((this.checker.getTypeAtLocation(callee).flags & ANY_LIKE) !== 0 && callee.kind !== ts.SyntaxKind.SuperKeyword) {
      this.site("any-typed-call", enclosing, nameNode, node);
      return;
    }

    const t = this.targets(sym, callee.kind === ts.SyntaxKind.SuperKeyword || isNew ? "new" : "call");
    const entries = [...t.ids.entries()].filter(([id, v]) => !(v.viaContainer && id === enclosing));
    if (entries.length === 0) {
      if (t.dynamic) { this.site("dynamic-callee", enclosing, nameNode, node); return; }
      if (t.external) this.b.callSites.external++; else this.b.callSites.internal++;
      this.log(t.external ? "E" : "I", node, enclosing);
      return;
    }
    const ambiguous = entries.length > 1;
    if (ambiguous) this.b.callSites.ambiguous++;
    else if (entries[0]![1].declared) this.b.callSites.declaredMember++;
    else this.b.callSites.resolved++;
    this.log(ambiguous ? "A" : entries[0]![1].declared ? "H" : "R", node, enclosing);
    for (const [to, v] of entries) {
      const note = v.viaContainer ? `owner-symbol attribution: the callee is declared inside ${to}; this edge is to that symbol, not to the exact method`
        : v.declared ? "declared member of an interface or abstract class; the implementation that runs is not determined" : undefined;
      this.addEdge("calls", enclosing, to, nameNode, ambiguous ? "unknown" : "confirmed",
        ambiguous ? "ambiguous-target" : v.viaContainer ? "owner-symbol-attribution" : "resolved-single-declaration",
        this.evidence("call-site", node.getStart(sf), node.getEnd(), note), "TypeChecker.getSymbolAtLocation");
    }
  }
}

/** Extract the dependency graph of a loaded project. Pure function of the sources and the checker. */
export function extractGraph(project: LoadedProject, index: ProjectIndex, opts: ExtractOptions = {}): Graph {
  return new Extractor(project, index, opts).run();
}
