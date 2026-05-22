/**
 * MCP stdio entrypoint.
 *
 * Run with `bun src/mcp/bin-stdio.ts`. Reads `LOOKUP_API_KEY` from env
 * (matches `claude_desktop_config.json` convention: `env: { LOOKUP_API_KEY }`).
 *
 * IMPORTANT for stdio: never write to stdout — it carries the MCP
 * JSON-RPC stream. All diagnostic logs MUST go to stderr.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { buildMcpServer } from "./server";

const apiKey = process.env.LOOKUP_API_KEY ?? null;

console.error(`[mcp] starting openlookup on stdio (apiKey=${apiKey ? "set" : "missing"})`);

const server = buildMcpServer(apiKey);
const transport = new StdioServerTransport();
await server.connect(transport);

console.error("[mcp] connected; awaiting JSON-RPC on stdin");
