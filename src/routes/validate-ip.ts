import { Hono } from "hono";
import { IpRequestSchema, IpResponseSchema } from "../schemas/ip";
import { validateIp } from "../validators/ip";

export const ipRoute = new Hono();

ipRoute.post("/", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = IpRequestSchema.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "bad_request", message: "Missing or invalid 'ip' field" }, 400);
  }
  const result = await validateIp(parsed.data.ip);
  // Runtime guarantee that our validator returns the documented shape.
  // A drift bug here (renamed field, wrong type) surfaces as a 500 via the
  // global app.onError handler instead of a silent client-side break.
  IpResponseSchema.parse(result);
  return c.json(result);
});
