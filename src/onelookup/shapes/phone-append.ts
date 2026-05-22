import type { ShapeBuilder } from "../types";
import type { AppendInput } from "../vendor";

/** Post-swap 1Lookup request shape. `input` is optional so the builder is safe
 *  if invoked before the route schema swap lands. */
type PhoneAppendInput = { input?: Partial<AppendInput> };

/**
 * phone-append 1Lookup-compatibility shape builder.
 *
 * Backed by a phone-append skip-trace vendor (1Lookup uses RealValidation).
 * With NullVendorAdapter the vendor half is null; append_result.input_data
 * echoes the request input honestly.
 */
export const phoneAppendShape: ShapeBuilder<PhoneAppendInput> = async ({
  parsed,
  vendor,
}) => {
  const i = parsed.input ?? {};
  const v = await vendor.phoneAppend({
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
        phone_found: v?.phone_found ?? null,
        phone_type: v?.phone_type ?? null,
        phoneTypeLabel: v?.phoneTypeLabel ?? null,
        do_not_call: v?.do_not_call ?? null,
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
      do_not_call: v?.do_not_call ?? null,
      matched: v?.matched ?? null,
      phone: v?.phone_found ?? null,
      phoneTypeLabel: v?.phoneTypeLabel ?? null,
      phone_type: v?.phone_type ?? null,
    },
    business_rules: {
      can_use_phone: false,
      do_not_call: true,
      requires_verification: true,
    },
  };
};
