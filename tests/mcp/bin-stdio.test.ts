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
 * SAFETY: every subprocess interaction goes through the `spawnAndReadLines`
 * helper, which bounds execution with an explicit timer. On timeout the helper
 * kills the subprocess and throws a CLEAR error naming the calling test, so a
 * slow/wedged subprocess produces a readable diagnostic rather than an opaque
 * unhandled rejection. The subprocess is always `.kill()`ed in a `finally`
 * block so it cannot outlive the test suite.
 *
 * AUTHENTICATION: `bin-stdio.ts` reads `LOOKUP_API_KEY` from env. The stdio
 * server passes this key to `buildMcpServer` for credit accounting. When the
 * key is absent (null), tools that require a key degrade gracefully rather than
 * refusing — tested in the null-key path below.
 *
 * PARSING: the MCP stdio transport emits one JSON object per line on stdout
 * (newline-delimited JSON). The helper reads stdout incrementally until it has
 * accumulated the requested number of complete JSON lines, or the timeout fires.
 */

import { describe, it, expect } from "bun:test";
import { join } from "node:path";

const BIN_PATH = join(import.meta.dir, "../../src/mcp/bin-stdio.ts");
const SETUP_PATH = join(import.meta.dir, "../_setup.ts");

/** Timeout for each subprocess interaction (ms). */
const SUBPROCESS_TIMEOUT_MS = 10_000;

/** Standard MCP initialize request body, parameterised by id. */
function initRequest(id: number): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "bun-stdio-test", version: "0.1" },
    },
  };
}

interface SpawnReadOptions {
  /**
   * What to write to the subprocess stdin. Either:
   *   - an array of JSON-RPC request objects (each JSON.stringify'd + "\n"), or
   *   - a raw string written verbatim (used to inject genuinely malformed
   *     bytes — a malformed string passed as an object would be JSON-encoded
   *     into a *valid* JSON string and defeat the test).
   */
  stdin: Record<string, unknown>[] | { raw: string };
  /** Number of complete JSON lines to read from stdout before resolving. */
  expectedLines: number;
  /** Human-readable test name — embedded in every timeout/failure message. */
  testLabel: string;
  /**
   * Extra env vars merged onto `process.env` for the child. A value of
   * `undefined` removes that key from the child env (e.g. to clear
   * `LOOKUP_API_KEY`).
   */
  env?: Record<string, string | undefined>;
}

/**
 * Spawn `bin-stdio.ts` as a subprocess, write to its stdin, and read back the
 * first `expectedLines` complete JSON lines from stdout.
 *
 * Bounded by `SUBPROCESS_TIMEOUT_MS`: on timeout the subprocess is killed and a
 * clear error — naming `testLabel` — is thrown, so failure diagnostics point
 * straight at the offending test instead of surfacing as an opaque unhandled
 * rejection. The subprocess is killed in a `finally` block regardless of
 * outcome, and `stdout-closed-early` / JSON-parse failures are likewise
 * re-thrown with the test label attached.
 *
 * @returns the parsed JSON object for each of the first `expectedLines` lines.
 */
async function spawnAndReadLines(opts: SpawnReadOptions): Promise<Record<string, unknown>[]> {
  const { stdin, expectedLines, testLabel } = opts;

  const childEnv: Record<string, string | undefined> = {
    ...process.env,
    DB_PATH: ":memory:",
    ...opts.env,
  };

  const proc = Bun.spawn(["bun", "--preload", SETUP_PATH, BIN_PATH], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: childEnv,
  });

  // Hard deadline: kill the subprocess and reject with a test-named message.
  let timedOut = false;
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    killTimer = setTimeout(() => {
      timedOut = true;
      proc.kill();
      reject(
        new Error(
          `stdout read timeout in "${testLabel}": bin-stdio.ts subprocess did not emit ` +
            `${expectedLines} JSON line(s) within ${SUBPROCESS_TIMEOUT_MS}ms`,
        ),
      );
    }, SUBPROCESS_TIMEOUT_MS);
  });

  try {
    // Write stdin: either serialised request objects or a raw verbatim string.
    const payload = Array.isArray(stdin)
      ? stdin.map((r) => JSON.stringify(r) + "\n").join("")
      : stdin.raw;
    proc.stdin.write(payload);
    proc.stdin.flush();

    // Read stdout incrementally until we have `expectedLines` complete lines.
    const collect: Promise<Record<string, unknown>[]> = (async () => {
      const reader = proc.stdout.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const lines: string[] = [];
      try {
        while (lines.length < expectedLines) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, nl).trim();
            buffer = buffer.slice(nl + 1);
            if (line.length > 0) lines.push(line);
          }
        }
      } finally {
        try {
          reader.releaseLock();
        } catch {
          /* reader may already be released on timeout — ignore */
        }
      }
      if (lines.length < expectedLines) {
        throw new Error(
          `stdout closed early in "${testLabel}": expected ${expectedLines} JSON line(s), ` +
            `got ${lines.length}`,
        );
      }
      return lines.slice(0, expectedLines).map((l) => JSON.parse(l) as Record<string, unknown>);
    })();

    return await Promise.race([collect, deadline]);
  } catch (err) {
    // Re-throw with the test label preserved (the deadline message already
    // includes it; this guards the stdout-closed-early and JSON-parse paths).
    if (err instanceof Error && !err.message.includes(testLabel)) {
      throw new Error(`subprocess interaction failed in "${testLabel}": ${err.message}`);
    }
    throw err;
  } finally {
    if (killTimer !== undefined) clearTimeout(killTimer);
    if (!timedOut) proc.kill();
  }
}

// ---------------------------------------------------------------------------
// initialize handshake
// ---------------------------------------------------------------------------

describe("bin-stdio subprocess — initialize handshake", () => {
  it("responds to initialize with openlookup server info and negotiated protocol version", async () => {
    const [response] = await spawnAndReadLines({
      stdin: [initRequest(1)],
      expectedLines: 1,
      testLabel: "initialize handshake — server info",
    });

    expect(response.jsonrpc).toBe("2.0");
    expect(response.id).toBe(1);
    expect(response.error).toBeUndefined();

    const result = response.result as {
      serverInfo: { name: string; version: string };
      protocolVersion: string;
      capabilities: Record<string, unknown>;
    };
    expect(result.serverInfo.name).toBe("openlookup");
    expect(result.serverInfo.version).toBe("1.0.0");
    expect(result.protocolVersion).toBe("2025-11-25");
  });

  it("echoes back the id from the request in the response", async () => {
    const id = 42;
    const [response] = await spawnAndReadLines({
      stdin: [initRequest(id)],
      expectedLines: 1,
      testLabel: "initialize handshake — id echo",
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
    // Initialize first to establish the session, then tools/list — two
    // round-trips in one subprocess proves the session stays alive.
    const [initResp, listResp] = await spawnAndReadLines({
      stdin: [initRequest(100), { jsonrpc: "2.0", id: 101, method: "tools/list" }],
      expectedLines: 2,
      testLabel: "tools/list — 8 tools",
    });

    // First line is the initialize response.
    expect(initResp.id).toBe(100);

    // Second line is the tools/list response.
    expect(listResp.jsonrpc).toBe("2.0");
    expect(listResp.id).toBe(101);

    const result = listResp.result as { tools: { name: string }[] };
    const names = result.tools.map((t) => t.name).sort();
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
  });
});

// ---------------------------------------------------------------------------
// Null-key path — no LOOKUP_API_KEY in env
// ---------------------------------------------------------------------------

describe("bin-stdio subprocess — null apiKey (no LOOKUP_API_KEY env var)", () => {
  it("lookup_account returns trial plan stub when LOOKUP_API_KEY is not set", async () => {
    // `LOOKUP_API_KEY: undefined` removes the var from the child env, so
    // bin-stdio.ts picks up `null` and credit accounting is skipped.
    const [, toolResp] = await spawnAndReadLines({
      stdin: [
        initRequest(200),
        { jsonrpc: "2.0", id: 201, method: "tools/call", params: { name: "lookup_account", arguments: {} } },
      ],
      expectedLines: 2,
      testLabel: "null apiKey — trial plan stub",
      env: { LOOKUP_API_KEY: undefined },
    });

    expect(toolResp.id).toBe(201);

    const result = toolResp.result as {
      content: { type: string; text: string }[];
      isError?: boolean;
    };
    expect(result.isError ?? false).toBe(false);

    const payload = JSON.parse(result.content[0].text) as {
      organization: { plan: string };
      subscription: { credits_remaining: number };
    };
    expect(payload.organization.plan).toBe("trial");
    expect(payload.subscription.credits_remaining).toBe(0);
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
 * future SDK upgrade that changes this is noticed. (Recorded as Observation 2
 * in docs/TEST_FINDINGS.md.)
 */
describe("bin-stdio subprocess — malformed stdin input", () => {
  it("silently discards a non-JSON line and continues to serve valid requests", async () => {
    // A raw stdin string: the first line is genuinely malformed bytes, the
    // second a valid initialize. (Passing the bad line as an object would
    // JSON-encode it into a *valid* JSON string and defeat the test — hence
    // the `{ raw }` form.)
    const [response] = await spawnAndReadLines({
      stdin: { raw: "this is not json{{{\n" + JSON.stringify(initRequest(300)) + "\n" },
      expectedLines: 1,
      testLabel: "malformed stdin — silent discard",
    });

    // The single response must be the initialize answer — the bad line
    // produced no stdout output and the server kept running.
    expect(response.id).toBe(300);
    expect(response.error).toBeUndefined();
    const result = response.result as { serverInfo: { name: string } };
    expect(result.serverInfo.name).toBe("openlookup");
  });
});
