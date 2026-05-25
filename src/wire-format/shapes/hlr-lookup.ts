import type { ShapeBuilder } from "../types";
import type { HlrVendorResult } from "../vendor";

/** Keys of the envelope's insights.hlr_result (spec §11, Appendix A). */
const HLR_RESULT_KEYS: (keyof HlrVendorResult)[] = [
  "id", "cost", "imsi", "msisdn", "country", "country_code", "country_prefix",
  "is_ported", "is_roaming", "timestamp", "data_source", "current_carrier",
  "current_mccmnc", "original_carrier", "original_mccmnc", "ported_carrier",
  "ported_country", "roaming_carrier", "roaming_country", "connectivity_status",
];

/**
 * hlr-lookup envelope-compatibility shape builder.
 *
 * Backed by an HLR vendor (default adapter: hlr-lookups.com). With NullVendorAdapter
 * every hlr_result and classification field is null — honest, never fabricated.
 * The native HLR validator's own blocks (connectivity / network / carrier /
 * ported) are kept untouched; this only adds the envelope's blocks.
 */
export const hlrLookupShape: ShapeBuilder<{ phone_number: string }> = async ({
  parsed,
  vendor,
}) => {
  const v = await vendor.hlrLookup(parsed.phone_number);

  const hlr_result: Record<string, unknown> = {};
  for (const k of HLR_RESULT_KEYS) hlr_result[k] = v?.[k] ?? null;

  return {
    insights: { hlr_result },
    classification: {
      connectivity_status: v?.connectivity_status ?? null,
      is_ported: v?.is_ported ?? null,
      is_roaming: v?.is_roaming ?? null,
      is_valid: null,
      lookup_type: null,
      mcc: null,
      mccmnc: v?.current_mccmnc ?? null, // envelope classification.mccmnc = the current carrier's MCCMNC
      mnc: null,
      number_type: null,
    },
    business_rules: {
      allow_sms: false,
      allow_voice: false,
      requires_verification: true,
    },
  };
};
