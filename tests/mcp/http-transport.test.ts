/**
 * Unit tests for src/mcp/http-transport.ts — the Hono route that wraps the
 * MCP Streamable HTTP transport.
 *
 * SCOPE: transport-level behaviour of `mcpRoute` tested directly (not via the
 * full `app`). The full-stack integration path (auth middleware → 401, tool
 * calls, etc.) is already covered by tests/integration/mcp-http.test.ts.
 *
 * What these tests add:
 *   - Missing `Accept` header → 406 with well-formed JSON-RPC error (the SDK
 *     rejects before any tool logic runs).
 *   - Missing `Content-Type` header → 415 with JSON-RPC error.
 *   - Malformed JSON body → 400 with JSON-RPC parse-error code (-32700), no
 *     crash or unhandled rejection.
 *   - Unknown MCP method → 200 with JSON-RPC method-not-found code (-32601).
 *   - No `Authorization` header → `mcpRoute` extracts `null` for the apiKey;
 *     `lookup_account` with a null key returns the `trial` plan response, not
 *     an error (i.e., no crash when apiKey=null).
 *   - Non-Bearer `Authorization` value → same null-apiKey behaviour.
 *   - Valid `initialize` request → the transport returns 200 with the
 *     `openlookup` server info (isolated from full server middleware).
 *   - `enableJsonResponse: true` effect → JSON body (not SSE) is returned.
 *   - GET request → 200 with `text/event-stream` (the SSE channel); the test
 *     aborts the stream immediately so it cannot hang the suite.
 *   - PUT request → 405 with the JSON-RPC error from `handleUnsupportedRequest`.
 *   - DELETE request → 200 empty body (stateless session-close), not a 500.
 *
 * NOTE: `mcpRoute` does NOT do auth itself — auth is applied by `server.ts`
 * middleware before the route is reached. Tests here call `mcpRoute.request()`
 * directly, so they exercise the transport layer in isolation.
 */

import { describe, it, expect } from "bun:test";
import { mcpRoute } from "../../src/mcp/http-transport";

/** Helper: POST to the route root with the correct MCP Accept header. */
function postMcp(body: unknown, extraHeaders: Record<string, string> = {}): Promise<Response> {
  return mcpRoute.request("/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

/** Standard MCP initialize payload. */
const INIT_PARAMS = {
  protocolVersion: "2025-11-25",
  capabilities: {},
  clientInfo: { name: "bun-transport-test", version: "0.1" },
};

// ---------------------------------------------------------------------------
// Missing / malformed Accept header
// ---------------------------------------------------------------------------

describe("mcpRoute — Accept header enforcement", () => {
  it("returns 406 with JSON-RPC error envelope when Accept header is absent", async () => {
    const res = await mcpRoute.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: INIT_PARAMS }),
    });

    expect(res.status).toBe(406);
    const body = (await res.json()) as { jsonrpc: string; error: { code: number; message: string }; id: unknown };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.error.code).toBe(-32000);
    expect(body.error.message).toContain("Not Acceptable");
    expect(body.id).toBeNull();
  });

  it("returns 406 when Accept is application/json only (missing text/event-stream)", async () => {
    const res = await mcpRoute.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize", params: INIT_PARAMS }),
    });

    expect(res.status).toBe(406);
    const body = (await res.json()) as { error: { code: number } };
    expect(body.error.code).toBe(-32000);
  });
});

// ---------------------------------------------------------------------------
// Malformed / invalid request bodies
// ---------------------------------------------------------------------------

describe("mcpRoute — malformed request body", () => {
  it("returns 400 with JSON-RPC parse-error code (-32700) for non-JSON body", async () => {
    const res = await mcpRoute.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: "this is not json {{{",
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { jsonrpc: string; error: { code: number; message: string }; id: unknown };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.error.code).toBe(-32700);
    expect(body.error.message).toMatch(/parse error|invalid json/i);
    expect(body.id).toBeNull();
  });

  it("returns 415 with JSON-RPC error envelope when Content-Type header is omitted", async () => {
    // A bare Request with a string body does NOT auto-fill Content-Type, so
    // this exercises the SDK's unsupported-media-type branch. We assert the
    // precondition first so the test cannot silently pass for the wrong reason.
    const req = new Request("http://localhost/", {
      method: "POST",
      headers: { Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 30, method: "initialize", params: INIT_PARAMS }),
    });
    expect(req.headers.get("Content-Type")).toBeNull();

    const res = await mcpRoute.request("/", req);

    expect(res.status).toBe(415);
    const body = (await res.json()) as { jsonrpc: string; error: { code: number; message: string }; id: unknown };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.error.code).toBe(-32000);
    expect(body.error.message).toMatch(/unsupported media type|content-type/i);
    expect(body.id).toBeNull();
  });

  it("does not throw / returns a clean error for a truncated JSON body", async () => {
    const res = await mcpRoute.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: '{"jsonrpc":"2.0","id":3,',
    });

    // Must not 500; any non-5xx error is acceptable.
    expect(res.status).toBeLessThan(500);
    const body = (await res.json()) as { jsonrpc?: string; error?: { code: number } };
    // If a JSON-RPC envelope is returned it must be spec-compliant.
    if (body.error !== undefined) {
      expect(body.jsonrpc).toBe("2.0");
      expect(typeof body.error.code).toBe("number");
    }
  });
});

// ---------------------------------------------------------------------------
// Unknown / unsupported MCP methods
// ---------------------------------------------------------------------------

describe("mcpRoute — unknown MCP method", () => {
  it("returns 200 with method-not-found error code (-32601) for an unknown method", async () => {
    const res = await postMcp({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/does_not_exist_9999",
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { jsonrpc: string; id: number; error: { code: number; message: string } };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.id).toBe(4);
    expect(body.error.code).toBe(-32601);
    expect(body.error.message).toMatch(/method not found/i);
  });
});

// ---------------------------------------------------------------------------
// Valid initialize — isolated transport path
// ---------------------------------------------------------------------------

describe("mcpRoute — initialize handshake (transport isolated)", () => {
  it("returns 200 with openlookup server info on a valid initialize request", async () => {
    const res = await postMcp({
      jsonrpc: "2.0",
      id: 5,
      method: "initialize",
      params: INIT_PARAMS,
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      jsonrpc: string;
      id: number;
      result: { serverInfo: { name: string; version: string }; protocolVersion: string };
    };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.id).toBe(5);
    expect(body.result.serverInfo.name).toBe("openlookup");
    expect(body.result.serverInfo.version).toBe("1.0.0");
    expect(body.result.protocolVersion).toBe("2025-11-25");
  });

  it("response body is JSON (enableJsonResponse:true effect), not an SSE stream", async () => {
    const res = await postMcp({
      jsonrpc: "2.0",
      id: 6,
      method: "initialize",
      params: INIT_PARAMS,
    });

    expect(res.status).toBe(200);
    const ct = res.headers.get("Content-Type") ?? "";
    expect(ct).toContain("application/json");
    // Must NOT be text/event-stream — that would be the SSE (streaming) path.
    expect(ct).not.toContain("text/event-stream");
  });
});

// ---------------------------------------------------------------------------
// Null apiKey path — transport-level key extraction
// ---------------------------------------------------------------------------

describe("mcpRoute — apiKey extraction from Authorization header", () => {
  /**
   * `mcpRoute` itself is NOT protected by `apiKeyMiddleware`; auth lives in
   * `server.ts`. When called directly the route extracts the key from the
   * Bearer header and passes it to `buildMcpServer`. A missing or non-Bearer
   * header results in `apiKey = null`. `lookup_account` with a null key must
   * return the `trial` plan stub — not throw or return an error.
   */
  it("null apiKey (no Authorization header): lookup_account returns trial plan stub", async () => {
    const res = await postMcp({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "lookup_account", arguments: {} } });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      result: {
        content: { type: string; text: string }[];
        isError?: boolean;
      };
    };
    expect(body.result.isError ?? false).toBe(false);
    const payload = JSON.parse(body.result.content[0].text) as {
      organization: { plan: string };
      subscription: { credits_remaining: number };
    };
    expect(payload.organization.plan).toBe("trial");
    expect(payload.subscription.credits_remaining).toBe(0);
  });

  it("non-Bearer Authorization (e.g. Basic) → same null-apiKey trial-plan response", async () => {
    const res = await mcpRoute.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: "Basic dXNlcjpwYXNz",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/call", params: { name: "lookup_account", arguments: {} } }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      result: { content: { type: string; text: string }[] };
    };
    const payload = JSON.parse(body.result.content[0].text) as { organization: { plan: string } };
    expect(payload.organization.plan).toBe("trial");
  });

  it("Bearer prefix extracted correctly: apiKey is passed (not null) when set", async () => {
    // We use a syntactically valid key that has no DB row, so the credit ledger
    // path is skipped, and lookup_account falls through to the `unaffiliated`
    // response — distinct from the `trial` stub returned when apiKey is null.
    const fakeKey = `lk_${"a".repeat(48)}`;
    const res = await mcpRoute.request("/", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${fakeKey}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "lookup_account", arguments: {} } }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      result: { content: { type: string; text: string }[] };
    };
    const payload = JSON.parse(body.result.content[0].text) as { organization: { plan: string } };
    // `apiKey` was set (not null) → `unaffiliated` path, not the null-key `trial` stub.
    expect(payload.organization.plan).toBe("unaffiliated");
  });
});

// ---------------------------------------------------------------------------
// Non-POST HTTP methods
// ---------------------------------------------------------------------------

describe("mcpRoute — non-POST HTTP methods", () => {
  /**
   * DELETE is the MCP session-termination verb (stateful mode). In stateless
   * mode (`sessionIdGenerator: undefined`) the transport handles it but returns
   * an empty 200 body — no session to tear down. This is the SDK's documented
   * behaviour for stateless transports: accept the verb, succeed silently.
   *
   * DOCUMENTED OBSERVATION: DELETE to the stateless transport returns HTTP 200
   * with an empty body. This is the MCP SDK's intended stateless behaviour, not
   * a bug. Pinned here so a future SDK upgrade that changes this is noticed.
   */
  it("DELETE request (MCP session-close verb) does not crash: returns 200 empty body in stateless mode", async () => {
    const res = await mcpRoute.request("/", {
      method: "DELETE",
      headers: {
        Accept: "application/json, text/event-stream",
      },
    });

    // Must not 500 — the transport should handle DELETE gracefully.
    expect(res.status).not.toBe(500);
    // In stateless mode the SDK returns 200 with an empty body.
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toBe("");
  });

  /**
   * GET opens the MCP Server-Sent-Events channel — a long-lived stream that
   * never closes on its own. We assert the handshake (200 + text/event-stream)
   * then IMMEDIATELY abort and cancel the body so the stream cannot keep the
   * suite alive. This closes the GET branch safely without a hang risk.
   */
  it("GET request opens the SSE channel (200 + text/event-stream); stream is aborted immediately", async () => {
    const ac = new AbortController();
    const res = await mcpRoute.request("/", {
      method: "GET",
      headers: { Accept: "application/json, text/event-stream" },
      signal: ac.signal,
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/event-stream");

    // Tear the stream down so it cannot hang the test runner.
    ac.abort();
    await res.body?.cancel();
  });

  it("PUT request returns 405 with the JSON-RPC unsupported-method error", async () => {
    const res = await mcpRoute.request("/", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 31, method: "initialize", params: INIT_PARAMS }),
    });

    // handleUnsupportedRequest → 405 + JSON-RPC error body.
    expect(res.status).toBe(405);
    const body = (await res.json()) as { jsonrpc: string; error: { code: number; message: string }; id: unknown };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.error.code).toBe(-32000);
    expect(body.error.message).toMatch(/method not allowed/i);
    expect(body.id).toBeNull();
  });
});
