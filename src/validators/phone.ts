import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { PhoneResponse } from "../schemas/phone";

// libphonenumber's NumberType string -> our PhoneResponse line_type. Hoisted
// out of validatePhone so we don't re-allocate this object on every call.
// FIXED_LINE_OR_MOBILE is collapsed to "mobile" to match OpenLookup's bucketing.
const TYPE_MAP: Record<string, PhoneResponse["line_type"]> = {
  MOBILE: "mobile",
  FIXED_LINE: "fixed_line",
  FIXED_LINE_OR_MOBILE: "mobile",
  TOLL_FREE: "toll_free",
  VOIP: "voip",
};

export function validatePhone(input: string): PhoneResponse {
  const start = performance.now();
  if (!input) {
    return {
      phone_number: input,
      valid: false,
      country_code: null,
      line_type: null,
      formatted: null,
      processing_time_ms: Math.round(performance.now() - start),
    };
  }
  const parsed = parsePhoneNumberFromString(input);
  if (!parsed || !parsed.isValid()) {
    return {
      phone_number: input,
      valid: false,
      country_code: parsed?.country ?? null,
      line_type: null,
      formatted: null,
      processing_time_ms: Math.round(performance.now() - start),
    };
  }
  const t = parsed.getType();
  return {
    phone_number: input,
    valid: true,
    country_code: parsed.country ?? null,
    line_type: (t && TYPE_MAP[t]) ?? "unknown",
    formatted: parsed.formatInternational(),
    processing_time_ms: Math.round(performance.now() - start),
  };
}
