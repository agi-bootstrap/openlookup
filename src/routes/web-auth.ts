import { Hono } from "hono";
import { setCookie, deleteCookie, getCookie } from "hono/cookie";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getDb } from "../lib/db";
import { hashPassword, verifyPassword } from "../lib/password";
import { createSession, revokeSession, SESSION_TTL_MS } from "../lib/sessions";
import { createOrgForUser } from "../lib/credits";
import { requireSession, SESSION_COOKIE } from "../middleware/session";

const Creds = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
});

function setSessionCookie(c: { header: (k: string, v: string) => void }, sid: string): void {
  setCookie(c as never, SESSION_COOKIE, sid, {
    httpOnly: true,
    sameSite: "Lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

export const webAuthRoute = new Hono();

webAuthRoute.post("/signup", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = Creds.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: { message: "invalid payload", code: "VALIDATION_FAILED", type: "api_error" } }, 400);
  }
  const { email, password } = parsed.data;
  const db = getDb();
  const existing = db.query("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return c.json({ success: false, error: { message: "email taken", code: "DUPLICATE", type: "api_error" } }, 409);

  const id = randomUUID();
  db.run("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)", [
    id, email, await hashPassword(password), Date.now(),
  ]);
  createOrgForUser(id, "starter");
  const sid = createSession(id);
  setSessionCookie(c, sid);
  return c.json({ success: true, data: { user: { id, email } } });
});

webAuthRoute.post("/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = Creds.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: { message: "invalid payload", code: "VALIDATION_FAILED", type: "api_error" } }, 400);
  }
  const row = getDb().query("SELECT id, password_hash FROM users WHERE email = ?").get(parsed.data.email) as
    | { id: string; password_hash: string } | undefined;
  if (!row || !(await verifyPassword(parsed.data.password, row.password_hash))) {
    return c.json({ success: false, error: { message: "invalid credentials", code: "UNAUTHORIZED", type: "authentication_error" } }, 401);
  }
  const sid = createSession(row.id);
  setSessionCookie(c, sid);
  return c.json({ success: true, data: { user: { id: row.id, email: parsed.data.email } } });
});

webAuthRoute.post("/logout", (c) => {
  const sid = getCookie(c, SESSION_COOKIE) ?? "";
  if (sid) revokeSession(sid);
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ success: true });
});

webAuthRoute.get("/me", requireSession, (c) => {
  const user = c.get("user") as { id: string; email: string };
  const org = c.get("org") as { org_id: string; plan: string; credits_included: number; credits_remaining: number; cycle_anchor: number } | undefined;
  return c.json({ success: true, data: { user, org: org ?? null } });
});
