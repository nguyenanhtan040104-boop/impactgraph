import ts from "typescript";
import { normalizeText } from "../util/text.js";
import type { LoadedProject, ProjectFile } from "./program.js";

export type SymbolKind = "function" | "method" | "class" | "interface" | "type" | "enum" | "variable" | "module";

export interface Position { line: number; col: number }
/** 1-based line and column (UTF-16 code units); start inclusive, end exclusive. */
export interface Range { start: Position; end: Position }

export interface SymbolRecord {
  id: string;
  kind: SymbolKind;
  /** Qualified name, for example `PricingService.calculate`. */
  name: string;
  file: string;
  range: Range;
  role: "source" | "test";
  /** Id of the enclosing class, interface or enum for members. */
  parent?: string;
  /**
   * True for members of interfaces and enums. They have no behavior of their own, so a change to a member
   * also marks the parent declaration as changed (ARCHITECTURE 5.1).
   */
  shapeMember?: boolean;
}

export interface FileIndex {
  path: string;
  role: "source" | "test";
  module: SymbolRecord;
  symbols: SymbolRecord[];
  /** Number of newline-terminated lines, as git counts them. */
  lineCount: number;
  /** Declaration node to symbol id, for edge extraction. Not serialized. */
  declNodes: Map<ts.Node, string>;
  /** Symbol id to its declaration nodes. Not serialized. */
  declsById: Map<string, ts.Node[]>;
}

export interface ProjectIndex {
  files: FileIndex[];
  byFile: Map<string, FileIndex>;
  byId: Map<string, SymbolRecord>;
  /** Declaration node to symbol id over the whole project. */
  declToId: Map<ts.Node, string>;
}

interface Raw {
  qname: string;
  kind: SymbolKind;
  start: number;
  end: number;
  parentQname?: string;
  shapeMember?: boolean;
  /** Declaration nodes that make up this symbol (overload signatures, accessor pairs, merged members). */
  decls: ts.Node[];
  order: number;
}

function nameText(sf: ts.SourceFile, n: ts.Node | undefined): string | undefined {
  if (!n) return undefined;
  if (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n) || ts.isPrivateIdentifier(n)) return n.text;
  if (ts.isComputedPropertyName(n)) return `[${sf.text.slice(n.expression.getStart(sf), n.expression.end)}]`;
  return undefined;
}

function hasModifier(n: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(n) && (ts.getModifiers(n) ?? []).some((m) => m.kind === kind);
}

function isFunctionLike(e: ts.Expression | undefined): boolean {
  let x = e;
  while (x && ts.isParenthesizedExpression(x)) x = x.expression;
  return !!x && (ts.isArrowFunction(x) || ts.isFunctionExpression(x));
}

/** Collect raw symbols of one file in declaration order. */
function collect(sf: ts.SourceFile): Raw[] {
  const out: Raw[] = [];
  let order = 0;
  const push = (r: Omit<Raw, "order">): void => { out.push({ ...r, order: order++ }); };

  /** Group declarations that share a key (overloads, accessor pairs) into one symbol spanning all of them. */
  const grouped = (nodes: ts.Node[], key: (n: ts.Node) => string | undefined,
    emit: (name: string, first: ts.Node, start: number, end: number, nodes: ts.Node[]) => void): void => {
    const groups = new Map<string, { first: ts.Node; start: number; end: number; nodes: ts.Node[] }>();
    const keys: string[] = [];
    for (const n of nodes) {
      const k = key(n);
      if (k === undefined) continue;
      const s = n.getStart(sf), e = n.getEnd();
      const g = groups.get(k);
      if (!g) { groups.set(k, { first: n, start: s, end: e, nodes: [n] }); keys.push(k); }
      else { g.start = Math.min(g.start, s); g.end = Math.max(g.end, e); g.nodes.push(n); }
    }
    for (const k of keys) { const g = groups.get(k)!; emit(k, g.first, g.start, g.end, g.nodes); }
  };

  const classMembers = (cls: ts.ClassDeclaration, qname: string): void => {
    const members = [...cls.members];
    const isStatic = (n: ts.Node): string => (hasModifier(n, ts.SyntaxKind.StaticKeyword) ? "static " : "");
    grouped(members, (m) => {
      if (ts.isConstructorDeclaration(m)) return "constructor";
      if (ts.isMethodDeclaration(m) || ts.isGetAccessorDeclaration(m) || ts.isSetAccessorDeclaration(m)) {
        const n = nameText(sf, m.name); return n === undefined ? undefined : isStatic(m) + "m:" + n;
      }
      if (ts.isPropertyDeclaration(m)) {
        const n = nameText(sf, m.name); return n === undefined ? undefined : isStatic(m) + "p:" + n;
      }
      return undefined;
    }, (k, first, start, end, nodes) => {
      const nm = ts.isConstructorDeclaration(first) ? "constructor" : nameText(sf, (first as ts.ClassElement).name)!;
      const kind: SymbolKind = ts.isPropertyDeclaration(first) ? "variable" : "method";
      push({ qname: `${qname}.${nm}`, kind, start, end, parentQname: qname, decls: nodes });
      void k;
    });
  };

  const interfaceMembers = (decl: ts.InterfaceDeclaration, qname: string): void => {
    grouped([...decl.members], (m) => {
      if (ts.isMethodSignature(m) || ts.isPropertySignature(m)) { const n = nameText(sf, m.name); return n; }
      return undefined;
    }, (k, _first, start, end, nodes) => {
      push({ qname: `${qname}.${k}`, kind: ts.isMethodSignature(_first) ? "method" : "variable", start, end, parentQname: qname, shapeMember: true, decls: nodes });
    });
  };

  const enumMembers = (decl: ts.EnumDeclaration, qname: string): void => {
    for (const m of decl.members) {
      const n = nameText(sf, m.name);
      if (n === undefined) continue;
      push({ qname: `${qname}.${n}`, kind: "variable", start: m.getStart(sf), end: m.getEnd(), parentQname: qname, shapeMember: true, decls: [m] });
    }
  };

  // Top-level function declarations, grouped so that overload signatures collapse into one symbol.
  const fns = sf.statements.filter(ts.isFunctionDeclaration);
  const fnKey = (n: ts.Node): string | undefined =>
    ts.isFunctionDeclaration(n) ? (nameText(sf, n.name) ?? (hasModifier(n, ts.SyntaxKind.DefaultKeyword) ? "default" : undefined)) : undefined;
  const fnGroups = new Map<string, { start: number; end: number; first: number; nodes: ts.Node[] }>();
  for (const f of fns) {
    const k = fnKey(f);
    if (k === undefined) continue;
    const s = f.getStart(sf), e = f.getEnd();
    const g = fnGroups.get(k);
    if (!g) fnGroups.set(k, { start: s, end: e, first: s, nodes: [f] });
    else { g.start = Math.min(g.start, s); g.end = Math.max(g.end, e); g.nodes.push(f); }
  }
  const fnDone = new Set<string>();

  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st)) {
      const k = fnKey(st);
      if (k === undefined || fnDone.has(k)) continue;
      fnDone.add(k);
      const g = fnGroups.get(k)!;
      push({ qname: k, kind: "function", start: g.start, end: g.end, decls: g.nodes });
    } else if (ts.isClassDeclaration(st)) {
      const q = nameText(sf, st.name) ?? (hasModifier(st, ts.SyntaxKind.DefaultKeyword) ? "default" : undefined);
      if (q === undefined) continue;
      push({ qname: q, kind: "class", start: st.getStart(sf), end: st.getEnd(), decls: [st] });
      classMembers(st, q);
    } else if (ts.isInterfaceDeclaration(st)) {
      const q = st.name.text;
      push({ qname: q, kind: "interface", start: st.getStart(sf), end: st.getEnd(), decls: [st] });
      interfaceMembers(st, q);
    } else if (ts.isTypeAliasDeclaration(st)) {
      push({ qname: st.name.text, kind: "type", start: st.getStart(sf), end: st.getEnd(), decls: [st] });
    } else if (ts.isEnumDeclaration(st)) {
      const q = st.name.text;
      push({ qname: q, kind: "enum", start: st.getStart(sf), end: st.getEnd(), decls: [st] });
      enumMembers(st, q);
    } else if (ts.isVariableStatement(st)) {
      const decls = st.declarationList.declarations.filter((d) => ts.isIdentifier(d.name));
      const single = st.declarationList.declarations.length === 1;
      for (const d of decls) {
        const q = (d.name as ts.Identifier).text;
        push({
          qname: q, kind: isFunctionLike(d.initializer) ? "function" : "variable",
          start: single ? st.getStart(sf) : d.getStart(sf), end: single ? st.getEnd() : d.getEnd(), decls: [d],
        });
      }
    } else if (ts.isExportAssignment(st) && !st.isExportEquals) {
      push({ qname: "default", kind: "variable", start: st.getStart(sf), end: st.getEnd(), decls: [st] });
    }
    // Everything else (imports, expressions, namespaces) belongs to the module node.
  }
  return out;
}

function pos(sf: ts.SourceFile, offset: number): Position {
  const lc = sf.getLineAndCharacterOfPosition(offset);
  return { line: lc.line + 1, col: lc.character + 1 };
}

function countLines(text: string): number {
  const t = normalizeText(text);
  if (t === "") return 0;
  return t.split("\n").length - (t.endsWith("\n") ? 1 : 0);
}

export function indexFile(pf: ProjectFile): FileIndex {
  const sf = pf.sourceFile;
  const raws = collect(sf).sort((a, b) => a.start - b.start || b.end - a.end || a.order - b.order);

  const seen = new Map<string, number>();
  const idOfQname = new Map<string, string>();
  const declNodes = new Map<ts.Node, string>();
  const declsById = new Map<string, ts.Node[]>();
  const symbols: SymbolRecord[] = raws.map((r) => {
    const n = (seen.get(r.qname) ?? 0) + 1;
    seen.set(r.qname, n);
    const id = `sym:${pf.path}#${r.qname}${n > 1 ? `~${n}` : ""}`;
    idOfQname.set(r.qname, id);
    for (const d of r.decls) declNodes.set(d, id);
    declsById.set(id, r.decls);
    const rec: SymbolRecord = {
      id, kind: r.kind, name: r.qname, file: pf.path, role: pf.role,
      range: { start: pos(sf, r.start), end: pos(sf, r.end) },
    };
    if (r.parentQname !== undefined) { rec.parent = idOfQname.get(r.parentQname) ?? `sym:${pf.path}#${r.parentQname}`; }
    if (r.shapeMember) rec.shapeMember = true;
    return rec;
  });
  symbols.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const lineCount = countLines(sf.text);
  const module: SymbolRecord = {
    id: `file:${pf.path}`, kind: "module", name: pf.path, file: pf.path, role: pf.role,
    range: { start: { line: 1, col: 1 }, end: pos(sf, sf.end) },
  };
  return { path: pf.path, role: pf.role, module, symbols, lineCount, declNodes, declsById };
}

export function buildIndex(project: LoadedProject): ProjectIndex {
  const files = project.files.map(indexFile);
  const byFile = new Map(files.map((f) => [f.path, f]));
  const byId = new Map<string, SymbolRecord>();
  const declToId = new Map<ts.Node, string>();
  for (const f of files) {
    for (const [n, id] of f.declNodes) declToId.set(n, id);
    byId.set(f.module.id, f.module);
    for (const s of f.symbols) byId.set(s.id, s);
  }
  return { files, byFile, byId, declToId };
}
