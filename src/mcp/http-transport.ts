/**
 * MCP Streamable HTTP transport mounted as a Hono route at /mcp.
 *
 * Uses the Web-standard transport (not the Node-style one) since Hono +
 * Bun already speak fetch-API Requests. The MCP TypeScript SDK exports
 * `WebStandardStreamableHTTPServerTransport` for exactly this case — it
 * takes a `Request` and returns a `Response`, no req/res shim needed.
 *
 * Stateless mode (`sessionIdGenerator: undefined`) — every POST is
 * independent, no in-memory session state to leak across requests.
 *
 * Auth: the Hono mount in server.ts wraps this in `apiKeyMiddleware`,
 * so an MCP HTTP caller must present `Authorization: Bearer lk_...`.
 * That same key is passed to `buildMcpServer` so credit accounting works.
 */

import { Hono } from "hono";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildMcpServer } from "./server";

export const mcpRoute = new Hono();

mcpRoute.all("/", async (c) => {
  const auth = c.req.header("Authorization") ?? "";
  const apiKey = auth.startsWith("Bearer ") ? auth.slice(7) : null;

  const server = buildMcpServer(apiKey);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true,
  });

  await server.connect(transport);

  try {
    return await transport.handleRequest(c.req.raw);
  } catch (e) {
    console.error("[mcp] handleRequest threw:", e);
    return c.json(
      {
        jsonrpc: "2.0",
        error: { code: -32603, message: `mcp transport error: ${(e as Error).message}` },
        id: null,
      },
      500,
    );
  }
});
