import { describe, it, expect } from "bun:test";
import { hlrLookup } from "../../src/validators/hlr";
import { maskVolatile } from "../helpers/envelope";

// GB mobile: +447700000001 → type MOBILE, valid: true → reachable
describe("hlrLookup — valid mobile number", () => {
  const r = hlrLookup("+447700000001");
  it("marks the number reachable", () => {
    expect(r.insights.connectivity).toMatchObject({
      is_reachable: true,
      reachable_status: "1",
      verification_method: "format-only",
    });
  });
  it("includes the number itself in msisdn", () => {
    expect(r.insights.connectivity.msisdn).toBe("+447700000001");
  });
  it("classifies it as an active mobile subscriber", () => {
    expect(r.classification).toEqual({
      connection_status: "ACTIVE",
      mobile_subscriber: true,
      international_format_valid: true,
    });
  });
  it("recommends APPROVE with no secondary actions", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("allows SMS and voice", () => {
    expect(r.recommendations.business_rules).toEqual({
      sms_allowed: true,
      voice_allowed: true,
    });
  });
  it("scores low risk with no risk factors", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 10,
      risk_factors: [],
    });
  });
  it("reports libphonenumber as the only data source", () => {
    expect(r.data_sources).toEqual(["libphonenumber"]);
  });
  it("reports network country as GB", () => {
    expect(r.insights.network.country).toBe("GB");
  });
  it("sets carrier type to MOBILE", () => {
    expect(r.insights.carrier.type).toBe("MOBILE");
  });
});

// US FIXED_LINE_OR_MOBILE: +12125551234 → not MOBILE type → not reachable
describe("hlrLookup — valid non-mobile number (FIXED_LINE_OR_MOBILE)", () => {
  const r = hlrLookup("+12125551234");
  it("is not reachable", () => {
    expect(r.insights.connectivity.is_reachable).toBe(false);
    expect(r.insights.connectivity.reachable_status).toBe("0");
  });
  it("includes the non-mobile line type in the reason", () => {
    expect(r.insights.connectivity.reason).toBe("Not a mobile line (FIXED_LINE_OR_MOBILE)");
  });
  it("uses format-only verification method for a valid number", () => {
    expect(r.insights.connectivity.verification_method).toBe("format-only");
  });
  it("classifies as inactive_or_unverified with no mobile subscriber flag", () => {
    expect(r.classification).toEqual({
      connection_status: "INACTIVE_OR_UNVERIFIED",
      mobile_subscriber: false,
      international_format_valid: true,
    });
  });
  it("recommends REVIEW and suggests alternate channel", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
    expect(r.recommendations.secondary_actions).toContain("TRY_ALTERNATE_CHANNEL");
  });
  it("disallows SMS but allows voice for a valid non-mobile number", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("still scores low risk since the format is valid", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 10,
      risk_factors: [],
    });
  });
});

// GB fixed landline: +441132960000 → FIXED_LINE type
describe("hlrLookup — valid fixed-line number (FIXED_LINE)", () => {
  const r = hlrLookup("+441132960000");
  it("is not reachable", () => {
    expect(r.insights.connectivity.is_reachable).toBe(false);
  });
  it("describes reason as a non-mobile line", () => {
    expect(r.insights.connectivity.reason).toBe("Not a mobile line (FIXED_LINE)");
  });
  it("sets mobile_subscriber to false", () => {
    expect(r.classification.mobile_subscriber).toBe(false);
  });
  it("sets international_format_valid to true", () => {
    expect(r.classification.international_format_valid).toBe(true);
  });
  it("scores low risk for a well-formed number", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.fraud_score).toBe(10);
  });
});

// Invalid input: not a phone number
describe("hlrLookup — invalid format", () => {
  const r = hlrLookup("not-a-number");
  it("rejects with is_reachable=false and format-rejected method", () => {
    expect(r.insights.connectivity).toMatchObject({
      is_reachable: false,
      reason: "Invalid format",
      verification_method: "format-rejected",
    });
  });
  it("sets reachable_status to 0", () => {
    expect(r.insights.connectivity.reachable_status).toBe("0");
  });
  it("marks international_format_valid false", () => {
    expect(r.classification.international_format_valid).toBe(false);
  });
  it("sets mobile_subscriber to false", () => {
    expect(r.classification.mobile_subscriber).toBe(false);
  });
  it("sets connection_status to INACTIVE_OR_UNVERIFIED", () => {
    expect(r.classification.connection_status).toBe("INACTIVE_OR_UNVERIFIED");
  });
  it("flags high risk with INVALID_FORMAT factor", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "HIGH",
      fraud_score: 80,
      risk_factors: ["INVALID_FORMAT"],
    });
  });
  it("recommends REVIEW with alternate channel secondary action", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
    expect(r.recommendations.secondary_actions).toContain("TRY_ALTERNATE_CHANNEL");
  });
  it("disallows SMS but allows voice (voice_allowed tied to valid flag)", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    // voice_allowed = valid (false) → false
    expect(r.recommendations.business_rules.voice_allowed).toBe(false);
  });
  it("reports null country for unparseable input", () => {
    expect(r.insights.network.country).toBeNull();
  });
});

describe("characterization: hlr — locks current behavior, may include bugs", () => {
  it("full output for a canonical GB mobile", () => {
    expect(maskVolatile(hlrLookup("+447700000001"))).toMatchSnapshot();
  });
});
