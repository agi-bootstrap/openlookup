import type { ShapeBuilder } from "../types";
import type { ScrubVendorResult } from "../vendor";

/** Keys of the envelope's insights.phone_scrub_result (parity fixture; Appendix A). */
const SCRUB_RESULT_KEYS: (keyof ScrubVendorResult)[] = [
  "phone", "matched", "doNotCall", "orderAmount", "phoneTypeCode",
  "processedTime", "formattedPhone", "phoneTypeLabel",
];

/**
 * phone-scrub (DNC) envelope-compatibility shape builder.
 *
 * Backed by a DNC-scrub vendor (default adapter: RealValidation). With
 * NullVendorAdapter every field is null. business_rules are conservative:
 * with no scrub data, treat the number as do-not-call until proven otherwise.
 */
export const phoneScrubShape: ShapeBuilder<{ phone_number: string }> = async ({
  parsed,
  vendor,
}) => {
  const v = await vendor.phoneScrub(parsed.phone_number);

  const phone_scrub_result: Record<string, unknown> = {};
  for (const k of SCRUB_RESULT_KEYS) phone_scrub_result[k] = v?.[k] ?? null;

  return {
    insights: { phone_scrub_result },
    classification: {
      doNotCall: v?.doNotCall ?? null,
      formattedPhone: v?.formattedPhone ?? null,
      matched: v?.matched ?? null,
      phone: v?.phone ?? null,
      phoneTypeCode: v?.phoneTypeCode ?? null,
      phoneTypeLabel: v?.phoneTypeLabel ?? null,
    },
    business_rules: {
      can_use_contact: false,
      do_not_call: true,
      requires_verification: true,
    },
  };
};
