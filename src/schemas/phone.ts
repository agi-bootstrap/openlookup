import { z } from "zod";

export const PhoneRequestSchema = z
  .object({
    phone: z.string().min(1).max(32),
  })
  .strict();

export const PhoneResponseSchema = z.object({
  phone_number: z.string(),
  valid: z.boolean(),
  country_code: z.string().nullable(),
  // line_type enum is lowercase (libphonenumber-js convention).
  // OpenLookup returns UPPERCASE values and uses `LANDLINE` where we use
  // `fixed_line`; downstream consumers normalize before comparing.
  line_type: z.enum(["mobile", "fixed_line", "toll_free", "voip", "unknown"]).nullable(),
  formatted: z.string().nullable(),
  processing_time_ms: z.number(),
});

export type PhoneResponse = z.infer<typeof PhoneResponseSchema>;
