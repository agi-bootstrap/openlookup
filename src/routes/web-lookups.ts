import { Hono } from "hono";
import { z } from "zod";
import { queryRequests, countRequestsToday } from "../lib/request-log";

const Q = z.object({
  endpoint: z.string().max(128).optional(),
  status: z.coerce.number().int().optional(),
  since: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
}).strict();

export const webLookupsRoute = new Hono();

webLookupsRoute.get("/", (c) => {
  const org = c.get("org") as { org_id: string } | undefined;
  if (!org) return c.json({ success: true, data: { requests: [], total_today: 0 } });
  const parsed = Q.safeParse(Object.fromEntries(new URL(c.req.url).searchParams));
  if (!parsed.success) {
    return c.json({ success: false, error: { message: "invalid query", code: "VALIDATION_FAILED", type: "api_error" } }, 400);
  }
  const rows = queryRequests({ orgId: org.org_id, ...parsed.data });
  return c.json({ success: true, data: { requests: rows, total_today: countRequestsToday(org.org_id) } });
});
