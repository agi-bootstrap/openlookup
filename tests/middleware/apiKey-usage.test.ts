import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { hashApiKey, recordKeyUsage } from "../../src/middleware/apiKey";
import { getDb } from "../../src/lib/db";
import { registerSchema, __resetSchemaForTests } from "../../src/lib/schema";
import { runMigrations, __resetMigrationsForTests } from "../../src/lib/migrations";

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

describe("recordKeyUsage", () => {
  test("increments request_count and sets last_used_at", () => {
    const plaintext = "lk_" + "a".repeat(48);
    const hash = hashApiKey(plaintext);
    const db = getDb();
    db.run("INSERT INTO api_keys (key, label, created_at, revoked, request_count) VALUES (?, 'dev', 0, 0, 0)", [hash]);
    recordKeyUsage(hash);
    const row = db.query("SELECT request_count, last_used_at FROM api_keys WHERE key = ?").get(hash) as { request_count: number; last_used_at: number };
    expect(row.request_count).toBe(1);
    expect(row.last_used_at).toBeGreaterThan(0);
  });

  test("two calls increment to 2", () => {
    const hash = hashApiKey("lk_" + "b".repeat(48));
    const db = getDb();
    db.run("INSERT INTO api_keys (key, label, created_at, revoked, request_count) VALUES (?, 'dev', 0, 0, 0)", [hash]);
    recordKeyUsage(hash);
    recordKeyUsage(hash);
    const row = db.query("SELECT request_count FROM api_keys WHERE key = ?").get(hash) as { request_count: number };
    expect(row.request_count).toBe(2);
  });

  test("unknown key hash is a safe no-op (no throw)", () => {
    expect(() => recordKeyUsage("deadbeef")).not.toThrow();
  });
});
