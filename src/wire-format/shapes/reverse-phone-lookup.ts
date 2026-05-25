import type { ShapeBuilder } from "../types";

/**
 * reverse-phone-lookup envelope-compatibility shape builder.
 *
 * Backed by a reverse-phone vendor (default adapter: RealValidation skip-trace).
 * With NullVendorAdapter every field is null. The nested address is emitted as
 * a skeleton (null leaves) so the parity check finds its child paths. The
 * envelope also carries metadata.lookup_source — emitted via metadata_extra.
 */
export const reversePhoneLookupShape: ShapeBuilder<{ phone_number: string }> =
  async ({ parsed, vendor }) => {
    const v = await vendor.reversePhone(parsed.phone_number);

    return {
      insights: {
        reverse_lookup_result: {
          phone: v?.phone ?? null,
          email: v?.email ?? null,
          matched: v?.matched ?? null,
          phone_type: v?.phone_type ?? null,
          do_not_call: v?.do_not_call ?? null,
          company_name: v?.company_name ?? null,
          order_amount: v?.order_amount ?? null,
          primary_name: v?.primary_name ?? null,
          secondary_name: v?.secondary_name ?? null,
          processed_time: v?.processed_time ?? null,
          address: {
            line1: v?.address?.line1 ?? null,
            line2: v?.address?.line2 ?? null,
            city: v?.address?.city ?? null,
            state: v?.address?.state ?? null,
            zip: v?.address?.zip ?? null,
            zip4: v?.address?.zip4 ?? null,
          },
        },
      },
      classification: {
        company_name: v?.company_name ?? null,
        do_not_call: v?.do_not_call ?? null,
        email: v?.email ?? null,
        lookup_type: null,
        matched: v?.matched ?? null,
        phone: v?.phone ?? null,
        phone_type: v?.phone_type ?? null,
        primary_name: v?.primary_name ?? null,
        secondary_name: v?.secondary_name ?? null,
      },
      business_rules: {
        can_use_contact: false,
        do_not_call: true,
        requires_verification: true,
      },
      metadata_extra: {
        lookup_source: v?.lookup_source ?? null,
      },
    };
  };
