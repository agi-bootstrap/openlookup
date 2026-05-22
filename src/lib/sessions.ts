import { randomBytes } from "node:crypto";
import { getDb } from "./db";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface SessionUser { id: string; email: string }

export function createSession(userId: string, expiresAt = Date.now() + SESSION_TTL_MS): string {
  const id = randomBytes(32).toString("hex");
  getDb().run("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)", [id, userId, expiresAt]);
  return id;
}

export function getSessionUser(id: string): SessionUser | null {
  if (!id || typeof id !== "string") return null;
  const row = getDb()
    .query(
      `SELECT u.id AS id, u.email AS email FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > ?`,
    )
    .get(id, Date.now()) as { id: string; email: string } | undefined;
  return row ?? null;
}

export function revokeSession(id: string): void {
  getDb().run("DELETE FROM sessions WHERE id = ?", [id]);
}

export function reapExpiredSessions(): number {
  const r = getDb().run("DELETE FROM sessions WHERE expires_at <= ?", [Date.now()]);
  return r.changes ?? 0;
}
