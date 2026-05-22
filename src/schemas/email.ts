import { z } from "zod";

// RFC 5321 caps email length at 254 chars; below 3 can never be valid (a@b is min).
export const EmailRequestSchema = z
  .object({
    email: z.string().min(3).max(254),
  })
  .strict();

export const EmailResponseSchema = z.object({
  email: z.string(),
  valid: z.boolean(),
  reason: z.enum(["syntax", "no_mx", "disposable", "ok"]).optional(),
  signals: z.object({
    syntax_ok: z.boolean(),
    has_mx: z.boolean(),
    disposable: z.boolean(),
  }),
  processing_time_ms: z.number(),
});

export type EmailResponse = z.infer<typeof EmailResponseSchema>;
