import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { AnalysisError } from "../errors.js";
import { repoRoot } from "../git/refs.js";
import { TOOL_VERSION } from "../graph/model.js";
import { validateJourneys } from "../journey/validate.js";
import { explain } from "../report/explain.js";
import { analyzeFull } from "../report/impact.js";
import { DEFAULT_OUT, readGraphBeside, readReport } from "../report/output.js";
import { renderText } from "../report/render.js";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const SUPPORTED_PROTOCOLS = new Set(["2025-03-26", "2024-11-05"]);
const DEFAULT_PROTOCOL_VERSION = "2024-11-05";

const TOOLS = [
  {
    name: "impactgraph_analyze",
    description:
      "Deterministically analyze a TypeScript Git diff against declared user journeys (zero AI). Returns impacted journey steps with exact file:line static call chains, unresolved sites, and prioritized tests to run first.",
    inputSchema: {
      type: "object",
      properties: {
        baseRef: { type: "string", description: "Git base ref to diff against (e.g. 'main', 'HEAD~1', or a commit SHA)." },
        cwd: { type: "string", description: "Path inside the target Git repository. Defaults to the server working directory." },
        head: { type: "string", description: "Optional head target: 'WORKTREE' (default), 'HEAD', or a commit SHA." },
      },
      required: ["baseRef"],
      additionalProperties: false,
    },
  },
  {
    name: "impactgraph_validate_journeys",
    description:
      "Validate .impactgraph/journeys/*.yml files against the TypeScript symbol index and report J001-J009 diagnostics.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Path inside the target Git repository. Defaults to the server working directory." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "impactgraph_explain",
    description:
      "Explain the full evidence chain for a node, edge, journey step (e.g. 'step:checkout/calculate_total'), or test id from a saved ImpactGraph report.json.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Node, edge, step, or test id from report.json." },
        from: { type: "string", description: "Path to report.json (defaults to .impactgraph/out/report.json inside cwd)." },
        cwd: { type: "string", description: "Working directory used to resolve relative `from` paths." },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
] as const;

function okText(text: string): { content: Array<{ type: "text"; text: string }> } {
  return { content: [{ type: "text", text }] };
}

function errText(text: string): { content: Array<{ type: "text"; text: string }>; isError: true } {
  return { content: [{ type: "text", text }], isError: true };
}

function callTool(name: string, args: Record<string, unknown>): unknown {
  try {
    if (name === "impactgraph_analyze") {
      const baseRef = args["baseRef"];
      if (typeof baseRef !== "string" || baseRef.trim() === "") return errText("baseRef must be a non-empty string");
      if (baseRef.trim().startsWith("-")) return errText("baseRef must not start with '-'");
      const cwd = typeof args["cwd"] === "string" && args["cwd"].trim() ? resolve(args["cwd"]) : process.cwd();
      const head = typeof args["head"] === "string" && args["head"].trim() ? args["head"] : undefined;
      if (head !== undefined && head.trim().startsWith("-")) return errText("head must not start with '-'");
      const { report } = analyzeFull({ cwd, baseRef, ...(head !== undefined ? { head } : {}) });
      return okText(renderText(report));
    }
    if (name === "impactgraph_validate_journeys") {
      const cwd = typeof args["cwd"] === "string" && args["cwd"].trim() ? resolve(args["cwd"]) : process.cwd();
      const root = repoRoot(cwd);
      const r = validateJourneys(root, [], cwd);
      const body = r.lines.join("\n") || (r.ok ? "ok: journeys valid" : "validation failed");
      return r.ok ? okText(body) : errText(body);
    }
    if (name === "impactgraph_explain") {
      const id = args["id"];
      if (typeof id !== "string" || id.trim() === "") return errText("id must be a non-empty string");
      const cwd = typeof args["cwd"] === "string" && args["cwd"].trim() ? resolve(args["cwd"]) : process.cwd();
      const from = typeof args["from"] === "string" && args["from"].trim()
        ? resolve(cwd, args["from"])
        : resolve(cwd, DEFAULT_OUT, "report.json");
      const report = readReport(from);
      const graph = readGraphBeside(from, report);
      return okText(explain(id, report, graph));
    }
    return errText(`unknown tool "${name}"`);
  } catch (e) {
    if (e instanceof AnalysisError) {
      return errText(`error[${e.code}] ${e.message}${e.hint ? `\nhint: ${e.hint}` : ""}`);
    }
    return errText(`error[INTERNAL] ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Pure JSON-RPC 2.0 MCP message dispatcher (exported for direct unit testing). */
export function handleMcpMessage(raw: unknown): JsonRpcResponse | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid request" } };
  }
  const msg = raw as Partial<JsonRpcRequest>;
  const isNotification = msg.id === undefined;
  const id = msg.id ?? null;

  if (typeof msg.method !== "string") {
    // Client responses ({ id, result } / { id, error }) have no method; drop silently.
    if ("result" in msg || "error" in msg) return null;
    return isNotification ? null : { jsonrpc: "2.0", id, error: { code: -32600, message: "missing method" } };
  }

  if (msg.method === "notifications/initialized" || msg.method.startsWith("notifications/")) {
    return null;
  }
  if (msg.method === "initialize") {
    const requested = typeof msg.params?.["protocolVersion"] === "string" ? msg.params["protocolVersion"] : undefined;
    const protocolVersion = requested && SUPPORTED_PROTOCOLS.has(requested) ? requested : DEFAULT_PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "impactgraph", version: TOOL_VERSION },
      },
    };
  }
  if (msg.method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }
  if (msg.method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (msg.method === "tools/call") {
    const params = msg.params ?? {};
    const toolName = typeof params["name"] === "string" ? params["name"] : "";
    const toolArgs = (typeof params["arguments"] === "object" && params["arguments"] !== null && !Array.isArray(params["arguments"]))
      ? (params["arguments"] as Record<string, unknown>)
      : {};
    if (!toolName) {
      return isNotification ? null : { jsonrpc: "2.0", id, error: { code: -32602, message: "missing tool name" } };
    }
    return isNotification ? null : { jsonrpc: "2.0", id, result: callTool(toolName, toolArgs) };
  }
  if (isNotification) return null;
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${msg.method}` } };
}

/** Run the ImpactGraph MCP server on stdio (newline-delimited JSON-RPC 2.0). */
export function startMcpStdioServer(): void {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const err: JsonRpcResponse = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } };
      process.stdout.write(JSON.stringify(err) + "\n");
      return;
    }
    try {
      const resp = handleMcpMessage(parsed);
      if (resp !== null) {
        process.stdout.write(JSON.stringify(resp) + "\n");
      }
    } catch (e) {
      const err: JsonRpcResponse = { jsonrpc: "2.0", id: null, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } };
      process.stdout.write(JSON.stringify(err) + "\n");
    }
  });
}
