// ---------------------------------------------------------------------------------------------------------
// A small validator for exactly the keywords schemas/report.schema.json and schemas/graph.schema.json use. It reads
// reports and graphs without a new dependency; it is not a general JSON Schema implementation and refuses keywords it
// does not know. The tests use the same code, so the schemas and this validator are tested together.
// ---------------------------------------------------------------------------------------------------------
export type Schema = { [k: string]: unknown };
const KNOWN = new Set(["$schema", "title", "description", "type", "const", "enum", "required", "properties", "additionalProperties", "items",
  "minItems", "maxItems", "minimum", "pattern", "oneOf", "allOf", "if", "then", "else", "$ref", "$defs"]);

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

export function validate(schema: Schema, value: unknown, path: string, root: Schema): string[] {
  for (const k of Object.keys(schema)) if (!KNOWN.has(k)) throw new Error(`validator does not support keyword ${k}`);
  if (typeof schema["$ref"] === "string") {
    const ref = schema["$ref"].replace(/^#\//, "").split("/");
    let target: unknown = root;
    for (const p of ref) target = (target as Schema)[p];
    return validate(target as Schema, value, path, root);
  }
  const errs: string[] = [];
  const t = typeOf(value);
  if (schema["type"] !== undefined) {
    const allowed = (Array.isArray(schema["type"]) ? schema["type"] : [schema["type"]]) as string[];
    const ok = allowed.some((a) => a === t || (a === "number" && t === "integer"));
    if (!ok) return [`${path}: expected ${allowed.join("|")}, got ${t}`];
  }
  if ("const" in schema && JSON.stringify(schema["const"]) !== JSON.stringify(value)) errs.push(`${path}: expected const ${JSON.stringify(schema["const"])}`);
  if (schema["enum"] && !(schema["enum"] as unknown[]).some((x) => JSON.stringify(x) === JSON.stringify(value))) errs.push(`${path}: ${JSON.stringify(value)} not in enum`);
  if (typeof schema["minimum"] === "number" && typeof value === "number" && value < schema["minimum"]) errs.push(`${path}: below minimum`);
  if (typeof schema["pattern"] === "string" && typeof value === "string" && !new RegExp(schema["pattern"]).test(value)) errs.push(`${path}: does not match ${schema["pattern"]}`);
  if (Array.isArray(value)) {
    if (typeof schema["minItems"] === "number" && value.length < schema["minItems"]) errs.push(`${path}: too few items`);
    if (typeof schema["maxItems"] === "number" && value.length > schema["maxItems"]) errs.push(`${path}: too many items`);
    if (schema["items"]) value.forEach((v, i) => errs.push(...validate(schema["items"] as Schema, v, `${path}[${i}]`, root)));
  }
  if (t === "object") {
    const o = value as Record<string, unknown>;
    const props = (schema["properties"] ?? {}) as Record<string, Schema>;
    for (const r of (schema["required"] ?? []) as string[]) if (!(r in o)) errs.push(`${path}: missing ${r}`);
    for (const [k, v] of Object.entries(o)) {
      if (props[k]) errs.push(...validate(props[k]!, v, `${path}.${k}`, root));
      else if (schema["additionalProperties"] === false) errs.push(`${path}: unexpected property ${k}`);
      else if (typeof schema["additionalProperties"] === "object") errs.push(...validate(schema["additionalProperties"] as Schema, v, `${path}.${k}`, root));
    }
  }
  if (schema["oneOf"]) {
    const n = (schema["oneOf"] as Schema[]).filter((s) => validate(s, value, path, root).length === 0).length;
    if (n !== 1) errs.push(`${path}: matches ${n} of oneOf, expected 1`);
  }
  for (const s of (schema["allOf"] ?? []) as Schema[]) errs.push(...validate(s, value, path, root));
  if (schema["if"]) {
    const cond = validate(schema["if"] as Schema, value, path, root).length === 0;
    if (cond && schema["then"]) errs.push(...validate(schema["then"] as Schema, value, path, root));
    if (!cond && schema["else"]) errs.push(...validate(schema["else"] as Schema, value, path, root));
  }
  return errs;
}

