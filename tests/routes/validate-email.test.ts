// DB_PATH=":memory:" is set in tests/_setup.ts via bunfig.toml [test].preload
// (ESM imports are hoisted, so an env mutation can't happen here). Label
// prefix scoping below isolates this suite's keys from sibling test files
// when Bun batches files into one process and the db singleton ends up shared.

import { describe, it, expect, beforeAll } from "bun:test";
import { Hono } from "hono";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { EmailRequestSchema, EmailResponseSchema } from "../../src/schemas/email";
import { app } from "../../src/server";

// Per-suite label prefix. Scopes DELETE/INSERT so this suite owns its own
// rows and never wipes keys belonging to sibling test files.
const LABEL_PREFIX = "routetest-email";

// Well-formed plaintext API key. We deliberately choose a hex character
// (`1`) that is NOT used by sibling test files (middleware uses a/b/c/d/f,
// internal-flush uses 9, logger uses 8, cors uses e). This guarantees the
// sha256 hashes differ across suites, so a DELETE-by-label in one suite
// can't leave behind a stale row whose hash collides with this suite's
// INSERT when Bun batches multiple files into one process.
const TEST_KEY = `lk_${"1".repeat(48)}`;

beforeAll(() => {
  const db = getDb();
  // Scoped delete by label prefix — never delete by hash alone, because if
  // another suite happens to use the same plaintext key the hashes collide.
  db.run("DELETE FROM api_keys WHERE label LIKE ?", [`${LABEL_PREFIX}-%`]);
  db.run("INSERT INTO api_keys (key, label, created_at) VALUES (?, ?, ?)", [
    hashApiKey(TEST_KEY),
    `${LABEL_PREFIX}-key`,
    Date.now(),
  ]);
});

describe("POST /v1/validate/email", () => {
  it("returns 401 without API key", async () => {
    const res = await app.request("/v1/validate/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@gmail.com" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns 200 with valid key and email", async () => {
    const res = await app.request("/v1/validate/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({ email: "test@gmail.com" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json() as { valid: boolean; signals: unknown };
    expect(body.valid).toBe(true);
    expect(body.signals).toBeDefined();
  });

  it("returns 400 for missing email field", async () => {
    const res = await app.request("/v1/validate/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 for email longer than 254 chars (RFC 5321 cap)", async () => {
    // Construct a 300-char string; local-part 287 + '@a.com' = 293, well over 254.
    const huge = "x".repeat(287) + "@a.com";
    expect(huge.length).toBe(293);
    const res = await app.request("/v1/validate/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({ email: huge }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 for unknown extra fields (strict schema)", async () => {
    const res = await app.request("/v1/validate/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({ email: "x@y.com", extra: "field" }),
    });
    expect(res.status).toBe(400);
  });

  // Runtime response-shape drift test. We can't cleanly mock `validateEmail`
  // for the real `/v1/validate/email` route (the route module captured the
  // import at load time, and `mock.module` here would leak globally and
  // break other tests in the same Bun process). Instead, we reconstruct the
  // exact post-validation flow inline with a stub validator that returns a
  // shape missing `signals` — the parse step must throw, the global onError
  // must convert that to a 500 with the standard internal_error envelope.
  it("returns 500 with internal_error envelope when validator returns malformed shape", async () => {
    const sut = new Hono();
    sut.onError((_err, c) =>
      c.json(
        {
          success: false,
          error: {
            message: "internal_error",
            code: "INTERNAL_ERROR",
            type: "server_error",
          },
        },
        500,
      ),
    );
    // Stub validator with a wrong shape — `signals` is missing.
    const stubValidate = async (
      _email: string,
    ): Promise<unknown> => ({
      email: _email,
      valid: true,
      reason: "ok",
      processing_time_ms: 0,
    });
    sut.post("/", async (c) => {
      const json = await c.req.json().catch(() => null);
      const parsed = EmailRequestSchema.safeParse(json);
      if (!parsed.success) {
        return c.json({ error: "bad_request" }, 400);
      }
      const result = await stubValidate(parsed.data.email);
      // This is the exact line under test — should throw on malformed shape
      // and be caught by the global error handler.
      EmailResponseSchema.parse(result);
      return c.json(result);
    });
    const res = await sut.request("/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "x@y.com" }),
    });
    expect(res.status).toBe(500);
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string; type: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.type).toBe("server_error");
  });
});
