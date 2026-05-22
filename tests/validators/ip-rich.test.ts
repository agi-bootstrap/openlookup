import { describe, it, expect, beforeAll } from "bun:test";
import { validateIpRich } from "../../src/validators/ip-rich";
import { maskVolatile } from "../helpers/envelope";

// ─── Spec-derived layer ──────────────────────────────────────────────────────
//
// validateIpRich(ip) has three main branches:
//
//   A. Invalid IP (empty or fails isIP() check)
//      → invalid=true, all insights null, classification INVALID, BLOCK, HIGH risk
//
//   B. Private/reserved IP (passes isIP() but ipaddr.js range !== "unicast")
//      → no invalid flag, PRIVATE_NETWORK classification, REVIEW, LOW risk
//
//   C. Public IP (unicast, passes both checks)
//      → attempts GeoLite2 lookup; in test env DB is absent → geoErr=true
//        → country_code: "ZZ", confidence_level: 50, data_sources: ["ipaddr.js"]
//
// GeoLite2 is absent in CI/test env: the safe() wrapper catches the thrown error
// and sets geoErr=true, which changes:
//   - location.country_code from (DB iso_code) to "ZZ"
//   - risk_assessment.confidence_level from 80 → 50
//   - data_sources from ["ipaddr.js", "maxmind_geolite2"] → ["ipaddr.js"]

// ─── Branch A: Invalid IP ─────────────────────────────────────────────────────

describe("validateIpRich — invalid IP (empty string)", () => {
  let r: Awaited<ReturnType<typeof validateIpRich>>;
  beforeAll(async () => {
    r = await validateIpRich("");
  });
  it("sets invalid to true", () => {
    expect(r.invalid).toBe(true);
  });
  it("sets invalid_reason to 'Invalid IP address format'", () => {
    expect(r.invalid_reason).toBe("Invalid IP address format");
  });
  it("sets all insight blocks to null", () => {
    expect(r.insights.network).toBeNull();
    expect(r.insights.location).toBeNull();
    expect(r.insights.security).toBeNull();
    expect(r.insights.geographic).toBeNull();
    expect(r.insights.usage_patterns).toBeNull();
  });
  it("classifies connection_type as INVALID", () => {
    expect(r.classification.connection_type).toBe("INVALID");
  });
  it("classifies service_type as UNKNOWN", () => {
    expect(r.classification.service_type).toBe("UNKNOWN");
  });
  it("classifies anonymity_level as UNKNOWN", () => {
    expect(r.classification.anonymity_level).toBe("UNKNOWN");
  });
  it("classifies organization_type as UNKNOWN", () => {
    expect(r.classification.organization_type).toBe("UNKNOWN");
  });
  it("classifies residential_probability as 0", () => {
    expect(r.classification.residential_probability).toBe(0);
  });
  it("recommends BLOCK", () => {
    expect(r.recommendations.primary_action).toBe("BLOCK");
  });
  it("has empty secondary_actions", () => {
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("sets user_message to the invalid-IP message", () => {
    expect(r.recommendations.user_message).toBe("IP address format is invalid.");
  });
  it("sets the full business_rules block for an invalid IP", () => {
    expect(r.recommendations.business_rules).toEqual({
      allow_access: false,
      rate_limit: "BLOCKED",
      require_captcha: false,
      geo_restrictions: [],
      session_monitoring: "BLOCKED",
    });
  });
  it("scores HIGH risk with fraud_score 90", () => {
    expect(r.risk_assessment).toEqual({
      risk_level: "HIGH",
      fraud_score: 90,
      risk_factors: ["INVALID_FORMAT"],
      confidence_level: 95,
    });
  });
  it("reports ipaddr.js as data source", () => {
    expect(r.data_sources).toEqual(["ipaddr.js"]);
  });
  it("does NOT set credits_cost (invalid path has no credits_cost property)", () => {
    // ValidatorOutput.credits_cost is optional; invalid path omits it
    expect((r as any).credits_cost).toBeUndefined();
  });
});

describe("validateIpRich — invalid IP (non-IP string 'not-an-ip')", () => {
  it("sets invalid=true for a completely non-IP string", async () => {
    const r = await validateIpRich("not-an-ip");
    expect(r.invalid).toBe(true);
    expect(r.invalid_reason).toBe("Invalid IP address format");
  });
  it("recommends BLOCK for a non-IP string", async () => {
    const r = await validateIpRich("not-an-ip");
    expect(r.recommendations.primary_action).toBe("BLOCK");
  });
  it("scores HIGH risk for a non-IP string", async () => {
    const r = await validateIpRich("not-an-ip");
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
});

describe("validateIpRich — invalid IP (out-of-range octet '999.0.0.1')", () => {
  it("sets invalid=true for an out-of-range IP", async () => {
    const r = await validateIpRich("999.0.0.1");
    expect(r.invalid).toBe(true);
  });
  it("sets invalid_reason for out-of-range IP", async () => {
    const r = await validateIpRich("999.0.0.1");
    expect(r.invalid_reason).toBe("Invalid IP address format");
  });
});

// ─── Branch B: Private IPs ────────────────────────────────────────────────────

describe("validateIpRich — private IPv4 (192.168.1.1, RFC 1918)", () => {
  let r: Awaited<ReturnType<typeof validateIpRich>>;
  beforeAll(async () => {
    r = await validateIpRich("192.168.1.1");
  });
  it("does NOT set invalid flag (private IP is a valid address)", () => {
    expect(r.invalid).toBeUndefined();
  });
  it("classifies service_type as PRIVATE_NETWORK", () => {
    expect(r.classification.service_type).toBe("PRIVATE_NETWORK");
  });
  it("classifies connection_type as PRIVATE", () => {
    expect(r.classification.connection_type).toBe("PRIVATE");
  });
  it("classifies anonymity_level as NONE", () => {
    expect(r.classification.anonymity_level).toBe("NONE");
  });
  it("classifies organization_type as PRIVATE", () => {
    expect(r.classification.organization_type).toBe("PRIVATE");
  });
  it("classifies residential_probability as 0", () => {
    expect(r.classification.residential_probability).toBe(0);
  });
  it("sets network.isp to Private Network", () => {
    expect(r.insights.network.isp).toBe("Private Network");
    expect(r.insights.network.org).toBe("Private Network");
    expect(r.insights.network.asn).toBeNull();
  });
  it("sets location.country_code to XX for private IP", () => {
    expect(r.insights.location.country_code).toBe("XX");
    expect(r.insights.location.country).toBe("Private Network");
    expect(r.insights.location.city).toBeNull();
  });
  // 1Lookup returns the full 8-key network and 11-key location blocks for
  // private IPs too — captured in the private-ip case of
  // comparison/reports/onelookup-2026-05-21T05-27-17-097Z.json. OpenLookup
  // must return at least those keys ("return no less than 1Lookup"); geo
  // values stay null because a private IP has no public geolocation.
  it("returns every network and location key 1Lookup returns for a private IP", () => {
    const networkKeys = [
      "asn",
      "isp",
      "org",
      "abuse_reports",
      "asn_reputation",
      "bandwidth_tier",
      "botnet_probability",
      "connection_stability",
    ];
    const locationKeys = [
      "zip",
      "city",
      "region",
      "country",
      "district",
      "latitude",
      "timezone",
      "continent",
      "longitude",
      "country_code",
      "continent_code",
    ];
    const netKeys = Object.keys(r.insights.network as Record<string, unknown>);
    const locKeys = Object.keys(r.insights.location as Record<string, unknown>);
    for (const k of networkKeys) expect(netKeys).toContain(k);
    for (const k of locationKeys) expect(locKeys).toContain(k);
  });
  it("sets security block to benign values", () => {
    expect(r.insights.security).toEqual({
      spam_source: false,
      attack_source: false,
      malware_history: false,
      reputation_score: 100,
      threat_feeds_listed: false,
    });
  });
  it("sets geographic block to benign values", () => {
    expect(r.insights.geographic).toEqual({
      tor_exit_node: false,
      hosting_facility: null,
      accuracy_radius_km: null,
      datacenter_location: false,
      vpn_exit_probability: 0,
    });
  });
  it("sets usage_patterns with human_probability 1", () => {
    expect(r.insights.usage_patterns).toEqual({
      api_usage: false,
      business_usage: false,
      human_probability: 1,
      likely_automation: false,
    });
  });
  it("recommends REVIEW (not APPROVE or BLOCK) for private IP", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("has empty secondary_actions for private IP", () => {
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("sets user_message to the private-network message", () => {
    expect(r.recommendations.user_message).toBe(
      "Private/internal IP — likely from a corporate network or local environment.",
    );
  });
  it("sets the full business_rules block for a private IP", () => {
    expect(r.recommendations.business_rules).toEqual({
      allow_access: true,
      rate_limit: "STANDARD",
      require_captcha: false,
      geo_restrictions: [],
      session_monitoring: "STANDARD",
    });
  });
  it("scores LOW risk with fraud_score 5 and PRIVATE_IP factor", () => {
    expect(r.risk_assessment).toEqual({
      risk_level: "LOW",
      fraud_score: 5,
      risk_factors: ["PRIVATE_IP"],
      confidence_level: 100,
    });
  });
  it("reports ipaddr.js as the only data source for private IP", () => {
    expect(r.data_sources).toEqual(["ipaddr.js"]);
  });
});

describe("validateIpRich — private IPv4 loopback (127.0.0.1)", () => {
  it("classifies as PRIVATE_NETWORK", async () => {
    const r = await validateIpRich("127.0.0.1");
    expect(r.classification.service_type).toBe("PRIVATE_NETWORK");
  });
  it("sets location.country_code to XX for loopback", async () => {
    const r = await validateIpRich("127.0.0.1");
    expect(r.insights.location.country_code).toBe("XX");
  });
  it("scores LOW risk with PRIVATE_IP factor for loopback", async () => {
    const r = await validateIpRich("127.0.0.1");
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.risk_factors).toContain("PRIVATE_IP");
  });
});

describe("validateIpRich — private IPv6 loopback (::1)", () => {
  it("classifies as PRIVATE_NETWORK (loopback is non-unicast)", async () => {
    const r = await validateIpRich("::1");
    expect(r.classification.service_type).toBe("PRIVATE_NETWORK");
  });
  it("sets location.country_code to XX for IPv6 loopback", async () => {
    const r = await validateIpRich("::1");
    expect(r.insights.location.country_code).toBe("XX");
  });
  it("scores LOW risk with PRIVATE_IP factor for IPv6 loopback", async () => {
    const r = await validateIpRich("::1");
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.risk_factors).toContain("PRIVATE_IP");
  });
  it("reports ipaddr.js as the only data source for private IPv6", async () => {
    const r = await validateIpRich("::1");
    expect(r.data_sources).toEqual(["ipaddr.js"]);
  });
});

describe("validateIpRich — private IPv6 link-local (fe80::1)", () => {
  it("classifies as PRIVATE_NETWORK", async () => {
    const r = await validateIpRich("fe80::1");
    expect(r.classification.service_type).toBe("PRIVATE_NETWORK");
  });
  it("scores LOW risk with PRIVATE_IP factor", async () => {
    const r = await validateIpRich("fe80::1");
    expect(r.risk_assessment.risk_factors).toContain("PRIVATE_IP");
  });
});

// ─── Branch C: Public IP (GeoLite2 absent in test env) ────────────────────────

describe("validateIpRich — public IPv4 (8.8.8.8, GeoLite2 absent → degraded geo)", () => {
  let r: Awaited<ReturnType<typeof validateIpRich>>;
  beforeAll(async () => {
    r = await validateIpRich("8.8.8.8");
  });
  it("does NOT set invalid flag for a public IP", () => {
    expect(r.invalid).toBeUndefined();
  });
  it("classifies service_type as RESIDENTIAL_OR_BUSINESS", () => {
    expect(r.classification.service_type).toBe("RESIDENTIAL_OR_BUSINESS");
  });
  it("classifies connection_type as BROADBAND", () => {
    expect(r.classification.connection_type).toBe("BROADBAND");
  });
  it("classifies anonymity_level as NONE", () => {
    expect(r.classification.anonymity_level).toBe("NONE");
  });
  it("classifies organization_type as UNKNOWN", () => {
    expect(r.classification.organization_type).toBe("UNKNOWN");
  });
  it("classifies residential_probability as 0.5", () => {
    expect(r.classification.residential_probability).toBe(0.5);
  });
  it("degrades location.country_code to ZZ when GeoLite2 DB is absent", () => {
    // geoErr=true path: country_code = "ZZ" (sentinel for missing geo DB)
    expect(r.insights.location.country_code).toBe("ZZ");
  });
  it("sets location.country to null when GeoLite2 DB is absent", () => {
    expect(r.insights.location.country).toBeNull();
  });
  it("sets location.city to null when GeoLite2 DB is absent", () => {
    expect(r.insights.location.city).toBeNull();
  });
  it("sets location.latitude to null when GeoLite2 DB is absent", () => {
    expect(r.insights.location.latitude).toBeNull();
  });
  it("sets location.longitude to null when GeoLite2 DB is absent", () => {
    expect(r.insights.location.longitude).toBeNull();
  });
  it("sets network ASN fields to null (no ASN feed)", () => {
    expect(r.insights.network.asn).toBeNull();
    expect(r.insights.network.isp).toBeNull();
    expect(r.insights.network.org).toBeNull();
  });
  it("sets network reputation fields to conservative defaults", () => {
    expect(r.insights.network.abuse_reports).toBe(0);
    expect(r.insights.network.asn_reputation).toBe("UNKNOWN");
    expect(r.insights.network.bandwidth_tier).toBe("STANDARD");
    expect(r.insights.network.botnet_probability).toBe(0);
    expect(r.insights.network.connection_stability).toBe("UNKNOWN");
  });
  it("sets security block to conservative defaults (no threat feed)", () => {
    expect(r.insights.security).toEqual({
      spam_source: false,
      attack_source: false,
      malware_history: false,
      reputation_score: 80,
      threat_feeds_listed: false,
    });
  });
  it("sets geographic block to conservative defaults", () => {
    expect(r.insights.geographic).toEqual({
      tor_exit_node: false,
      hosting_facility: null,
      accuracy_radius_km: null,
      datacenter_location: false,
      vpn_exit_probability: 0,
    });
  });
  it("sets usage_patterns with human_probability 0.9", () => {
    expect(r.insights.usage_patterns).toEqual({
      api_usage: false,
      business_usage: false,
      human_probability: 0.9,
      likely_automation: false,
    });
  });
  it("recommends APPROVE for a public IP", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("has empty secondary_actions for APPROVE", () => {
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("sets user_message to the legitimate-IP message", () => {
    expect(r.recommendations.user_message).toBe("IP appears legitimate based on geolocation.");
  });
  it("sets the full business_rules block for a public IP", () => {
    expect(r.recommendations.business_rules).toEqual({
      allow_access: true,
      rate_limit: "STANDARD",
      require_captcha: false,
      geo_restrictions: [],
      session_monitoring: "STANDARD",
    });
  });
  it("degrades confidence_level to 50 when GeoLite2 DB is absent", () => {
    // geoErr=true path: confidence_level = 50, not 80
    expect(r.risk_assessment.confidence_level).toBe(50);
  });
  it("scores LOW risk with fraud_score 20", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.fraud_score).toBe(20);
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
  it("lists only ipaddr.js in data_sources when GeoLite2 is absent", () => {
    // geoErr=true path: maxmind_geolite2 is NOT included
    expect(r.data_sources).toEqual(["ipaddr.js"]);
  });
});

// ─── Branch C': geoErr=false — GeoLite2 PRESENT (skipped: no DB in CI) ────────
//
// When the MaxMind GeoLite2-City DB IS available, the public-IP path takes the
// geoErr=false branch, which the test environment cannot exercise: the repo
// does not ship the ~70 MB binary (MaxMind license) and data/GeoLite2-City.mmdb
// is absent in CI. This is the same constraint behind the 5 GeoLite2 skips in
// tests/integration/ip-geo.test.ts.
//
// validateIpRich's ip-rich.ts lines 128-133, 203, 205 show the geoErr=false
// branch differs from the geoErr=true branch tested above as follows:
//   - location.country_code  → the DB's iso_code (e.g. "US" for 8.8.8.8),
//                              not the "ZZ" sentinel
//   - location.country/city/latitude/longitude → populated from the DB
//   - risk_assessment.confidence_level → 80  (not 50)
//   - data_sources → ["ipaddr.js", "maxmind_geolite2"]  (not ["ipaddr.js"])
//
// This it.skip documents the gap explicitly so the missing branch is visible.
describe("validateIpRich — public IP with GeoLite2 present (geoErr=false)", () => {
  it.skip("populates country_code from DB, confidence_level 80, maxmind_geolite2 in data_sources — needs GeoLite2 DB (absent in CI)", async () => {
    // Would require data/GeoLite2-City.mmdb. Expected for 8.8.8.8:
    //   r.insights.location.country_code === "US"
    //   r.risk_assessment.confidence_level === 80
    //   r.data_sources === ["ipaddr.js", "maxmind_geolite2"]
    const r = await validateIpRich("8.8.8.8");
    expect(r.insights.location.country_code).toBe("US");
    expect(r.risk_assessment.confidence_level).toBe(80);
    expect(r.data_sources).toEqual(["ipaddr.js", "maxmind_geolite2"]);
  });
});

describe("validateIpRich — public IPv6 (2001:4860:4860::8888, GeoLite2 absent)", () => {
  it("does NOT set invalid flag for valid public IPv6", async () => {
    const r = await validateIpRich("2001:4860:4860::8888");
    expect(r.invalid).toBeUndefined();
  });
  it("classifies service_type as RESIDENTIAL_OR_BUSINESS for public IPv6", async () => {
    const r = await validateIpRich("2001:4860:4860::8888");
    expect(r.classification.service_type).toBe("RESIDENTIAL_OR_BUSINESS");
  });
  it("degrades location.country_code to ZZ for IPv6 without GeoLite2", async () => {
    const r = await validateIpRich("2001:4860:4860::8888");
    expect(r.insights.location.country_code).toBe("ZZ");
  });
  it("degrades confidence_level to 50 for IPv6 without GeoLite2", async () => {
    const r = await validateIpRich("2001:4860:4860::8888");
    expect(r.risk_assessment.confidence_level).toBe(50);
  });
  it("lists only ipaddr.js in data_sources for IPv6 without GeoLite2", async () => {
    const r = await validateIpRich("2001:4860:4860::8888");
    expect(r.data_sources).toEqual(["ipaddr.js"]);
  });
  it("recommends APPROVE for a valid public IPv6", async () => {
    const r = await validateIpRich("2001:4860:4860::8888");
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: ip-rich — locks current behavior, may include bugs", () => {
  it("full output for canonical public IP 8.8.8.8 (GeoLite2 absent)", async () => {
    const r = await validateIpRich("8.8.8.8");
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
