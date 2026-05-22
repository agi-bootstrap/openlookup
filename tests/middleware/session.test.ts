import { describe, test, expect, beforeEach } from "bun:test";
import { Hono } from "hono";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { sessionMiddleware, requireSession } from "../../src/middleware/session";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";
import { createSession } from "../../src/lib/sessions";
import { afterAll } from "bun:test";

function freshDb(): Database {
  __resetMigrationsForTests();
  __resetSchemaForTests();
  const db = new Database(":memory:");
  db.run("CREATE TABLE api_keys (key TEXT PRIMARY KEY, label TEXT, created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)");
  registerSchema();
  runMigrations(db);
  setDbForTests(db);
  db.run("INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@b.co', 'x', 0)");
  db.run("INSERT INTO orgs (org_id, plan, credits_included, credits_remaining, cycle_anchor) VALUES ('o1', 'starter', 100, 100, 0)");
  db.run("INSERT INTO user_orgs (user_id, org_id, role) VALUES ('u1', 'o1', 'owner')");
  return db;
}

describe("session middleware", () => {
  beforeEach(() => freshDb());
  afterAll(() => resetDbForTests());

  test("attaches user when valid cookie present", async () => {
    const sid = createSession("u1");
    const app = new Hono();
    app.use("*", sessionMiddleware);
    app.get("/me", (c) => c.json({ user: c.get("user"), org: c.get("org") }));
    const res = await app.request("/me", { headers: { cookie: `openlookup_session=${sid}` } });
    const body = await res.json();
    expect(body.user.id).toBe("u1");
    expect(body.org.org_id).toBe("o1");
  });

  test("requireSession returns 401 when no cookie", async () => {
    const app = new Hono();
    app.use("*", sessionMiddleware);
    app.use("*", requireSession);
    app.get("/protected", (c) => c.json({ ok: true }));
    const res = await app.request("/protected");
    expect(res.status).toBe(401);
  });
});
