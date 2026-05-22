import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { createSession, getSessionUser, revokeSession, SESSION_TTL_MS } from "../../src/lib/sessions";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";

function freshDb(): Database {
  __resetMigrationsForTests();
  __resetSchemaForTests();
  const db = new Database(":memory:");
  // api_keys is a legacy table created inline inside getDb() (not by a migration).
  // Migration v2 tries to ALTER it, so we must create it before runMigrations().
  db.run("CREATE TABLE api_keys (key TEXT PRIMARY KEY, label TEXT, created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)");
  // The session helpers expect schema v1 to be applied. Apply manually since
  // we're using an in-memory DB outside getDb().
  registerSchema();
  runMigrations(db);
  setDbForTests(db);
  db.run("INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@b.co', 'x', 0)");
  return db;
}

describe("sessions", () => {
  beforeEach(() => freshDb());
  afterAll(() => resetDbForTests());

  test("createSession returns 32+ char id and stores it", () => {
    const id = createSession("u1");
    expect(id.length).toBeGreaterThanOrEqual(32);
    const user = getSessionUser(id);
    expect(user?.id).toBe("u1");
  });

  test("expired session returns null", () => {
    const id = createSession("u1", Date.now() - 1);
    expect(getSessionUser(id)).toBeNull();
  });

  test("revokeSession deletes it", () => {
    const id = createSession("u1");
    revokeSession(id);
    expect(getSessionUser(id)).toBeNull();
  });

  test("default TTL is 30 days", () => {
    expect(SESSION_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});
