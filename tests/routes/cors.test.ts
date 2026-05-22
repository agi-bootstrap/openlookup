import { describe, it, expect, beforeAll } from "bun:test";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";

// We can't easily re-init the production `app` with different ALLOWED_ORIGINS
// in-process (the module reads the env at import). So we mirror the production
// CORS configuration in a sibling app for behavioural verification, and use
// the real `app` only for smoke-testing Cache-Control and secure headers.

const TEST_KEY = `lk_${"e".repeat(48)}`;

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE key = ?", [hashApiKey(TEST_KEY)]);
  db.run(
    "INSERT INTO api_keys (key, label, created_at) VALUES (?, 'cors-test', ?)",
    [hashApiKey(TEST_KEY), Date.now()],
  );
});

function buildAppWithAllowedOrigins(origins: string[]): Hono {
  const app = new Hono();
  app.use("*", secureHeaders());
  const v1 = new Hono();
  v1.use(
    "/*",
    cors({
      origin: (origin) => {
        if (!origin) return null;
        if (origins.length === 0) return null;
        return origins.includes(origin) ? origin : null;
      },
      allowMethods: ["POST", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
      maxAge: 600,
    }),
  );
  v1.use("/validate/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  v1.post("/validate/email", (c) => c.json({ ok: true }));
  app.route("/v1", v1);
  return app;
}

describe("CORS allowlist", () => {
  it("returns Access-Control-Allow-Origin for an allowed origin (preflight)", async () => {
    const app = buildAppWithAllowedOrigins(["https://app.example.com"]);
    const res = await app.request("/v1/validate/email", {
      method: "OPTIONS",
      headers: {
        Origin: "https://app.example.com",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Authorization,Content-Type",
      },
    });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://app.example.com");
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("POST");
  });

  it("does not allow a disallowed origin (preflight)", async () => {
    const app = buildAppWithAllowedOrigins(["https://app.example.com"]);
    const res = await app.request("/v1/validate/email", {
      method: "OPTIONS",
      headers: {
        Origin: "https://evil.example.com",
        "Access-Control-Request-Method": "POST",
      },
    });
    // Hono's cors returns null origin handler => no Allow-Origin header (or empty).
    const allow = res.headers.get("Access-Control-Allow-Origin");
    expect(allow === null || allow === "" || allow === "null").toBe(true);
  });

  it("denies all cross-origin browser requests when ALLOWED_ORIGINS is empty", async () => {
    const app = buildAppWithAllowedOrigins([]);
    const res = await app.request("/v1/validate/email", {
      method: "OPTIONS",
      headers: {
        Origin: "https://app.example.com",
        "Access-Control-Request-Method": "POST",
      },
    });
    const allow = res.headers.get("Access-Control-Allow-Origin");
    expect(allow === null || allow === "" || allow === "null").toBe(true);
  });
});

describe("Cache-Control and secure headers on the live app", () => {
  it("sets Cache-Control: no-store on /v1/validate/email responses", async () => {
    // Lazy-load to avoid early app instantiation racing with the CORS app.
    const { app } = await import("../../src/server");
    const res = await app.request("/v1/validate/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TEST_KEY}`,
      },
      body: JSON.stringify({ email: "test@gmail.com" }),
    });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("applies secureHeaders globally (X-Content-Type-Options on /health)", async () => {
    const { app } = await import("../../src/server");
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
