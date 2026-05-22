import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import { hashApiKey } from "../middleware/apiKey";

/**
 * Credit ledger.
 *
 * Mirrors OpenLookup's universal credit model: every endpoint costs N credits
 * (default 1; success-based endpoints charge only on hit). Each org gets a
 * monthly allocation that resets on the cycle anchor. Cache hits cost 0.
 *
 * Schema:
 *   orgs(org_id PK, plan, credits_included, credits_remaining, cycle_anchor)
 *   keys_orgs(key_hash PK, org_id FK)
 *
 * `key_hash` here is the sha256 hex of the API-key plaintext, matching the
 * format already used by `api_keys.key` so the two tables share identity.
 *
 * Operations:
 *   - getOrgForKey(plaintext) -> org row | null
 *   - deduct(orgId, amount) -> { ok, remaining } (atomic via UPDATE WHERE >=)
 *   - currentBalance(orgId) -> remaining
 *   - linkKey(plaintext, orgId) -> writes the join row
 *   - createOrg(plan, included) -> id
 */

export interface OrgRow {
  org_id: string;
  plan: string;
  credits_included: number;
  credits_remaining: number;
  cycle_anchor: number;
}

let initialized = false;

function ensureSchema(): void {
  if (initialized) return;
  const db = getDb();
  db.run(`
    CREATE TABLE IF NOT EXISTS orgs (
      org_id TEXT PRIMARY KEY,
      plan TEXT NOT NULL,
      credits_included INTEGER NOT NULL,
      credits_remaining INTEGER NOT NULL,
      cycle_anchor INTEGER NOT NULL
    )
  `);
  db.run(`
    CREATE TABLE IF NOT EXISTS keys_orgs (
      key_hash TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      FOREIGN KEY (org_id) REFERENCES orgs(org_id)
    )
  `);
  initialized = true;
}

const PLAN_DEFAULTS: Record<string, number> = {
  starter: 20_000,
  growth: 85_000,
  professional: 250_000,
  enterprise: 1_000_000,
  trial: 100,
};

export function getOrgForKeyHash(keyHash: string): OrgRow | null {
  ensureSchema();
  const db = getDb();
  const row = db
    .query(
      `SELECT o.org_id, o.plan, o.credits_included, o.credits_remaining, o.cycle_anchor
       FROM orgs o
       JOIN keys_orgs k ON k.org_id = o.org_id
       WHERE k.key_hash = ?`,
    )
    .get(keyHash) as OrgRow | undefined;
  return row ?? null;
}

export function getOrgForKey(plaintext: string): OrgRow | null {
  return getOrgForKeyHash(hashApiKey(plaintext));
}

export interface DeductResult {
  ok: boolean;
  remaining: number;
}

/**
 * Atomically subtract `amount` from credits_remaining iff balance >= amount.
 * Returns ok=false (with current balance) on insufficient funds. amount=0 is
 * a no-op success.
 */
export function deduct(orgId: string, amount: number): DeductResult {
  ensureSchema();
  const db = getDb();
  if (amount <= 0) {
    const row = db
      .query("SELECT credits_remaining FROM orgs WHERE org_id = ?")
      .get(orgId) as { credits_remaining: number } | undefined;
    return { ok: true, remaining: row?.credits_remaining ?? 0 };
  }
  const r = db.run(
    "UPDATE orgs SET credits_remaining = credits_remaining - ? WHERE org_id = ? AND credits_remaining >= ?",
    [amount, orgId, amount],
  );
  if (r.changes === 0) {
    const row = db
      .query("SELECT credits_remaining FROM orgs WHERE org_id = ?")
      .get(orgId) as { credits_remaining: number } | undefined;
    return { ok: false, remaining: row?.credits_remaining ?? 0 };
  }
  const row = db
    .query("SELECT credits_remaining FROM orgs WHERE org_id = ?")
    .get(orgId) as { credits_remaining: number };
  return { ok: true, remaining: row.credits_remaining };
}

export function currentBalance(orgId: string): number {
  ensureSchema();
  const db = getDb();
  const row = db
    .query("SELECT credits_remaining FROM orgs WHERE org_id = ?")
    .get(orgId) as { credits_remaining: number } | undefined;
  return row?.credits_remaining ?? 0;
}

/**
 * Top up (refund or grant). Used to undo a deduct on cache-hit revert or to
 * grant trial credits at signup time.
 */
export function grant(orgId: string, amount: number): number {
  ensureSchema();
  const db = getDb();
  db.run("UPDATE orgs SET credits_remaining = credits_remaining + ? WHERE org_id = ?", [
    amount,
    orgId,
  ]);
  return currentBalance(orgId);
}

export function createOrg(
  plan: keyof typeof PLAN_DEFAULTS | string,
  included?: number,
): string {
  ensureSchema();
  const db = getDb();
  const orgId = `org_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
  const credits = included ?? PLAN_DEFAULTS[plan] ?? 100;
  db.run(
    "INSERT INTO orgs (org_id, plan, credits_included, credits_remaining, cycle_anchor) VALUES (?, ?, ?, ?, ?)",
    [orgId, plan, credits, credits, Date.now()],
  );
  return orgId;
}

export function linkKey(keyHash: string, orgId: string): void {
  ensureSchema();
  const db = getDb();
  db.run(
    "INSERT OR REPLACE INTO keys_orgs (key_hash, org_id) VALUES (?, ?)",
    [keyHash, orgId],
  );
}

export function getPlanDefault(plan: string): number {
  return PLAN_DEFAULTS[plan] ?? 100;
}

export function createOrgForUser(userId: string, plan: keyof typeof PLAN_DEFAULTS = "starter"): string {
  ensureSchema();
  const db = getDb();
  const orgId = randomUUID();
  const included = PLAN_DEFAULTS[plan];
  const tx = db.transaction(() => {
    db.run(
      "INSERT INTO orgs (org_id, plan, credits_included, credits_remaining, cycle_anchor) VALUES (?, ?, ?, ?, ?)",
      [orgId, plan, included, included, Date.now()],
    );
    db.run("INSERT INTO user_orgs (user_id, org_id, role) VALUES (?, ?, 'owner')", [userId, orgId]);
  });
  tx();
  return orgId;
}

export function getOrgsForUser(userId: string): OrgRow[] {
  ensureSchema();
  return getDb()
    .query(
      `SELECT o.* FROM orgs o
       JOIN user_orgs uo ON uo.org_id = o.org_id
       WHERE uo.user_id = ?`,
    )
    .all(userId) as OrgRow[];
}
