import { Hono } from "hono";
import { PhoneRequestSchema, PhoneResponseSchema } from "../schemas/phone";
import { validatePhone } from "../validators/phone";

export const phoneRoute = new Hono();

phoneRoute.post("/", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = PhoneRequestSchema.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "bad_request", message: "Missing or invalid 'phone' field" }, 400);
  }
  const result = validatePhone(parsed.data.phone);
  // Runtime guarantee that our validator returns the documented shape.
  // A drift bug here (renamed field, wrong type) surfaces as a 500 via the
  // global app.onError handler instead of a silent client-side break.
  PhoneResponseSchema.parse(result);
  return c.json(result);
});
