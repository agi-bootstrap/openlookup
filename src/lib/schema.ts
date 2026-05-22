import { registerMigration } from "./migrations";

let registered = false;

export function registerSchema(): void {
  if (registered) return;
  registered = true;

  registerMigration(1, "core_tables", (db) => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`);
    db.run("CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)");
    db.run(`CREATE TABLE IF NOT EXISTS orgs (
      org_id TEXT PRIMARY KEY,
      plan TEXT NOT NULL,
      credits_included INTEGER NOT NULL,
      credits_remaining INTEGER NOT NULL,
      cycle_anchor INTEGER NOT NULL
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS keys_orgs (
      key_hash TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES orgs(org_id) ON DELETE CASCADE
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS user_orgs (
      user_id TEXT NOT NULL,
      org_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      PRIMARY KEY (user_id, org_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (org_id) REFERENCES orgs(org_id) ON DELETE CASCADE
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS request_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      org_id TEXT NOT NULL,
      key_hash TEXT,
      endpoint TEXT NOT NULL,
      status INTEGER NOT NULL,
      cost INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL,
      ts INTEGER NOT NULL,
      input_summary TEXT
    )`);
    db.run("CREATE INDEX IF NOT EXISTS request_log_org_ts ON request_log(org_id, ts DESC)");
  });

  registerMigration(2, "api_keys_augment", (db) => {
    const cols = (db.query("PRAGMA table_info(api_keys)").all() as { name: string }[]).map((c) => c.name);
    if (!cols.includes("org_id")) db.run("ALTER TABLE api_keys ADD COLUMN org_id TEXT");
    if (!cols.includes("last_used_at")) db.run("ALTER TABLE api_keys ADD COLUMN last_used_at INTEGER");
    if (!cols.includes("request_count")) db.run("ALTER TABLE api_keys ADD COLUMN request_count INTEGER NOT NULL DEFAULT 0");
    if (!cols.includes("prefix_hint")) db.run("ALTER TABLE api_keys ADD COLUMN prefix_hint TEXT");
  });
}

export function __resetSchemaForTests(): void {
  registered = false;
}
