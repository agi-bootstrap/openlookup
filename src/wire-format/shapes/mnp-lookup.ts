import type { ShapeBuilder } from "../types";
import type { MnpVendorResult } from "../vendor";

/** Keys of the envelope's insights.mnp_result (parity fixture; spec Appendix A). */
const MNP_RESULT_KEYS: (keyof MnpVendorResult)[] = [
  "id", "cost", "msisdn", "country", "country_code", "country_prefix",
  "is_ported", "number_type", "query_status", "timestamp", "current_carrier",
  "current_mccmnc", "original_carrier", "original_mccmnc", "ported_carrier",
  "ported_country",
];

/**
 * mnp-lookup envelope-compatibility shape builder.
 *
 * Backed by an MNP vendor (default adapter: hlr-lookups.com). With NullVendorAdapter
 * every field is null — honest, never fabricated. Mirrors the hlr-lookup builder.
 */
export const mnpLookupShape: ShapeBuilder<{ phone_number: string }> = async ({
  parsed,
  vendor,
}) => {
  const v = await vendor.mnpLookup(parsed.phone_number);

  const mnp_result: Record<string, unknown> = {};
  for (const k of MNP_RESULT_KEYS) mnp_result[k] = v?.[k] ?? null;

  return {
    insights: { mnp_result },
    classification: {
      is_ported: v?.is_ported ?? null,
      lookup_type: null,
      mcc: null,
      mccmnc: v?.current_mccmnc ?? null,
      mnc: null,
      number_type: v?.number_type ?? null,
      query_status: v?.query_status ?? null,
    },
    business_rules: {
      allow_processing: false,
    },
  };
};
