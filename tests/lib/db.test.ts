import { describe, it, expect, beforeAll } from "bun:test";
import { existsSync } from "node:fs";

// Force in-memory DB before importing the module under test. Other test files
// in the same Bun process may have already imported db.ts and instantiated the
// singleton — but `resolveDbPath()` reads env at call time, so as long as we
// set DB_PATH before the first `getDb()` call (anywhere in the process), the
// singleton ends up backed by :memory:.
process.env.DB_PATH = ":memory:";

const { getDb, resolveDbPath, getActiveDbPath } = await import("../../src/lib/db");

describe("getDb", () => {
  beforeAll(() => {
    // Trigger singleton init so the rest of the assertions reflect a live DB.
    getDb();
  });

  it("resolveDbPath honors DB_PATH=:memory:", () => {
    expect(resolveDbPath()).toBe(":memory:");
  });

  it("did not create a DB file on disk for :memory:", () => {
    expect(existsSync(":memory:")).toBe(false);
  });

  it("returns a singleton (same instance on repeated calls)", () => {
    const a = getDb();
    const b = getDb();
    expect(a).toBe(b);
  });

  it("records the active path after init", () => {
    // The singleton may have been initialized by another test file in the
    // same Bun process; either way it must be a non-null string.
    expect(typeof getActiveDbPath()).toBe("string");
  });

  it("creates the api_keys table", () => {
    const db = getDb();
    const row = db
      .query("SELECT name FROM sqlite_master WHERE type='table' AND name='api_keys'")
      .get() as { name: string } | null;
    expect(row?.name).toBe("api_keys");
  });

  it("sets foreign_keys pragma ON", () => {
    const db = getDb();
    const row = db.query("PRAGMA foreign_keys").get() as { foreign_keys: number };
    expect(row.foreign_keys).toBe(1);
  });

  it("sets busy_timeout to 5000", () => {
    const db = getDb();
    const row = db.query("PRAGMA busy_timeout").get() as { timeout: number };
    expect(row.timeout).toBe(5000);
  });

  it("sets secure_delete ON", () => {
    const db = getDb();
    const row = db.query("PRAGMA secure_delete").get() as { secure_delete: number };
    expect(row.secure_delete).toBe(1);
  });

  // WAL is not supported for :memory: databases — SQLite silently keeps "memory"
  // journal mode. Just verify the pragma returns a non-empty string so we know
  // the call didn't throw. For on-disk DBs, this would be "wal".
  it("journal_mode pragma returns a valid value", () => {
    const db = getDb();
    const row = db.query("PRAGMA journal_mode").get() as { journal_mode: string };
    expect(typeof row.journal_mode).toBe("string");
    expect(row.journal_mode.length).toBeGreaterThan(0);
  });
});
