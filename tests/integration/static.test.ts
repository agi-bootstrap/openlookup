import { describe, test, expect } from "bun:test";
import { writeFileSync, mkdirSync } from "node:fs";
import { app } from "../../src/server";

describe("static SPA serving", () => {
  test("serves index.html on GET / when web/dist/index.html exists", async () => {
    mkdirSync("web/dist", { recursive: true });
    writeFileSync("web/dist/index.html", "<!doctype html><html><body>ok</body></html>");
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
  });

  test("serves index.html on GET /dashboard (SPA fallback)", async () => {
    const res = await app.request("/dashboard", { headers: { accept: "text/html" } });
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/<html/);
  });

  test("does NOT swallow /api/v1/* or /web/*", async () => {
    const r1 = await app.request("/api/v1/phone", { method: "POST" });
    expect(r1.status).not.toBe(200); // 401 expected (no auth)
    const r2 = await app.request("/web/me");
    expect(r2.status).toBe(401);
  });
});
