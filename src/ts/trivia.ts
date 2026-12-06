import ts from "typescript";

/**
 * Lines (1-based) that contain at least one non-trivia token, according to a real parse.
 * Blank lines and lines holding only comments (including lines inside block comments) are not code lines.
 */
export function codeLines(text: string, fileName: string): Set<number> {
  const kind = fileName.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, kind);
  const lines = new Set<number>();
  const visit = (node: ts.Node): void => {
    // JSDoc blocks are comments, even though the parser exposes them as child nodes.
    if (ts.isJSDoc(node)) return;
    const kids = node.getChildren(sf);
    if (kids.length > 0) { for (const k of kids) visit(k); return; }
    if (node.kind === ts.SyntaxKind.EndOfFileToken || node.kind === ts.SyntaxKind.JsxTextAllWhiteSpaces) return;
    const start = node.getStart(sf);
    const end = node.getEnd();
    if (end <= start) return;
    const a = sf.getLineAndCharacterOfPosition(start).line + 1;
    const b = sf.getLineAndCharacterOfPosition(end - 1).line + 1;
    for (let l = a; l <= b; l++) lines.add(l);
  };
  visit(sf);
  return lines;
}

/** True when every line in [from, from+len-1] is trivia only (len 0 is vacuously true). */
export function allTrivia(code: Set<number>, from: number, len: number): boolean {
  for (let l = from; l < from + len; l++) if (code.has(l)) return false;
  return true;
}
