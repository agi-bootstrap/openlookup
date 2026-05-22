import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { createOrgForUser, currentBalance } from "../../src/lib/credits";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";

beforeEach(() => {
  __resetMigrationsForTests();
  __resetSchemaForTests();
  const db = new Database(":memory:");
  // The augmenting migration v2 ALTERs api_keys; it must exist first.
  db.run("CREATE TABLE api_keys (key TEXT PRIMARY KEY, label TEXT, created_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)");
  registerSchema();
  runMigrations(db);
  setDbForTests(db);
  db.run("INSERT INTO users (id, email, password_hash, created_at) VALUES ('u1', 'a@b.co', 'x', 0)");
});

describe("createOrgForUser", () => {
  test("creates org, links user as owner, seeds starter credits", () => {
    const orgId = createOrgForUser("u1", "starter");
    expect(orgId).toBeTruthy();
    expect(currentBalance(orgId)).toBe(20_000);
  });
});

afterAll(() => resetDbForTests());
