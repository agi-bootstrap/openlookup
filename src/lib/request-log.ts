import { getDb } from "./db";

export interface LogInput {
  orgId: string;
  keyHash: string | null;
  endpoint: string;
  status: number;
  cost: number;
  durationMs: number;
  inputSummary?: string | null;
}

export function logRequest(i: LogInput): void {
  getDb().run(
    "INSERT INTO request_log (org_id, key_hash, endpoint, status, cost, duration_ms, ts, input_summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [i.orgId, i.keyHash, i.endpoint, i.status, i.cost, i.durationMs, Date.now(), i.inputSummary ?? null],
  );
}

export interface QueryInput {
  orgId: string;
  endpoint?: string;
  status?: number;
  since?: number;
  limit?: number;
  offset?: number;
}

export interface LogRow {
  id: number;
  org_id: string;
  key_hash: string | null;
  endpoint: string;
  status: number;
  cost: number;
  duration_ms: number;
  ts: number;
  input_summary: string | null;
}

export function queryRequests(q: QueryInput): LogRow[] {
  const where: string[] = ["org_id = ?"];
  const params: unknown[] = [q.orgId];
  if (q.endpoint) { where.push("endpoint = ?"); params.push(q.endpoint); }
  if (q.status !== undefined) { where.push("status = ?"); params.push(q.status); }
  if (q.since !== undefined) { where.push("ts >= ?"); params.push(q.since); }
  const limit = Math.min(Math.max(q.limit ?? 50, 1), 500);
  const offset = Math.max(q.offset ?? 0, 0);
  return getDb()
    .query(`SELECT * FROM request_log WHERE ${where.join(" AND ")} ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as LogRow[];
}

export function countRequestsToday(orgId: string): number {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const row = getDb().query("SELECT COUNT(*) AS n FROM request_log WHERE org_id = ? AND ts >= ?").get(orgId, startOfDay.getTime()) as { n: number };
  return row.n;
}
