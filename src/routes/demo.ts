import { Hono } from "hono";
import { z } from "zod";
import { runHandler } from "../lib/handler";
import { buildError } from "../lib/envelope";
import { validatePhoneRich } from "../validators/phone-rich";
import { validateEmailRich } from "../validators/email-rich";
import { validateIpRich } from "../validators/ip-rich";

/**
 * Public, unauthenticated demo surface for the marketing site's live widget.
 *
 * Reuses the exact validators and `runHandler` pipeline as the authed
 * `/api/v1/{phone,email,ip}` routes, so the demo response is genuinely real
 * (plan decision D5). `runHandler` resolves no org when there is no
 * Authorization header, so credit accounting is simply skipped — see the
 * `if (org && cost > 0)` guard in handler.ts.
 *
 * Deliberately scoped to phone / email / IP: pure format + metadata checks
 * with no paid feeds and no stored PII, so exposing them without a key is
 * safe. IP rate limiting is applied at the mount point in server.ts.
 */
export const demoRoute = new Hono();

const PhoneReq = z.object({ phone_number: z.string().min(1).max(32) }).strict();
const EmailReq = z.object({ email: z.string().min(1).max(254) }).strict();
const IpReq = z.object({ ip: z.string().min(1).max(64) }).strict();

demoRoute.post("/phone", (c) =>
  runHandler(c, {
    endpoint: "phone",
    requestSchema: PhoneReq,
    cacheKey: (p) => p.phone_number.toLowerCase().trim(),
    validate: (p) => validatePhoneRich(p.phone_number),
  }),
);

demoRoute.post("/email", (c) =>
  runHandler(c, {
    endpoint: "email",
    requestSchema: EmailReq,
    cacheKey: (p) => p.email.toLowerCase().trim(),
    validate: (p) => validateEmailRich(p.email),
  }),
);

demoRoute.post("/ip", (c) =>
  runHandler(c, {
    endpoint: "ip",
    requestSchema: IpReq,
    cacheKey: (p) => p.ip.toLowerCase().trim(),
    validate: (p) => validateIpRich(p.ip),
  }),
);

// Unknown /api/v1/demo/* path — keep the error envelope consistent with the
// rest of the API surface.
demoRoute.all("/*", (c) =>
  c.json(buildError("NOT_FOUND", "Demo endpoint not found", "api_error"), 404),
);
