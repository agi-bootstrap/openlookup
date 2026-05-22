import { describe, test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";

describe("schema v1", () => {
  test("creates users, sessions, user_orgs, request_log + augments api_keys", () => {
    __resetMigrationsForTests();
    __resetSchemaForTests();
    const db = new Database(":memory:");
    db.run("CREATE TABLE api_keys (key TEXT PRIMARY KEY, label TEXT, created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)");
    registerSchema();
    runMigrations(db);
    const tables = (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[])
      .map((r) => r.name);
    expect(tables).toEqual(expect.arrayContaining(["users", "sessions", "user_orgs", "request_log", "orgs", "keys_orgs"]));
    const apiKeyCols = (db.query("PRAGMA table_info(api_keys)").all() as { name: string }[]).map((c) => c.name);
    expect(apiKeyCols).toEqual(expect.arrayContaining(["org_id", "last_used_at", "request_count", "prefix_hint"]));
  });
});
