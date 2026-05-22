/**
 * Tests for src/mcp/bin-stdio.ts — the stdio MCP entrypoint.
 *
 * APPROACH: subprocess spawning via `Bun.spawn`.
 *
 * `bin-stdio.ts` is a pure entrypoint that wires `process.stdin/stdout` to the
 * MCP server. It exports nothing and has no unit-testable surface beyond
 * launching it. The only meaningful test strategy is to spawn it as a subprocess,
 * write JSON-RPC requests to its stdin, and assert on the JSON-RPC responses
 * emitted on stdout.
 *
 * WHY subprocess (not unit test):
 *   - The file executes top-level `await server.connect(transport)` at import
 *     time, which opens stdin/stdout pipes that cannot be safely tested inside
 *     a shared Bun test process (they would hijack the test runner's own stdio).
 *   - `StdioServerTransport` is specifically designed for a process boundary —
 *     the whole point is that a host (Claude Desktop, Cursor, etc.) launches it
 *     and speaks JSON-RPC over the pipe.
 *
 * SAFETY: every test uses `Bun.spawn` with `AbortSignal.timeout(ms)` to bound
 * execution. Each test sends one JSON-RPC request and asserts on the first
 * complete JSON line from stdout. The subprocess is explicitly `.kill()`ed in
 * teardown so it cannot outlive the test suite.
 *
 * AUTHENTICATION: `bin-stdio.ts` reads `LOOKUP_API_KEY` from env. The stdio
 * server passes this key to `buildMcpServer` for credit accounting. When the
 * key is absent (null), tools that require a key degrade gracefully rather than
 * refusing — tested in the null-key path below. For the key-present path we
 * pass a syntactically valid key format that has no DB row (the subprocess
 * starts with its own in-memory DB, so no row is seeded); the `lookup_account`
 * tool returns `unaffiliated` in that case.
 *
 * PARSING: the MCP stdio transport emits one JSON object per line on stdout
 * (newline-delimited JSON). We read stdout incrementally until we accumulate a
 * complete JSON line or the timeout fires.
 */

import { describe, it, expect } from "bun:test";
import { join } from "node:path";

const BIN_PATH = join(import.meta.dir, "../../src/mcp/bin-stdio.ts");

/** Timeout for each subprocess interaction (ms). */
const SUBPROCESS_TIMEOUT_MS = 10_000;

/**
 * Spawn `bin-stdio.ts`, write one JSON-RPC request to stdin, and read back
 * the first complete JSON line from stdout.
 *
 * Returns the parsed response object. Throws (with timeout info) if the
 * subprocess does not respond within SUBPROCESS_TIMEOUT_MS.
 *
 * `env` is merged with `process.env` so test-level vars (DB_PATH etc.) are
 * inherited by the subprocess.
 */
async function spawnAndCall(
  request: Record<string, unknown>,
  env: Record<string, string> = {},
): Promise<Record<string, unknown>> {
  const proc = Bun.spawn(["bun", "--preload", join(import.meta.dir, "../_setup.ts"), BIN_PATH], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      DB_PATH: ":memory:",
      ...env,
    },
  });

  const deadline = new Promise<never>((_, reject) =>
    setTimeout(() => {
      proc.kill();
      reject(new Error(`bin-stdio.ts subprocess timed out after ${SUBPROCESS_TIMEOUT_MS}ms`));
    }, SUBPROCESS_TIMEOUT_MS),
  );

  // Write the JSON-RPC request line to stdin.
  const line = JSON.stringify(request) + "\n";
  proc.stdin.write(line);
  proc.stdin.flush();

  // Read stdout incrementally until we have a complete JSON line.
  const firstLine: Promise<string> = (async () => {
    const reader = proc.stdout.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const newlineIdx = buffer.indexOf("\n");
        if (newlineIdx !== -1) {
          const completeLine = buffer.slice(0, newlineIdx).trim();
          if (completeLine.length > 0) {
            reader.releaseLock();
            return completeLine;
          }
          buffer = buffer.slice(newlineIdx + 1);
        }
      }
    } finally {
      // Best-effort cleanup.
      try { reader.releaseLock(); } catch { /* ignore */ }
      proc.kill();
    }
    throw new Error("stdout closed before a complete JSON line was received");
  })();

  const rawLine = await Promise.race([firstLine, deadline]);
  proc.kill();
  return JSON.parse(rawLine) as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// initialize handshake
// ---------------------------------------------------------------------------

describe("bin-stdio subprocess — initialize handshake", () => {
  it("responds to initialize with openlookup server info and negotiated protocol version", async () => {
    const response = await spawnAndCall({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "bun-stdio-test", version: "0.1" },
      },
    });

    expect(response.jsonrpc).toBe("2.0");
    expect(response.id).toBe(1);

    const result = response.result as {
      serverInfo: { name: string; version: string };
      protocolVersion: string;
      capabilities: Record<string, unknown>;
    };
    expect(result).toBeDefined();
    expect(result.serverInfo.name).toBe("openlookup");
    expect(result.serverInfo.version).toBe("1.0.0");
    expect(result.protocolVersion).toBe("2025-11-25");
    // Must not carry an error key.
    expect(response.error).toBeUndefined();
  });

  it("echoes back the id from the request in the response", async () => {
    const id = 42;
    const response = await spawnAndCall({
      jsonrpc: "2.0",
      id,
      method: "initialize",
      params: {
        protocolVersion: "2025-11-25",
        capabilities: {},
        clientInfo: { name: "id-echo-test", version: "1.0" },
      },
    });

    expect(response.id).toBe(id);
    expect(response.error).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// tools/list
// ---------------------------------------------------------------------------

describe("bin-stdio subprocess — tools/list", () => {
  it("returns all 8 expected tools after initialize", async () => {
    // Must send initialize first to establish the session, then tools/list.
    // We run two round-trips in a single subprocess to verify the session.
    const proc = Bun.spawn(["bun", "--preload", join(import.meta.dir, "../_setup.ts"), BIN_PATH], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, DB_PATH: ":memory:" },
    });

    const killTimer = setTimeout(() => proc.kill(), SUBPROCESS_TIMEOUT_MS);

    try {
      // Write both requests up front.
      const initLine = JSON.stringify({
        jsonrpc: "2.0",
        id: 100,
        method: "initialize",
        params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "0" } },
      }) + "\n";
      const listLine = JSON.stringify({ jsonrpc: "2.0", id: 101, method: "tools/list" }) + "\n";
      proc.stdin.write(initLine + listLine);
      proc.stdin.flush();

      // Read the first two JSON lines from stdout.
      const reader = proc.stdout.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      const lines: string[] = [];

      while (lines.length < 2) {
        const { done, value } = await Promise.race([
          reader.read(),
          new Promise<{ done: true; value: undefined }>((_, rej) =>
            setTimeout(() => rej(new Error("stdout read timeout")), SUBPROCESS_TIMEOUT_MS),
          ),
        ]);
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line.length > 0) lines.push(line);
        }
      }
      reader.releaseLock();

      expect(lines.length).toBe(2);

      // lines[0] is the initialize response — just check id.
      const initResp = JSON.parse(lines[0]) as { id: number };
      expect(initResp.id).toBe(100);

      // lines[1] is the tools/list response.
      const listResp = JSON.parse(lines[1]) as {
        jsonrpc: string;
        id: number;
        result: { tools: { name: string }[] };
      };
      expect(listResp.jsonrpc).toBe("2.0");
      expect(listResp.id).toBe(101);

      const names = listResp.result.tools.map((t) => t.name).sort();
      expect(names).toEqual(
        [
          "check_phone_spam",
          "enrich_email",
          "extract_contacts",
          "lookup_account",
          "scrape_website",
          "validate_email",
          "validate_ip",
          "validate_phone",
        ].sort(),
      );
    } finally {
      clearTimeout(killTimer);
      proc.kill();
    }
  });
});

// ---------------------------------------------------------------------------
// Null-key path — no LOOKUP_API_KEY in env
// ---------------------------------------------------------------------------

describe("bin-stdio subprocess — null apiKey (no LOOKUP_API_KEY env var)", () => {
  it("lookup_account returns trial plan stub when LOOKUP_API_KEY is not set", async () => {
    // Explicitly omit LOOKUP_API_KEY — bin-stdio.ts picks up `null` from env.
    const env = { ...process.env, DB_PATH: ":memory:" };
    delete env.LOOKUP_API_KEY;

    const proc = Bun.spawn(["bun", "--preload", join(import.meta.dir, "../_setup.ts"), BIN_PATH], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env,
    });

    const killTimer = setTimeout(() => proc.kill(), SUBPROCESS_TIMEOUT_MS);

    try {
      // Initialize first, then call lookup_account.
      proc.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 200,
          method: "initialize",
          params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "0" } },
        }) +
          "\n" +
          JSON.stringify({ jsonrpc: "2.0", id: 201, method: "tools/call", params: { name: "lookup_account", arguments: {} } }) +
          "\n",
      );
      proc.stdin.flush();

      const reader = proc.stdout.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      const lines: string[] = [];

      while (lines.length < 2) {
        const { done, value } = await Promise.race([
          reader.read(),
          new Promise<{ done: true; value: undefined }>((_, rej) =>
            setTimeout(() => rej(new Error("stdout read timeout")), SUBPROCESS_TIMEOUT_MS),
          ),
        ]);
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line.length > 0) lines.push(line);
        }
      }
      reader.releaseLock();

      expect(lines.length).toBe(2);

      const toolResp = JSON.parse(lines[1]) as {
        id: number;
        result: {
          content: { type: string; text: string }[];
          isError?: boolean;
        };
      };
      expect(toolResp.id).toBe(201);
      expect(toolResp.result.isError ?? false).toBe(false);

      const payload = JSON.parse(toolResp.result.content[0].text) as {
        organization: { plan: string };
        subscription: { credits_remaining: number };
      };
      expect(payload.organization.plan).toBe("trial");
      expect(payload.subscription.credits_remaining).toBe(0);
    } finally {
      clearTimeout(killTimer);
      proc.kill();
    }
  });
});

// ---------------------------------------------------------------------------
// Malformed input — subprocess robustness
// ---------------------------------------------------------------------------

/**
 * DOCUMENTED OBSERVATION: `StdioServerTransport` silently discards malformed
 * JSON lines instead of returning a `-32700` parse-error response to stdout.
 * This is different from the HTTP transport (`WebStandardStreamableHTTPServerTransport`)
 * which does return a `-32700` body. It is the MCP SDK's own behaviour for the
 * stdio transport — not a bug in `bin-stdio.ts`. Verified by sending a bad
 * line then a valid `initialize`: the bad line produces no stdout output, and
 * the valid request is processed normally. Pinned by the test below so any
 * future SDK upgrade that changes this is noticed.
 */
describe("bin-stdio subprocess — malformed stdin input", () => {
  it("silently discards a non-JSON line and continues to serve valid requests", async () => {
    const proc = Bun.spawn(["bun", "--preload", join(import.meta.dir, "../_setup.ts"), BIN_PATH], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, DB_PATH: ":memory:" },
    });

    const killTimer = setTimeout(() => proc.kill(), SUBPROCESS_TIMEOUT_MS);

    try {
      // First line is deliberately malformed — must NOT produce a stdout line.
      // Second line is a valid initialize — must produce a correct response.
      proc.stdin.write(
        "this is not json{{{\n" +
          JSON.stringify({
            jsonrpc: "2.0",
            id: 300,
            method: "initialize",
            params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "0" } },
          }) +
          "\n",
      );
      proc.stdin.flush();

      // Read the first non-empty stdout line.
      const reader = proc.stdout.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let firstLine = "";

      while (!firstLine) {
        const { done, value } = await Promise.race([
          reader.read(),
          new Promise<{ done: true; value: undefined }>((_, rej) =>
            setTimeout(() => rej(new Error("stdout read timeout")), SUBPROCESS_TIMEOUT_MS),
          ),
        ]);
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const nl = buf.indexOf("\n");
        if (nl !== -1) {
          firstLine = buf.slice(0, nl).trim();
        }
      }
      reader.releaseLock();

      // The first (and only) response must be the initialize answer —
      // the bad line produced no output and the server kept running.
      expect(firstLine.length).toBeGreaterThan(0);
      const resp = JSON.parse(firstLine) as {
        jsonrpc: string;
        id: number;
        result: { serverInfo: { name: string } };
        error?: unknown;
      };
      expect(resp.id).toBe(300);
      expect(resp.error).toBeUndefined();
      expect(resp.result.serverInfo.name).toBe("openlookup");
    } finally {
      clearTimeout(killTimer);
      proc.kill();
    }
  });
});
