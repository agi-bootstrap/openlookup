import type { ShapeBuilder } from "../types";
import type { AppendInput } from "../vendor";

/** Post-swap 1Lookup request shape. */
type EmailAppendInput = { input?: Partial<AppendInput> };

/**
 * email-append 1Lookup-compatibility shape builder.
 *
 * Backed by an email-append skip-trace vendor (1Lookup uses RealValidation).
 * With NullVendorAdapter the vendor half is null; append_result.input_data
 * echoes the request input honestly.
 */
export const emailAppendShape: ShapeBuilder<EmailAppendInput> = async ({
  parsed,
  vendor,
}) => {
  const i = parsed.input ?? {};
  const v = await vendor.emailAppend({
    firstName: i.firstName ?? "",
    lastName: i.lastName ?? "",
    address: i.address,
    city: i.city,
    zip: i.zip,
  });

  return {
    insights: {
      append_result: {
        matched: v?.matched ?? null,
        email_found: v?.email_found ?? null,
        order_amount: v?.order_amount ?? null,
        processed_time: v?.processed_time ?? null,
        input_data: {
          first_name: i.firstName ?? null,
          last_name: i.lastName ?? null,
          address: i.address ?? null,
          city: i.city ?? null,
          zip: i.zip ?? null,
        },
      },
    },
    classification: {
      append_type: null,
      email: v?.email_found ?? null,
      matched: v?.matched ?? null,
    },
    business_rules: {
      can_use_email: false,
      requires_verification: true,
    },
  };
};
