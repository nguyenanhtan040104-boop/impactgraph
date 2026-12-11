// The validator lives in src/util/jsonschema.ts because the CLI uses it when it reads reports; tests reuse it.
export { validate, type Schema } from "../../src/util/jsonschema.js";
