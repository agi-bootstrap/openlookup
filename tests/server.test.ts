process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { app } from "../src/server";

beforeAll(() => {
  // GET / now serves the Vite SPA shell. Ensure web/dist/index.html exists
  // so the assertion is deterministic even when the frontend wasn't built.
  mkdirSync("web/dist", { recursive: true });
  writeFileSync("web/dist/index.html", "<!doctype html><html><body>ok</body></html>");
});

describe("public routes", () => {
  it("GET / serves the SPA shell", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
  });

  it("GET /health returns 200 with {ok: true}", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });
});

describe("protected routes require auth", () => {
  it("POST /v1/validate/phone without Authorization returns 401", async () => {
    const res = await app.request("/v1/validate/phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "+14155552671" }),
    });
    expect(res.status).toBe(401);
  });

  it("POST /v1/validate/email without Authorization returns 401", async () => {
    const res = await app.request("/v1/validate/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@gmail.com" }),
    });
    expect(res.status).toBe(401);
  });

  it("POST /v1/validate/ip without Authorization returns 401", async () => {
    const res = await app.request("/v1/validate/ip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip: "8.8.8.8" }),
    });
    expect(res.status).toBe(401);
  });
});
