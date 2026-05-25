import type { ShapeBuilder } from "../types";
import type { NtVendorResult } from "../vendor";

/** Keys of the envelope's insights.nt_result (parity fixture; spec Appendix A). */
const NT_RESULT_KEYS: (keyof NtVendorResult)[] = [
  "id", "cost", "mccmnc", "number", "carrier", "country", "country_code",
  "regions", "timezones", "is_valid", "info_text", "timestamp", "number_type",
  "query_status", "invalid_reason", "is_vanity_number", "is_possibly_ported",
  "qualifies_for_hlr_lookup",
];

/**
 * nt-lookup (number-type) envelope-compatibility shape builder.
 *
 * Backed by a number-type vendor (default adapter: hlr-lookups.com). With
 * NullVendorAdapter every field is null — honest, never fabricated.
 */
export const ntLookupShape: ShapeBuilder<{ phone_number: string }> = async ({
  parsed,
  vendor,
}) => {
  const v = await vendor.ntLookup(parsed.phone_number);

  const nt_result: Record<string, unknown> = {};
  for (const k of NT_RESULT_KEYS) nt_result[k] = v?.[k] ?? null;

  return {
    insights: { nt_result },
    classification: {
      is_possibly_ported: v?.is_possibly_ported ?? null,
      is_valid: v?.is_valid ?? null,
      is_vanity_number: v?.is_vanity_number ?? null,
      lookup_type: null,
      mcc: null,
      mccmnc: v?.mccmnc ?? null,
      mnc: null,
      number_type: v?.number_type ?? null,
      qualifies_for_hlr_lookup: v?.qualifies_for_hlr_lookup ?? null,
      query_status: v?.query_status ?? null,
    },
    business_rules: {
      allow_processing: false,
      recommended_lookup: null,
    },
  };
};
