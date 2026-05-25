import type { ShapeBuilder } from "../types";

/**
 * reverse-ip-append envelope-compatibility shape builder.
 *
 * Mixed source: the geo half (primary / network / classification.ip_*) is
 * computed from the native reverseIpAppend output (insights.ip_intelligence);
 * the contact half (contact / address / meta) comes from the reverseIpContact
 * vendor — null with NullVendorAdapter. Nested blocks are emitted as skeletons.
 */
export const reverseIpAppendShape: ShapeBuilder<{ ip: string }> = async ({
  parsed,
  native,
  vendor,
}) => {
  const ins = (native.insights ?? {}) as Record<string, unknown>;
  const ipIntel = (ins.ip_intelligence ?? {}) as Record<string, unknown>;
  const loc = (ipIntel.location ?? {}) as Record<string, unknown>;
  const net = (ipIntel.network ?? {}) as Record<string, unknown>;

  const v = await vendor.reverseIpContact(parsed.ip);

  const city = (loc.city as string | null) ?? null;
  const state = (loc.region as string | null) ?? null;
  const country = (loc.country as string | null) ?? null;
  const zip = (loc.zip as string | null) ?? null;
  const latitude = (loc.latitude as number | null) ?? null;
  const longitude = (loc.longitude as number | null) ?? null;
  const isp = (net.isp as string | null) ?? null;
  const organization = (net.org as string | null) ?? null;

  return {
    insights: {
      reverse_ip_result: {
        matched: v?.matched ?? false,
        meta: {
          confidence: v?.meta?.confidence ?? null,
          lastSeenDate: v?.meta?.lastSeenDate ?? null,
          orderAmount: v?.meta?.orderAmount ?? null,
          processedTime: v?.meta?.processedTime ?? null,
        },
        address: {
          city: v?.address?.city ?? null,
          country: v?.address?.country ?? null,
          line1: v?.address?.line1 ?? null,
          line2: v?.address?.line2 ?? null,
          state: v?.address?.state ?? null,
          zipCode: v?.address?.zipCode ?? null,
        },
        contact: {
          first_name: v?.contact?.first_name ?? null,
          last_name: v?.contact?.last_name ?? null,
          email: v?.contact?.email ?? null,
          phone: v?.contact?.phone ?? null,
          address: v?.contact?.address ?? null,
          city: v?.contact?.city ?? null,
          state: v?.contact?.state ?? null,
          zip_code: v?.contact?.zip_code ?? null,
        },
        network: {
          isp,
          ipType: null,
          isProxy: null,
          latitude,
          longitude,
          organization,
        },
        primary: { ip: parsed.ip, city, state, country, zipCode: zip },
      },
    },
    classification: {
      email: v?.contact?.email ?? null,
      first_name: v?.contact?.first_name ?? null,
      last_name: v?.contact?.last_name ?? null,
      phone: v?.contact?.phone ?? null,
      ip: parsed.ip,
      ip_city: city,
      ip_country: country,
      ip_latitude: latitude,
      ip_longitude: longitude,
      ip_state: state,
      ip_type: null,
      ip_zip_code: zip,
      is_proxy: null,
      isp,
      lookup_type: null,
      matched: v?.matched ?? false,
      organization,
    },
    business_rules: {
      identity_found: false,
      proxy_detected: false,
      verification_recommended: true,
    },
  };
};
