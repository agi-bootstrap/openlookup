import { z } from "zod";

// IPv4 (max 15 chars) through IPv6 with embedded IPv4 (up to 45 chars).
export const IpRequestSchema = z
  .object({
    ip: z.string().min(2).max(45),
  })
  .strict();

export const IpResponseSchema = z.object({
  ip: z.string(),
  valid: z.boolean(),
  is_private: z.boolean(),
  country_code: z.string().nullable(),
  city: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  processing_time_ms: z.number(),
});

export type IpResponse = z.infer<typeof IpResponseSchema>;
