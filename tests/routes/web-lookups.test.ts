import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { Hono } from "hono";
import { sessionMiddleware, requireSession } from "../../src/middleware/session";
import { webAuthRoute } from "../../src/routes/web-auth";
import { webLookupsRoute } from "../../src/routes/web-lookups";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";
import { logRequest } from "../../src/lib/request-log";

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

describe("/web/lookups", () => {
  test("returns the calling org's requests only", async () => {
    const a = new Hono();
    a.use("*", sessionMiddleware);
    a.route("/web", webAuthRoute);
    const lk = new Hono();
    lk.use("*", requireSession);
    lk.route("/", webLookupsRoute);
    a.route("/web/lookups", lk);

    const s = await a.request("/web/signup", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.co", password: "hunter22" }),
    });
    const sid = (s.headers.get("set-cookie") ?? "").match(/openlookup_session=([^;]+)/)?.[1] ?? "";
    const me = await (await a.request("/web/me", { headers: { cookie: `openlookup_session=${sid}` } })).json();
    const orgId = me.data.org.org_id;

    logRequest({ orgId, keyHash: null, endpoint: "/api/v1/phone", status: 200, cost: 1, durationMs: 5 });
    logRequest({ orgId: "other-org", keyHash: null, endpoint: "/api/v1/email", status: 200, cost: 1, durationMs: 5 });

    const res = await a.request("/web/lookups", { headers: { cookie: `openlookup_session=${sid}` } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.requests).toHaveLength(1);
    expect(body.data.requests[0].endpoint).toBe("/api/v1/phone");
  });

  test("requires a session (401 without cookie)", async () => {
    const a = new Hono();
    a.use("*", sessionMiddleware);
    const lk = new Hono();
    lk.use("*", requireSession);
    lk.route("/", webLookupsRoute);
    a.route("/web/lookups", lk);
    const res = await a.request("/web/lookups");
    expect(res.status).toBe(401);
  });
});
