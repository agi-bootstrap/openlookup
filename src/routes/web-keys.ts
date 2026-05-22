import { Hono } from "hono";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { getDb } from "../lib/db";
import { hashApiKey, flushKeyCache } from "../middleware/apiKey";

const CreateReq = z.object({ label: z.string().min(1).max(64) }).strict();

interface KeyRow {
  key: string;
  label: string | null;
  created_at: number;
  revoked: number;
  org_id: string | null;
  last_used_at: number | null;
  request_count: number;
  prefix_hint: string | null;
}

function mintPlaintext(): string {
  return `lk_${randomBytes(24).toString("hex")}`;
}

export const webKeysRoute = new Hono();

webKeysRoute.get("/", (c) => {
  const org = c.get("org") as { org_id: string } | undefined;
  if (!org) return c.json({ success: true, data: { keys: [] } });
  const rows = getDb()
    .query("SELECT key, label, created_at, revoked, org_id, last_used_at, request_count, prefix_hint FROM api_keys WHERE org_id = ? ORDER BY created_at DESC")
    .all(org.org_id) as KeyRow[];
  return c.json({
    success: true,
    data: {
      keys: rows.map((r) => ({
        id: r.key,
        label: r.label,
        created_at: r.created_at,
        revoked: r.revoked === 1,
        last_used_at: r.last_used_at,
        request_count: r.request_count,
        prefix_hint: r.prefix_hint,
      })),
    },
  });
});

webKeysRoute.post("/", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = CreateReq.safeParse(body);
  if (!parsed.success) {
    return c.json({ success: false, error: { message: "invalid payload", code: "VALIDATION_FAILED", type: "api_error" } }, 400);
  }
  const org = c.get("org") as { org_id: string } | undefined;
  if (!org) return c.json({ success: false, error: { message: "no org for user", code: "NO_ORG", type: "api_error" } }, 400);

  const plaintext = mintPlaintext();
  const hash = hashApiKey(plaintext);
  const prefix = plaintext.slice(0, 9); // "lk_" + 6 hex
  getDb().run(
    "INSERT INTO api_keys (key, label, created_at, revoked, org_id, prefix_hint, request_count) VALUES (?, ?, ?, 0, ?, ?, 0)",
    [hash, parsed.data.label, Date.now(), org.org_id, prefix],
  );
  getDb().run("INSERT INTO keys_orgs (key_hash, org_id) VALUES (?, ?)", [hash, org.org_id]);
  return c.json({
    success: true,
    data: { id: hash, label: parsed.data.label, plaintext, prefix_hint: prefix },
  });
});

webKeysRoute.delete("/:id", (c) => {
  const id = c.req.param("id");
  const org = c.get("org") as { org_id: string } | undefined;
  if (!org) return c.json({ success: false, error: { message: "no org", code: "NO_ORG", type: "api_error" } }, 400);
  const result = getDb().run("UPDATE api_keys SET revoked = 1 WHERE key = ? AND org_id = ?", [id, org.org_id]);
  if ((result.changes ?? 0) === 0) {
    return c.json({ success: false, error: { message: "not found", code: "NOT_FOUND", type: "api_error" } }, 404);
  }
  flushKeyCache();
  return c.json({ success: true });
});
