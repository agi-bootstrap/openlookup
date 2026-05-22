import { Database } from "bun:sqlite";
import { mkdirSync, chmodSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "../config";
import { registerSchema } from "./schema";
import { runMigrations } from "./migrations";

/**
 * Resolve the database path.
 *
 * Prefers a live `process.env.DB_PATH` read so test files that set the env
 * after the config module has already snapshotted it (Bun batches test files
 * into one process, but evaluates imports lazily per file) still see their
 * value honored. Falls back to `config.dbPath` — the validated, default-aware
 * projection from src/config.ts — when env is unset.
 *
 * `:memory:` flows through unchanged so the in-memory test fast-path keeps
 * working.
 */
export function resolveDbPath(): string {
  return process.env.DB_PATH ?? config.dbPath;
}

let db: Database | null = null;
let activePath: string | null = null;

// Test-only: injected via __setDbForTests; bypasses singleton logic entirely.
let testOverride: Database | null = null;

/** FOR TESTS ONLY — swap the singleton DB with an in-memory instance. */
export function __setDbForTests(d: Database | null): void {
  testOverride = d;
}

export function getDb(): Database {
  if (testOverride) return testOverride;
  if (db) return db;

  const dbPath = resolveDbPath();
  activePath = dbPath;

  // Ensure parent directory exists (skip for :memory:)
  if (dbPath !== ":memory:") {
    const dir = dirname(dbPath);
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  db = new Database(dbPath);

  // Pragmas before any schema work
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA busy_timeout = 5000");
  db.run("PRAGMA secure_delete = ON");
  db.run("PRAGMA foreign_keys = ON");

  // Legacy api_keys table — kept inline so the augmenting migration v2 has
  // a table to ALTER. The first-run schema migration v1 creates the rest.
  db.run(`
    CREATE TABLE IF NOT EXISTS api_keys (
      key TEXT PRIMARY KEY,
      label TEXT,
      created_at INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0
    )
  `);

  // Versioned schema migrations. Idempotent — safe to call on every open.
  registerSchema();
  runMigrations(db);

  // Tighten file permissions (owner read/write only)
  if (dbPath !== ":memory:") {
    try {
      chmodSync(dbPath, 0o600);
    } catch (e) {
      // Some filesystems (e.g., NTFS shares) don't honor chmod — log a warning
      console.warn(`[db] chmod 0600 on ${dbPath} failed:`, (e as Error).message);
    }
  }

  return db;
}

/**
 * Path the singleton was opened against, or null if `getDb()` hasn't been
 * called yet. Useful for diagnostics and tests.
 */
export function getActiveDbPath(): string | null {
  return activePath;
}
