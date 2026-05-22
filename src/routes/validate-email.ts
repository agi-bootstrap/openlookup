import { Hono } from "hono";
import { EmailRequestSchema, EmailResponseSchema } from "../schemas/email";
import { validateEmail } from "../validators/email";

export const emailRoute = new Hono();

emailRoute.post("/", async (c) => {
  const json = await c.req.json().catch(() => null);
  const parsed = EmailRequestSchema.safeParse(json);
  if (!parsed.success) {
    return c.json({ error: "bad_request", message: "Missing or invalid 'email' field" }, 400);
  }
  const result = await validateEmail(parsed.data.email);
  // Runtime guarantee that our validator returns the documented shape.
  // A drift bug here (renamed field, wrong type) surfaces as a 500 via the
  // global app.onError handler instead of a silent client-side break.
  EmailResponseSchema.parse(result);
  return c.json(result);
});
