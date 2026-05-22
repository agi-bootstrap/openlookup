import { describe, test, expect, beforeEach, afterAll } from "bun:test";
import { Database } from "bun:sqlite";
import { setDbForTests, resetDbForTests } from "../_setup";
import { app } from "../../src/server";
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

describe("server /web mount", () => {
  test("POST /web/signup is reachable through the real app", async () => {
    const res = await app.request("/web/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.co", password: "hunter22" }),
    });
    expect(res.status).toBe(200);
  });
});
