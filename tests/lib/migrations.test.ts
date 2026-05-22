import { describe, test, expect, beforeEach } from "bun:test";
import { Database } from "bun:sqlite";
import { runMigrations, registerMigration, __resetMigrationsForTests } from "../../src/lib/migrations";

describe("migrations", () => {
  let db: Database;
  beforeEach(() => {
    __resetMigrationsForTests();
    db = new Database(":memory:");
  });

  test("creates schema_migrations table on first run", () => {
    runMigrations(db);
    const row = db.query("SELECT name FROM sqlite_master WHERE type='table' AND name='schema_migrations'").get();
    expect(row).toBeTruthy();
  });

  test("runs registered migrations in order and records them", () => {
    registerMigration(1, "create_widgets", (d) => d.run("CREATE TABLE widgets(id INTEGER)"));
    registerMigration(2, "add_widget_label", (d) => d.run("ALTER TABLE widgets ADD COLUMN label TEXT"));
    runMigrations(db);
    const applied = db.query("SELECT version FROM schema_migrations ORDER BY version").all() as { version: number }[];
    expect(applied.map((r) => r.version)).toEqual([1, 2]);
    const cols = db.query("PRAGMA table_info(widgets)").all() as { name: string }[];
    expect(cols.map((c) => c.name)).toContain("label");
  });

  test("is idempotent across re-runs", () => {
    registerMigration(1, "noop", (d) => d.run("CREATE TABLE t(id INTEGER)"));
    runMigrations(db);
    runMigrations(db);
    const count = db.query("SELECT COUNT(*) AS n FROM schema_migrations").get() as { n: number };
    expect(count.n).toBe(1);
  });
});
