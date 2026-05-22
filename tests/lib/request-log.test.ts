import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { logRequest, queryRequests } from "../../src/lib/request-log";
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

describe("request-log", () => {
  test("writes and queries by org", () => {
    logRequest({ orgId: "o1", keyHash: "kh1", endpoint: "/api/v1/phone", status: 200, cost: 1, durationMs: 42 });
    logRequest({ orgId: "o1", keyHash: "kh1", endpoint: "/api/v1/email", status: 400, cost: 0, durationMs: 5 });
    logRequest({ orgId: "o2", keyHash: "kh2", endpoint: "/api/v1/ip", status: 200, cost: 1, durationMs: 7 });
    const rows = queryRequests({ orgId: "o1", limit: 10 });
    expect(rows).toHaveLength(2);
    expect(rows[0].endpoint).toBe("/api/v1/email"); // newest first
  });

  test("filter by endpoint", () => {
    logRequest({ orgId: "o1", keyHash: null, endpoint: "/api/v1/phone", status: 200, cost: 1, durationMs: 10 });
    logRequest({ orgId: "o1", keyHash: null, endpoint: "/api/v1/email", status: 200, cost: 1, durationMs: 10 });
    const rows = queryRequests({ orgId: "o1", endpoint: "/api/v1/phone" });
    expect(rows).toHaveLength(1);
  });
});
