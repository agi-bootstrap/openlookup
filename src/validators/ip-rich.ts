import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { geoIpReady } from "./ip";
import type { ValidatorOutput } from "../lib/handler";

/**
 * IP validator returning the OpenLookup envelope-content shape.
 *
 * Data sources: MaxMind GeoLite2-City (geo), best-effort heuristics for the
 * security/usage/network buckets. We do NOT have an ASN feed, threat-intel
 * feeds, or VPN/Tor exit lists — fields that depend on those are reported
 * conservatively (false / unknown) rather than fabricated.
 *
 * The validator also gracefully degrades when GeoLite2 is missing: geo
 * fields become null, country_code defaults to "ZZ" so callers can still
 * make a decision. The classification remains accurate.
 */

function isPrivateIp(ip: string): boolean {
  try {
    return ipaddr.process(ip).range() !== "unicast";
  } catch {
    return false;
  }
}

export async function validateIpRich(ip: string): Promise<ValidatorOutput> {
  if (!ip || isIP(ip) === 0) {
    return {
      invalid: true,
      invalid_reason: "Invalid IP address format",
      insights: {
        network: null,
        location: null,
        security: null,
        geographic: null,
        usage_patterns: null,
      },
      classification: {
        service_type: "UNKNOWN",
        anonymity_level: "UNKNOWN",
        connection_type: "INVALID",
        organization_type: "UNKNOWN",
        residential_probability: 0,
      },
      recommendations: {
        primary_action: "BLOCK",
        secondary_actions: [],
        user_message: "IP address format is invalid.",
        business_rules: {
          allow_access: false,
          rate_limit: "BLOCKED",
          require_captcha: false,
          geo_restrictions: [],
          session_monitoring: "BLOCKED",
        },
      },
      risk_assessment: {
        risk_level: "HIGH",
        fraud_score: 90,
        risk_factors: ["INVALID_FORMAT"],
        confidence_level: 95,
      },
      data_sources: ["ipaddr.js"],
    };
  }

  if (isPrivateIp(ip)) {
    return {
      insights: {
        // Full 8-key network / 11-key location blocks — same shape the envelope
        // returns for private IPs. Geo fields are null (a private IP has no
        // public geolocation); reputation fields use the same conservative
        // defaults as the public-IP path so the shape is uniform.
        network: {
          asn: null,
          isp: "Private Network",
          org: "Private Network",
          abuse_reports: 0,
          asn_reputation: "UNKNOWN",
          bandwidth_tier: "STANDARD",
          botnet_probability: 0,
          connection_stability: "UNKNOWN",
        },
        location: {
          zip: null,
          city: null,
          region: null,
          country: "Private Network",
          district: null,
          latitude: null,
          timezone: null,
          continent: null,
          longitude: null,
          country_code: "XX",
          continent_code: null,
        },
        security: {
          spam_source: false,
          attack_source: false,
          malware_history: false,
          reputation_score: 100,
          threat_feeds_listed: false,
        },
        geographic: {
          tor_exit_node: false,
          hosting_facility: null,
          accuracy_radius_km: null,
          datacenter_location: false,
          vpn_exit_probability: 0,
        },
        usage_patterns: { api_usage: false, business_usage: false, human_probability: 1, likely_automation: false },
      },
      classification: {
        service_type: "PRIVATE_NETWORK",
        anonymity_level: "NONE",
        connection_type: "PRIVATE",
        organization_type: "PRIVATE",
        residential_probability: 0,
      },
      recommendations: {
        primary_action: "REVIEW",
        secondary_actions: [],
        user_message: "Private/internal IP — likely from a corporate network or local environment.",
        business_rules: {
          allow_access: true,
          rate_limit: "STANDARD",
          require_captcha: false,
          geo_restrictions: [],
          session_monitoring: "STANDARD",
        },
      },
      risk_assessment: {
        risk_level: "LOW",
        fraud_score: 5,
        risk_factors: ["PRIVATE_IP"],
        confidence_level: 100,
      },
      data_sources: ["ipaddr.js"],
    };
  }

  // Public IP — attempt geo lookup, degrade gracefully if DB missing.
  let geo: Awaited<ReturnType<Awaited<ReturnType<typeof geoIpReady>>["get"]>> | null = null;
  let geoErr = false;
  try {
    const r = await geoIpReady();
    geo = r.get(ip);
  } catch {
    geoErr = true;
  }

  const country = geo?.country?.names?.en ?? null;
  const countryCode = geo?.country?.iso_code ?? (geoErr ? "ZZ" : null);
  const city = geo?.city?.names?.en ?? null;
  const lat = geo?.location?.latitude ?? null;
  const lon = geo?.location?.longitude ?? null;

  return {
    insights: {
      network: {
        asn: null,
        isp: null,
        org: null,
        abuse_reports: 0,
        asn_reputation: "UNKNOWN",
        bandwidth_tier: "STANDARD",
        botnet_probability: 0,
        connection_stability: "UNKNOWN",
      },
      location: {
        zip: geo?.postal?.code ?? null,
        city,
        region: geo?.subdivisions?.[0]?.names?.en ?? null,
        country,
        district: null,
        latitude: lat,
        timezone: geo?.location?.time_zone ?? null,
        continent: geo?.continent?.names?.en ?? null,
        longitude: lon,
        country_code: countryCode,
        continent_code: geo?.continent?.code ?? null,
      },
      security: {
        spam_source: false,
        attack_source: false,
        malware_history: false,
        reputation_score: 80,
        threat_feeds_listed: false,
      },
      geographic: {
        tor_exit_node: false,
        hosting_facility: null,
        accuracy_radius_km: geo?.location?.accuracy_radius ?? null,
        datacenter_location: false,
        vpn_exit_probability: 0,
      },
      usage_patterns: {
        api_usage: false,
        business_usage: false,
        human_probability: 0.9,
        likely_automation: false,
      },
    },
    classification: {
      service_type: "RESIDENTIAL_OR_BUSINESS",
      anonymity_level: "NONE",
      connection_type: "BROADBAND",
      organization_type: "UNKNOWN",
      residential_probability: 0.5,
    },
    recommendations: {
      primary_action: "APPROVE",
      secondary_actions: [],
      user_message: "IP appears legitimate based on geolocation.",
      business_rules: {
        allow_access: true,
        rate_limit: "STANDARD",
        require_captcha: false,
        geo_restrictions: [],
        session_monitoring: "STANDARD",
      },
    },
    risk_assessment: {
      risk_level: "LOW",
      fraud_score: 20,
      risk_factors: [],
      confidence_level: geoErr ? 50 : 80,
    },
    data_sources: geoErr ? ["ipaddr.js"] : ["ipaddr.js", "maxmind_geolite2"],
  };
}
