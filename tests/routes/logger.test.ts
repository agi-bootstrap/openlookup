import { describe, it, expect, beforeAll, afterEach } from "bun:test";
import { app } from "../../src/server";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";

// Plain key — used to drive an authed request through the logger, ensuring
// the Authorization header value never appears in the log output. The hash
// of the plaintext is inserted into the api_keys table by beforeAll.
const LOG_TEST_KEY = `lk_${"8".repeat(48)}`;

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE key = ?", [hashApiKey(LOG_TEST_KEY)]);
  db.run(
    "INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)",
    [hashApiKey(LOG_TEST_KEY), "logger-test", Date.now()],
  );
});

// Capture console.log lines for the duration of a test, then restore.
function captureConsole(): { logs: string[]; restore: () => void } {
  const logs: string[] = [];
  const origLog = console.log;
  console.log = (...args: unknown[]) => {
    logs.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  };
  return {
    logs,
    restore: () => {
      console.log = origLog;
    },
  };
}

afterEach(() => {
  // No-op safeguard; tests restore explicitly. This is defensive in case a
  // test throws between capture and restore — the next test would then
  // overwrite console.log when it captures again, so we're safe either way.
});

describe("hono/logger middleware", () => {
  it("emits a [http] log line per request", async () => {
    const cap = captureConsole();
    try {
      const res = await app.request("/health");
      expect(res.status).toBe(200);
    } finally {
      cap.restore();
    }
    // Logger emits two lines per request: incoming (<--) and outgoing (-->).
    const httpLines = cap.logs.filter((l) => l.startsWith("[http]"));
    expect(httpLines.length).toBeGreaterThanOrEqual(2);
    expect(httpLines.some((l) => l.includes("GET") && l.includes("/health"))).toBe(true);
  });

  it("does not log the Authorization header value", async () => {
    const cap = captureConsole();
    try {
      await app.request("/v1/validate/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LOG_TEST_KEY}`,
        },
        body: JSON.stringify({ email: "test@gmail.com" }),
      });
    } finally {
      cap.restore();
    }
    // Sanity check: at least one [http] line was logged for this request.
    const httpLines = cap.logs.filter((l) => l.startsWith("[http]"));
    expect(httpLines.length).toBeGreaterThanOrEqual(2);
    // Critical assertion: the Bearer token must NEVER appear in the log output.
    // The token shape is "lk_" + 48 hex chars — we search for the plain token
    // body and for the literal "Bearer " prefix.
    for (const line of cap.logs) {
      expect(line).not.toContain(LOG_TEST_KEY);
      expect(line).not.toContain("Bearer ");
      expect(line).not.toContain("Authorization");
    }
  });

  it("logs the response status code in the outgoing line", async () => {
    const cap = captureConsole();
    try {
      // Unauthenticated request → 401. We assert the status code makes it
      // into the log line, which is the operational value of the middleware.
      await app.request("/v1/validate/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "test@gmail.com" }),
      });
    } finally {
      cap.restore();
    }
    const outgoing = cap.logs.find(
      (l) => l.startsWith("[http]") && l.includes("-->") && l.includes("/v1/validate/email"),
    );
    expect(outgoing).toBeDefined();
    expect(outgoing).toContain("401");
  });
});
