import { describe, it, expect } from "bun:test";
import { reverseIpAppend } from "../../src/validators/reverse-ip-append";
import { maskVolatile } from "../helpers/envelope";

// ─── Spec-derived layer ──────────────────────────────────────────────────────
//
// reverseIpAppend(ip) wraps validateIpRich(ip) and always adds:
//   - insights.contacts (empty stub — no paid feed wired)
//   - classification.append_status = "NO_CONTACTS_FOUND"
//   - credits_cost: 0  (success-based billing: no contact found = no charge)
//
// Branches from the underlying validateIpRich:
//   A. Invalid IP  → base returns invalid=true block
//   B. Private IP  → base returns PRIVATE_NETWORK block
//   C. Public IP   → base returns RESIDENTIAL_OR_BUSINESS block
//       (GeoLite2 absent in test env → country_code: "ZZ", confidence_level: 50)

// ─── Branch A: Invalid IP ────────────────────────────────────────────────────
//
// Note: reverseIpAppend does NOT propagate `invalid`/`invalid_reason` from
// validateIpRich into the outer result. It builds its own fixed shape and
// spreads only base.classification (which includes connection_type: "INVALID"),
// base.recommendations, base.risk_assessment, and base.data_sources.
// The `invalid` and `invalid_reason` fields live only on the inner
// ip_intelligence block (base.insights), accessible via insights.ip_intelligence.

describe("reverseIpAppend — invalid IP format (empty string)", () => {
  it("sets append_status to NO_CONTACTS_FOUND", async () => {
    const result = await reverseIpAppend("");
    expect(result.classification.append_status).toBe("NO_CONTACTS_FOUND");
  });
  it("sets credits_cost to 0 for invalid IP", async () => {
    const result = await reverseIpAppend("");
    expect(result.credits_cost).toBe(0);
  });
  it("does NOT expose invalid at the top level (reverseIpAppend builds its own shape)", async () => {
    // reverseIpAppend spreads only classification/recommendations/risk/data_sources from base;
    // invalid and invalid_reason are not forwarded to the outer result.
    const result = await reverseIpAppend("");
    expect((result as any).invalid).toBeUndefined();
  });
  it("sets classification.connection_type to INVALID (propagated from validateIpRich)", async () => {
    const result = await reverseIpAppend("");
    expect(result.classification.connection_type).toBe("INVALID");
  });
  it("sets ip_intelligence to the null-block insights from validateIpRich", async () => {
    const result = await reverseIpAppend("");
    // validateIpRich returns all insight sub-blocks as null for invalid IP
    expect(result.insights.ip_intelligence.network).toBeNull();
    expect(result.insights.ip_intelligence.location).toBeNull();
    expect(result.insights.ip_intelligence.security).toBeNull();
    expect(result.insights.ip_intelligence.geographic).toBeNull();
    expect(result.insights.ip_intelligence.usage_patterns).toBeNull();
  });
  it("has an empty contacts.emails array", async () => {
    const result = await reverseIpAppend("");
    expect(result.insights.contacts.emails).toEqual([]);
  });
  it("has an empty contacts.phones array", async () => {
    const result = await reverseIpAppend("");
    expect(result.insights.contacts.phones).toEqual([]);
  });
  it("has an empty contacts.social_profiles array", async () => {
    const result = await reverseIpAppend("");
    expect(result.insights.contacts.social_profiles).toEqual([]);
  });
  it("sets contacts.company to null", async () => {
    const result = await reverseIpAppend("");
    expect(result.insights.contacts.company).toBeNull();
  });
  it("sets contacts.note to the expected stub message", async () => {
    const result = await reverseIpAppend("");
    expect(result.insights.contacts.note).toBe(
      "No reverse-IP contact data source wired (paid feeds required)",
    );
  });
  it("propagates risk_assessment.risk_level HIGH from validateIpRich for invalid IP", async () => {
    const result = await reverseIpAppend("");
    expect(result.risk_assessment.risk_level).toBe("HIGH");
    expect(result.risk_assessment.fraud_score).toBe(90);
    expect(result.risk_assessment.risk_factors).toContain("INVALID_FORMAT");
  });
  it("propagates recommendations.primary_action BLOCK for invalid IP", async () => {
    const result = await reverseIpAppend("");
    expect(result.recommendations.primary_action).toBe("BLOCK");
  });
  it("propagates data_sources from validateIpRich", async () => {
    const result = await reverseIpAppend("");
    expect(result.data_sources).toEqual(["ipaddr.js"]);
  });
});

describe("reverseIpAppend — invalid IP format (non-IP string)", () => {
  it("does NOT set invalid at the top level for non-IP string", async () => {
    // Same as above: reverseIpAppend does not forward invalid from the base
    const result = await reverseIpAppend("not-an-ip");
    expect((result as any).invalid).toBeUndefined();
  });
  it("sets classification.connection_type to INVALID for non-IP string", async () => {
    const result = await reverseIpAppend("not-an-ip");
    expect(result.classification.connection_type).toBe("INVALID");
  });
  it("sets append_status to NO_CONTACTS_FOUND for non-IP string", async () => {
    const result = await reverseIpAppend("not-an-ip");
    expect(result.classification.append_status).toBe("NO_CONTACTS_FOUND");
  });
  it("sets credits_cost to 0 for non-IP string", async () => {
    const result = await reverseIpAppend("not-an-ip");
    expect(result.credits_cost).toBe(0);
  });
});

// ─── Branch B: Private IP ────────────────────────────────────────────────────

describe("reverseIpAppend — private IP (192.168.1.1)", () => {
  it("sets append_status to NO_CONTACTS_FOUND", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(result.classification.append_status).toBe("NO_CONTACTS_FOUND");
  });
  it("sets credits_cost to 0 for private IP", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(result.credits_cost).toBe(0);
  });
  it("does NOT set invalid flag for a private IP (it is a valid IP)", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect((result as any).invalid).toBeUndefined();
  });
  it("propagates classification fields from validateIpRich (private branch)", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(result.classification.service_type).toBe("PRIVATE_NETWORK");
    expect(result.classification.connection_type).toBe("PRIVATE");
    expect(result.classification.organization_type).toBe("PRIVATE");
    expect(result.classification.anonymity_level).toBe("NONE");
    // append_status added by reverseIpAppend wrapping
    expect(result.classification.append_status).toBe("NO_CONTACTS_FOUND");
  });
  it("propagates risk_assessment LOW with PRIVATE_IP factor", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(result.risk_assessment.risk_level).toBe("LOW");
    expect(result.risk_assessment.fraud_score).toBe(5);
    expect(result.risk_assessment.risk_factors).toContain("PRIVATE_IP");
  });
  it("propagates recommendations.primary_action REVIEW for private IP", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(result.recommendations.primary_action).toBe("REVIEW");
  });
  it("wraps the base ip_intelligence under insights.ip_intelligence", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(result.insights.ip_intelligence).toBeDefined();
    // The private branch sets location.country_code to "XX"
    expect(result.insights.ip_intelligence.location.country_code).toBe("XX");
  });
  it("sets contacts block as empty stub for private IP", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(result.insights.contacts).toEqual({
      company: null,
      employee_count: null,
      industry: null,
      primary_contact: null,
      emails: [],
      phones: [],
      social_profiles: [],
      note: "No reverse-IP contact data source wired (paid feeds required)",
    });
  });
});

// ─── Branch C: Public IP (GeoLite2 absent in test env → degraded geo) ────────

describe("reverseIpAppend — public IP (8.8.8.8, GeoLite2 absent in test env)", () => {
  it("sets append_status to NO_CONTACTS_FOUND", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.classification.append_status).toBe("NO_CONTACTS_FOUND");
  });
  it("sets credits_cost to 0 for public IP (no contacts found)", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.credits_cost).toBe(0);
  });
  it("does NOT set invalid flag for a valid public IP", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect((result as any).invalid).toBeUndefined();
  });
  it("propagates classification RESIDENTIAL_OR_BUSINESS from validateIpRich", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.classification.service_type).toBe("RESIDENTIAL_OR_BUSINESS");
    expect(result.classification.connection_type).toBe("BROADBAND");
  });
  it("propagates recommendations.primary_action APPROVE for public IP", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.recommendations.primary_action).toBe("APPROVE");
  });
  it("wraps the base insights as ip_intelligence", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.insights.ip_intelligence).toBeDefined();
    // Without GeoLite2, country_code is "ZZ"
    expect(result.insights.ip_intelligence.location.country_code).toBe("ZZ");
  });
  it("has GeoLite2-degraded confidence_level of 50 for public IP without DB", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.risk_assessment.confidence_level).toBe(50);
  });
  it("lists only ipaddr.js in data_sources when GeoLite2 is absent", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.data_sources).toEqual(["ipaddr.js"]);
  });
  it("sets empty contacts stub for public IP", async () => {
    const result = await reverseIpAppend("8.8.8.8");
    expect(result.insights.contacts).toEqual({
      company: null,
      employee_count: null,
      industry: null,
      primary_contact: null,
      emails: [],
      phones: [],
      social_profiles: [],
      note: "No reverse-IP contact data source wired (paid feeds required)",
    });
  });
});

describe("reverseIpAppend — public IPv6 (2001:4860:4860::8888, GeoLite2 absent)", () => {
  it("sets append_status to NO_CONTACTS_FOUND for IPv6", async () => {
    const result = await reverseIpAppend("2001:4860:4860::8888");
    expect(result.classification.append_status).toBe("NO_CONTACTS_FOUND");
  });
  it("sets credits_cost to 0 for IPv6 public IP", async () => {
    const result = await reverseIpAppend("2001:4860:4860::8888");
    expect(result.credits_cost).toBe(0);
  });
  it("does not set invalid for a valid IPv6 address", async () => {
    const result = await reverseIpAppend("2001:4860:4860::8888");
    expect((result as any).invalid).toBeUndefined();
  });
  it("degrades to country_code ZZ without GeoLite2 for IPv6", async () => {
    const result = await reverseIpAppend("2001:4860:4860::8888");
    expect(result.insights.ip_intelligence.location.country_code).toBe("ZZ");
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: reverse-ip-append — locks current behavior, may include bugs", () => {
  it("full output for canonical private IP (192.168.1.1)", async () => {
    const result = await reverseIpAppend("192.168.1.1");
    expect(maskVolatile(result)).toMatchSnapshot();
  });
});
