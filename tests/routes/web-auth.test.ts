import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { Hono } from "hono";
import { webAuthRoute } from "../../src/routes/web-auth";
import { sessionMiddleware } from "../../src/middleware/session";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";

function app() {
  const a = new Hono();
  a.use("*", sessionMiddleware);
  a.route("/web", webAuthRoute);
  return a;
}

beforeEach(() => {
  __resetMigrationsForTests();
  __resetSchemaForTests();
  const db = new Database(":memory:");
  db.run("CREATE TABLE api_keys (key TEXT PRIMARY KEY, label TEXT, created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)");
  registerSchema();
  runMigrations(db);
  setDbForTests(db);
});

afterAll(() => resetDbForTests());

describe("/web/signup", () => {
  test("creates user + org + session cookie", async () => {
    const res = await app().request("/web/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.co", password: "hunter22" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.user.email).toBe("a@b.co");
    expect(res.headers.get("set-cookie")).toMatch(/openlookup_session=/);
  });

  test("rejects short password", async () => {
    const res = await app().request("/web/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.co", password: "short" }),
    });
    expect(res.status).toBe(400);
  });

  test("rejects duplicate email", async () => {
    const body = JSON.stringify({ email: "a@b.co", password: "hunter22" });
    await app().request("/web/signup", { method: "POST", body, headers: { "content-type": "application/json" } });
    const res = await app().request("/web/signup", { method: "POST", body, headers: { "content-type": "application/json" } });
    expect(res.status).toBe(409);
  });
});

describe("/web/login + /web/logout + /web/me", () => {
  test("login → me → logout flow", async () => {
    const a = app();
    await a.request("/web/signup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "x@example.com", password: "hunter22" }),
    });
    const loginRes = await a.request("/web/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "x@example.com", password: "hunter22" }),
    });
    expect(loginRes.status).toBe(200);
    const sid = (loginRes.headers.get("set-cookie") ?? "").match(/openlookup_session=([^;]+)/)?.[1];
    expect(sid).toBeTruthy();

    const meRes = await a.request("/web/me", { headers: { cookie: `openlookup_session=${sid}` } });
    expect(meRes.status).toBe(200);
    const me = await meRes.json();
    expect(me.data.user.email).toBe("x@example.com");

    const outRes = await a.request("/web/logout", { method: "POST", headers: { cookie: `openlookup_session=${sid}` } });
    expect(outRes.status).toBe(200);

    const meAfter = await a.request("/web/me", { headers: { cookie: `openlookup_session=${sid}` } });
    expect(meAfter.status).toBe(401);
  });

  test("login with wrong password returns 401", async () => {
    const a = app();
    await a.request("/web/signup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "x@example.com", password: "hunter22" }),
    });
    const res = await a.request("/web/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "x@example.com", password: "wrong-password" }),
    });
    expect(res.status).toBe(401);
  });
});
