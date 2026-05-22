import { describe, it, expect } from "bun:test";
import { ntLookup } from "../../src/validators/nt";
import { maskVolatile } from "../helpers/envelope";

// ntLookup maps libphonenumber getType() → a display type via TYPE_TO_LINE:
//   MOBILE            → MOBILE
//   FIXED_LINE        → LANDLINE
//   FIXED_LINE_OR_MOBILE → MOBILE_OR_LANDLINE
//   TOLL_FREE         → TOLL_FREE
//   PREMIUM_RATE      → PREMIUM_RATE
//   undefined/missing → UNKNOWN (invalid or unrecognized)
//
// Risk: valid PREMIUM_RATE → fraud_score 40; all others valid → 10; invalid → 80.
// sms_allowed only for MOBILE; voice_allowed for valid && type != PREMIUM_RATE.

describe("ntLookup — MOBILE number (GB +447700000001)", () => {
  const r = ntLookup("+447700000001");
  it("maps type to MOBILE with correct boolean flags", () => {
    expect(r.insights.number_type).toEqual({
      type: "MOBILE",
      is_mobile: true,
      is_landline: false,
      is_voip: false,
      is_toll_free: false,
      is_premium: false,
    });
  });
  it("populates validation with valid_format true and correct country", () => {
    expect(r.insights.validation).toMatchObject({
      valid_format: true,
      possible: true,
      country: "GB",
      country_calling_code: "44",
      e164: "+447700000001",
    });
  });
  it("classifies line_type as MOBILE with E.164_VALID format", () => {
    expect(r.classification).toEqual({
      line_type: "MOBILE",
      number_format: "E.164_VALID",
    });
  });
  it("recommends APPROVE", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
    expect(r.recommendations.secondary_actions).toEqual([]);
    expect(r.recommendations.user_message).toBe("Number type identified.");
  });
  it("allows SMS and voice for mobile", () => {
    expect(r.recommendations.business_rules).toEqual({
      sms_allowed: true,
      voice_allowed: true,
    });
  });
  it("scores LOW risk with fraud_score 10", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 10,
      risk_factors: [],
      confidence_level: 90,
    });
  });
  it("reports libphonenumber as the only data source", () => {
    expect(r.data_sources).toEqual(["libphonenumber"]);
  });
});

describe("ntLookup — LANDLINE number (GB +441132960000)", () => {
  const r = ntLookup("+441132960000");
  it("maps FIXED_LINE to LANDLINE", () => {
    expect(r.insights.number_type.type).toBe("LANDLINE");
    expect(r.insights.number_type.is_mobile).toBe(false);
    expect(r.insights.number_type.is_landline).toBe(true);
  });
  it("classifies line_type as LANDLINE", () => {
    expect(r.classification.line_type).toBe("LANDLINE");
    expect(r.classification.number_format).toBe("E.164_VALID");
  });
  it("disallows SMS but allows voice for landline", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("recommends APPROVE for a valid landline", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("scores LOW risk", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.fraud_score).toBe(10);
  });
});

describe("ntLookup — MOBILE_OR_LANDLINE number (US +12125551234)", () => {
  const r = ntLookup("+12125551234");
  it("maps FIXED_LINE_OR_MOBILE to MOBILE_OR_LANDLINE", () => {
    expect(r.insights.number_type.type).toBe("MOBILE_OR_LANDLINE");
    expect(r.insights.number_type.is_mobile).toBe(false);
    expect(r.insights.number_type.is_landline).toBe(false);
  });
  it("classifies line_type as MOBILE_OR_LANDLINE", () => {
    expect(r.classification.line_type).toBe("MOBILE_OR_LANDLINE");
  });
  it("disallows SMS for ambiguous type", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
  });
  it("allows voice for an ambiguous but valid number", () => {
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("recommends APPROVE", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("scores LOW risk", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.fraud_score).toBe(10);
  });
});

describe("ntLookup — TOLL_FREE number (US +18005551234)", () => {
  const r = ntLookup("+18005551234");
  it("maps TOLL_FREE to TOLL_FREE", () => {
    expect(r.insights.number_type.type).toBe("TOLL_FREE");
    expect(r.insights.number_type.is_toll_free).toBe(true);
    expect(r.insights.number_type.is_mobile).toBe(false);
    expect(r.insights.number_type.is_landline).toBe(false);
  });
  it("classifies line_type as TOLL_FREE", () => {
    expect(r.classification.line_type).toBe("TOLL_FREE");
  });
  it("disallows SMS but allows voice for toll-free", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("recommends APPROVE", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("scores LOW risk with standard fraud_score 10", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.fraud_score).toBe(10);
  });
  it("sets is_toll_free true and is_premium false", () => {
    expect(r.insights.number_type.is_premium).toBe(false);
  });
});

describe("ntLookup — PREMIUM_RATE number (US +19005551234)", () => {
  const r = ntLookup("+19005551234");
  it("maps PREMIUM_RATE to PREMIUM_RATE", () => {
    expect(r.insights.number_type.type).toBe("PREMIUM_RATE");
    expect(r.insights.number_type.is_premium).toBe(true);
    expect(r.insights.number_type.is_mobile).toBe(false);
    expect(r.insights.number_type.is_landline).toBe(false);
    expect(r.insights.number_type.is_toll_free).toBe(false);
  });
  it("classifies line_type as PREMIUM_RATE", () => {
    expect(r.classification.line_type).toBe("PREMIUM_RATE");
  });
  it("disallows both SMS and voice for premium-rate", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(false);
  });
  it("recommends APPROVE even for premium-rate (format is valid)", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("scores elevated fraud_score 40 (not 10) for premium-rate", () => {
    expect(r.risk_assessment.fraud_score).toBe(40);
  });
  it("still classifies risk_level as LOW despite elevated score", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("has no risk_factors even for premium-rate (valid format)", () => {
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
});

// GB 056 numbers (e.g. +445600654321) are the VOIP range under libphonenumber-js.
// US/CA numbers never type as VOIP — they collapse to FIXED_LINE_OR_MOBILE — so a
// GB 056 number is the reliable input for exercising the VOIP branch.
describe("ntLookup — VOIP number (GB +445600654321)", () => {
  const r = ntLookup("+445600654321");
  it("maps VOIP to VOIP with is_voip=true", () => {
    expect(r.insights.number_type).toEqual({
      type: "VOIP",
      is_mobile: false,
      is_landline: false,
      is_voip: true,
      is_toll_free: false,
      is_premium: false,
    });
  });
  it("classifies line_type as VOIP with E.164_VALID format", () => {
    expect(r.classification).toEqual({
      line_type: "VOIP",
      number_format: "E.164_VALID",
    });
  });
  it("disallows SMS but allows voice for VOIP", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("recommends APPROVE for a valid VOIP number", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("scores LOW risk with standard fraud_score 10 (VOIP is not premium-rate)", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.fraud_score).toBe(10);
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
  it("reports GB as country and valid_format true", () => {
    expect(r.insights.validation.country).toBe("GB");
    expect(r.insights.validation.valid_format).toBe(true);
  });
});

describe("ntLookup — invalid format", () => {
  const r = ntLookup("not-a-number");
  it("maps to UNKNOWN type with all booleans false", () => {
    expect(r.insights.number_type).toEqual({
      type: "UNKNOWN",
      is_mobile: false,
      is_landline: false,
      is_voip: false,
      is_toll_free: false,
      is_premium: false,
    });
  });
  it("marks valid_format false and possible false", () => {
    expect(r.insights.validation.valid_format).toBe(false);
    expect(r.insights.validation.possible).toBe(false);
  });
  it("sets e164 and national to null for unparseable input", () => {
    expect(r.insights.validation.e164).toBeNull();
    expect(r.insights.validation.national).toBeNull();
    expect(r.insights.validation.country).toBeNull();
    expect(r.insights.validation.country_calling_code).toBeNull();
  });
  it("classifies line_type as UNKNOWN and number_format as INVALID", () => {
    expect(r.classification).toEqual({
      line_type: "UNKNOWN",
      number_format: "INVALID",
    });
  });
  it("recommends BLOCK for invalid format", () => {
    expect(r.recommendations.primary_action).toBe("BLOCK");
    expect(r.recommendations.user_message).toBe("Invalid number format.");
  });
  it("disallows both SMS and voice for invalid number", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(false);
  });
  it("scores HIGH risk with INVALID_FORMAT factor", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "HIGH",
      fraud_score: 80,
      risk_factors: ["INVALID_FORMAT"],
      confidence_level: 90,
    });
  });
});

describe("characterization: nt — locks current behavior, may include bugs", () => {
  it("full output for a canonical GB mobile", () => {
    expect(maskVolatile(ntLookup("+447700000001"))).toMatchSnapshot();
  });
});
