import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { Hono } from "hono";
import { sessionMiddleware, requireSession } from "../../src/middleware/session";
import { webAuthRoute } from "../../src/routes/web-auth";
import { webKeysRoute } from "../../src/routes/web-keys";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";

function app() {
  const a = new Hono();
  a.use("*", sessionMiddleware);
  a.route("/web", webAuthRoute);
  const k = new Hono();
  k.use("*", requireSession);
  k.route("/", webKeysRoute);
  a.route("/web/api-keys", k);
  return a;
}

async function signupAndGetCookie(a: ReturnType<typeof app>): Promise<string> {
  const res = await a.request("/web/signup", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "a@b.co", password: "hunter22" }),
  });
  return (res.headers.get("set-cookie") ?? "").match(/openlookup_session=([^;]+)/)?.[1] ?? "";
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

describe("/web/api-keys", () => {
  test("requires session", async () => {
    const res = await app().request("/web/api-keys");
    expect(res.status).toBe(401);
  });

  test("create returns plaintext key ONCE, list shows masked", async () => {
    const a = app();
    const sid = await signupAndGetCookie(a);
    const createRes = await a.request("/web/api-keys", {
      method: "POST",
      headers: { cookie: `openlookup_session=${sid}`, "content-type": "application/json" },
      body: JSON.stringify({ label: "dev" }),
    });
    expect(createRes.status).toBe(200);
    const created = await createRes.json();
    expect(created.data.plaintext).toMatch(/^lk_[0-9a-f]{48}$/);
    expect(created.data.prefix_hint).toMatch(/^lk_[0-9a-f]{6}$/);

    const listRes = await a.request("/web/api-keys", { headers: { cookie: `openlookup_session=${sid}` } });
    const listed = await listRes.json();
    expect(listed.data.keys).toHaveLength(1);
    expect(listed.data.keys[0].label).toBe("dev");
    expect(listed.data.keys[0]).not.toHaveProperty("plaintext");
    expect(listed.data.keys[0].prefix_hint).toMatch(/^lk_[0-9a-f]{6}$/);
  });

  test("revoke marks revoked = 1 (still listed by default)", async () => {
    const a = app();
    const sid = await signupAndGetCookie(a);
    const createRes = await a.request("/web/api-keys", {
      method: "POST",
      headers: { cookie: `openlookup_session=${sid}`, "content-type": "application/json" },
      body: JSON.stringify({ label: "dev" }),
    });
    const { data } = await createRes.json();
    const id = data.id;
    const delRes = await a.request(`/web/api-keys/${id}`, {
      method: "DELETE",
      headers: { cookie: `openlookup_session=${sid}` },
    });
    expect(delRes.status).toBe(200);
    const listRes = await a.request("/web/api-keys", { headers: { cookie: `openlookup_session=${sid}` } });
    const listed = await listRes.json();
    expect(listed.data.keys[0].revoked).toBe(true);
  });
});
