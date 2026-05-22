import type { Database } from "bun:sqlite";

type MigrationFn = (db: Database) => void;
interface Migration { version: number; name: string; fn: MigrationFn }

const registry: Migration[] = [];

export function registerMigration(version: number, name: string, fn: MigrationFn): void {
  if (registry.some((m) => m.version === version)) {
    throw new Error(`duplicate migration version ${version}`);
  }
  registry.push({ version, name, fn });
}

export function runMigrations(db: Database): void {
  db.run(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at INTEGER NOT NULL
  )`);
  const applied = new Set(
    (db.query("SELECT version FROM schema_migrations").all() as { version: number }[]).map((r) => r.version),
  );
  const ordered = [...registry].sort((a, b) => a.version - b.version);
  const tx = db.transaction(() => {
    for (const m of ordered) {
      if (applied.has(m.version)) continue;
      m.fn(db);
      db.run("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)", [
        m.version,
        m.name,
        Date.now(),
      ]);
    }
  });
  tx();
}

export function __resetMigrationsForTests(): void {
  registry.length = 0;
}
