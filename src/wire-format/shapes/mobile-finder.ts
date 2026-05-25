import type { ShapeBuilder } from "../types";

/**
 * mobile-finder envelope-compatibility shape builder — BEST-EFFORT.
 *
 * the upstream plan-gates this endpoint; the live capture returned HTTP 400, so
 * there is no captured shape and no parity-fixture entry (spec §10). This
 * builder emits a documented insights.mobile_finder_result skeleton from
 * the envelope's public API docs, all values null — never fabricated. It is excluded
 * from the parity guarantee. There is no VendorAdapter method for mobile-finder;
 * a future capture with a capable upstream key + vendor wiring is a follow-on.
 */
export const mobileFinderShape: ShapeBuilder<{
  profile_url?: string;
  work_email?: string;
  personal_email?: string;
}> = () => {
  return {
    insights: {
      mobile_finder_result: {
        matched: null,
        phone: null,
        phone_type: null,
        carrier: null,
        confidence: null,
        source: null,
      },
    },
    classification: {
      matched: null,
      lookup_type: null,
    },
  };
};
