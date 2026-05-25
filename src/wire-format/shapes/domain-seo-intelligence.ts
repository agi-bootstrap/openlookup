import type { ShapeBuilder } from "../types";
import type { DomainSeoVendorResult } from "../vendor";

/** Every key of the envelope's insights.domain_seo_intelligence_result (parity
 *  fixture) — the full raw vendor dump. */
const SEO_RESULT_KEYS: (keyof DomainSeoVendorResult)[] = [
  "domain", "domainAsEntered", "mozDA", "mozPA", "mozRank", "mozLinks",
  "ahrefsDR", "ahrefsRank", "ahrefsBacklinks", "ahrefsRefDomains",
  "ahrefsOrganicKeywords", "ahrefsTraffic", "ahrefsTrafficValue", "majesticCF",
  "majesticTF", "majesticLinks", "majesticRefDomains", "majesticRefEDU",
  "majesticRefGov", "majesticRefSubnets", "majesticIPs", "majesticTTF0Name",
  "majesticTTF0Value", "majesticTTF1Name", "majesticTTF1Value",
  "majesticTTF2Name", "majesticTTF2Value", "FB_comments", "FB_shares",
  "pinterest_pins", "stumbles",
];

/**
 * domain-seo-intelligence envelope-compatibility shape builder.
 *
 * Backed by an SEO-metrics vendor (default adapter: RapidAPI/DomDetailer). The
 * envelope returns the raw vendor dump (domain_seo_intelligence_result) plus five curated
 * sub-blocks (authority / backlinks / traffic / social / network) and a
 * classification summary. With NullVendorAdapter every metric is null; the
 * requested domain is echoed honestly.
 */
export const domainSeoIntelligenceShape: ShapeBuilder<{ domain: string }> =
  async ({ parsed, vendor }) => {
    const v = await vendor.domainSeo(parsed.domain);

    const result: Record<string, unknown> = {};
    for (const k of SEO_RESULT_KEYS) result[k] = v?.[k] ?? null;
    // The domain is request-derived, not vendor-derived — echo it honestly.
    result.domain = v?.domain ?? parsed.domain;
    result.domainAsEntered = v?.domainAsEntered ?? parsed.domain;

    return {
      insights: {
        authority: {
          mozDA: v?.mozDA ?? null,
          mozPA: v?.mozPA ?? null,
          mozRank: v?.mozRank ?? null,
          ahrefsDR: v?.ahrefsDR ?? null,
          ahrefsRank: v?.ahrefsRank ?? null,
          majesticCF: v?.majesticCF ?? null,
          majesticTF: v?.majesticTF ?? null,
        },
        backlinks: {
          ahrefsBacklinks: v?.ahrefsBacklinks ?? null,
          ahrefsRefDomains: v?.ahrefsRefDomains ?? null,
          majesticLinks: v?.majesticLinks ?? null,
          majesticRefDomains: v?.majesticRefDomains ?? null,
          majesticRefEDU: v?.majesticRefEDU ?? null,
          majesticRefGov: v?.majesticRefGov ?? null,
        },
        traffic: {
          ahrefsOrganicKeywords: v?.ahrefsOrganicKeywords ?? null,
          ahrefsTraffic: v?.ahrefsTraffic ?? null,
          ahrefsTrafficValue: v?.ahrefsTrafficValue ?? null,
        },
        social: {
          FB_comments: v?.FB_comments ?? null,
          FB_shares: v?.FB_shares ?? null,
          pinterest_pins: v?.pinterest_pins ?? null,
          stumbles: v?.stumbles ?? null,
        },
        network: {
          majesticIPs: v?.majesticIPs ?? null,
          majesticRefSubnets: v?.majesticRefSubnets ?? null,
        },
        domain_seo_intelligence_result: result,
      },
      classification: {
        backlinks: v?.ahrefsBacklinks ?? null,
        citationFlow: v?.majesticCF ?? null,
        domain: parsed.domain,
        domainAsEntered: parsed.domain,
        domainAuthority: v?.mozDA ?? null,
        domainRating: v?.ahrefsDR ?? null,
        hasContent: null,
        pageAuthority: v?.mozPA ?? null,
        refDomains: v?.ahrefsRefDomains ?? null,
        traffic: v?.ahrefsTraffic ?? null,
        trustFlow: v?.majesticTF ?? null,
      },
      business_rules: {
        has_authority_data: false,
        has_backlink_data: false,
        has_social_data: false,
        has_traffic_data: false,
      },
    };
  };
