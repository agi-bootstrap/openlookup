import type { MiddlewareHandler } from "hono";
import { logRequest } from "../lib/request-log";

export const requestLogMiddleware: MiddlewareHandler = async (c, next) => {
  const start = performance.now();
  await next();
  const keyHash = (c.get("keyHash") as string | undefined) ?? null;
  const orgRow = (c.get("org") as { org_id: string } | undefined) ?? null;
  const orgId = orgRow?.org_id ?? "anon";
  const endpoint = new URL(c.req.url).pathname;
  const duration = Math.round(performance.now() - start);
  // Fire-and-forget; never delay the response on logging.
  queueMicrotask(() => {
    try {
      logRequest({
        orgId,
        keyHash,
        endpoint,
        status: c.res.status,
        cost: c.res.status >= 200 && c.res.status < 300 ? 1 : 0,
        durationMs: duration,
      });
    } catch { /* swallow */ }
  });
};
