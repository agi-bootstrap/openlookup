import type { ShapeBuilder } from "../types";

/**
 * reverse-email-append envelope-compatibility shape builder.
 *
 * Backed by a reverse-email skip-trace vendor (default adapter: RealValidation).
 * With NullVendorAdapter every field is null; nested blocks (meta / address /
 * company / contact / phones) are emitted as skeletons. The requested email is
 * echoed honestly. classification.cell mirrors phones.cellNumber, classification
 * .phone mirrors phones.phoneNumber.
 */
export const reverseEmailAppendShape: ShapeBuilder<{ email: string }> = async ({
  parsed,
  vendor,
}) => {
  const v = await vendor.reverseEmail(parsed.email);

  return {
    insights: {
      reverse_email_result: {
        email: v?.email ?? parsed.email,
        matched: v?.matched ?? null,
        meta: {
          orderAmount: v?.meta?.orderAmount ?? null,
          processedTime: v?.meta?.processedTime ?? null,
        },
        address: {
          city: v?.address?.city ?? null,
          line1: v?.address?.line1 ?? null,
          state: v?.address?.state ?? null,
          country: v?.address?.country ?? null,
          zipCode: v?.address?.zipCode ?? null,
        },
        company: {
          name: v?.company?.name ?? null,
          country: v?.company?.country ?? null,
          website: v?.company?.website ?? null,
          industry: v?.company?.industry ?? null,
          jobTitle: v?.company?.jobTitle ?? null,
          linkedInUrl: v?.company?.linkedInUrl ?? null,
        },
        contact: {
          firstName: v?.contact?.firstName ?? null,
          lastName: v?.contact?.lastName ?? null,
          fullName: v?.contact?.fullName ?? null,
        },
        phones: {
          cellDnc: v?.phones?.cellDnc ?? null,
          cellNumber: v?.phones?.cellNumber ?? null,
          phoneDnc: v?.phones?.phoneDnc ?? null,
          phoneNumber: v?.phones?.phoneNumber ?? null,
        },
      },
    },
    classification: {
      address: v?.address?.line1 ?? null,
      cell: v?.phones?.cellNumber ?? null,
      cell_dnc: v?.phones?.cellDnc ?? null,
      city: v?.address?.city ?? null,
      country: v?.address?.country ?? null,
      email: v?.email ?? parsed.email,
      first_name: v?.contact?.firstName ?? null,
      last_name: v?.contact?.lastName ?? null,
      lookup_type: null,
      matched: v?.matched ?? null,
      phone: v?.phones?.phoneNumber ?? null,
      phone_dnc: v?.phones?.phoneDnc ?? null,
      state: v?.address?.state ?? null,
      zip_code: v?.address?.zipCode ?? null,
    },
    business_rules: {
      can_use_contact: false,
      cell_dnc: true,
      phone_dnc: true,
      verification_recommended: true,
    },
  };
};
