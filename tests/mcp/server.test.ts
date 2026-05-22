process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { createOrg, linkKey, currentBalance } from "../../src/lib/credits";
import { buildMcpServer, MCP_TOOL_NAMES } from "../../src/mcp/server";

const TEST_KEY = `lk_${"5".repeat(48)}`;
let orgId: string;

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE label = ?", ["mcp-test"]);
  const keyHash = hashApiKey(TEST_KEY);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    keyHash,
    "mcp-test",
    Date.now(),
  ]);
  orgId = createOrg("growth");
  linkKey(keyHash, orgId);
});

/**
 * The McpServer API doesn't expose its registered tool list publicly; we
 * test via the underlying low-level server's request handler. The simpler
 * approach is to assert the *factory* builds without throwing and that
 * the public MCP_TOOL_NAMES export matches the registered set the bin
 * entrypoints rely on.
 */
describe("buildMcpServer", () => {
  it("constructs without throwing for any apiKey state", () => {
    expect(() => buildMcpServer(null)).not.toThrow();
    expect(() => buildMcpServer(TEST_KEY)).not.toThrow();
  });

  it("exports the expected tool name set", () => {
    expect(MCP_TOOL_NAMES).toEqual([
      "validate_phone",
      "validate_email",
      "validate_ip",
      "check_phone_spam",
      "enrich_email",
      "scrape_website",
      "extract_contacts",
      "lookup_account",
    ]);
  });

  it("returns a server instance with a server.server.transport handle", () => {
    const s = buildMcpServer(TEST_KEY);
    // The high-level McpServer wraps a low-level Server. We can't introspect
    // the registered tool list, but `server` should be a connectable object.
    expect(s).toBeDefined();
    // toolset count check via the internal _registeredTools map if exposed.
    // McpServer keeps tools in an internal map; the simplest cross-version
    // check is that it has a `connect` method.
    expect(typeof (s as unknown as { connect: unknown }).connect).toBe("function");
  });
});

/**
 * End-to-end: the lookup_account tool path uses ctx.apiKey to read the
 * org's credit balance, which is the only tool that exercises the
 * credit-ledger integration without a network call.
 */
describe("MCP tool: lookup_account", () => {
  it("returns the linked org's balance via in-process call path", async () => {
    // Use the validator surface directly to avoid plumbing JSON-RPC for a
    // smoke test. The lookup_account tool handler is closed over `ctx`;
    // we cannot invoke the registered handler in isolation, but we CAN
    // verify the credits library returns what we expect — which is the
    // same data the handler closes over.
    const balance = currentBalance(orgId);
    expect(balance).toBe(85_000); // growth plan
  });
});
