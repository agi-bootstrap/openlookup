import { describe, it, expect } from "bun:test";
import { mnpLookup } from "../../src/validators/mnp";
import { maskVolatile } from "../helpers/envelope";

// MNP always reports porting_status=UNKNOWN (no carrier API).
// The key branches are: valid mobile, valid non-mobile, invalid input.
// The distinction between mobile and non-mobile shows up only in number_info.line_type,
// not in portability or risk fields (both valid numbers get APPROVE + LOW risk).

describe("mnpLookup — valid mobile number", () => {
  const r = mnpLookup("+447700000001"); // GB MOBILE, valid
  it("reports porting_status UNKNOWN with all portability fields null", () => {
    expect(r.insights.portability).toEqual({
      is_ported: null,
      porting_status: "UNKNOWN",
      port_date: null,
      original_carrier: null,
      current_carrier: null,
      port_type: null,
    });
  });
  it("populates number_info with correct country and mobile line_type", () => {
    expect(r.insights.number_info).toEqual({
      country: "GB",
      line_type: "MOBILE",
      national_number: "7700000001",
      e164: "+447700000001",
    });
  });
  it("classifies portability_status as UNKNOWN and port_history as UNAVAILABLE", () => {
    expect(r.classification).toEqual({
      portability_status: "UNKNOWN",
      port_history: "UNAVAILABLE",
    });
  });
  it("recommends APPROVE with no secondary actions", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("user_message notes porting DB not consulted", () => {
    expect(r.recommendations.user_message).toBe(
      "Number format valid; porting database not consulted.",
    );
  });
  it("treats_as_ported is false", () => {
    expect(r.recommendations.business_rules.treat_as_ported).toBe(false);
  });
  it("scores LOW risk with fraud_score 10 and no risk factors", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 10,
      risk_factors: [],
      confidence_level: 40,
    });
  });
  it("reports libphonenumber as the only data source", () => {
    expect(r.data_sources).toEqual(["libphonenumber"]);
  });
});

describe("mnpLookup — valid non-mobile number (FIXED_LINE_OR_MOBILE)", () => {
  const r = mnpLookup("+12125551234"); // US FIXED_LINE_OR_MOBILE, valid
  it("still reports porting_status UNKNOWN", () => {
    expect(r.insights.portability.porting_status).toBe("UNKNOWN");
  });
  it("populates number_info with FIXED_LINE_OR_MOBILE line_type", () => {
    expect(r.insights.number_info).toEqual({
      country: "US",
      line_type: "FIXED_LINE_OR_MOBILE",
      national_number: "2125551234",
      e164: "+12125551234",
    });
  });
  it("recommends APPROVE for a valid non-mobile number too", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("still scores LOW risk", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
    expect(r.risk_assessment.fraud_score).toBe(10);
  });
});

describe("mnpLookup — valid fixed-line number (FIXED_LINE)", () => {
  const r = mnpLookup("+441132960000"); // GB FIXED_LINE, valid
  it("populates number_info with FIXED_LINE line_type", () => {
    expect(r.insights.number_info.line_type).toBe("FIXED_LINE");
    expect(r.insights.number_info.country).toBe("GB");
    expect(r.insights.number_info.e164).toBe("+441132960000");
  });
  it("recommends APPROVE", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("scores LOW risk", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
});

describe("mnpLookup — invalid format", () => {
  const r = mnpLookup("not-a-number");
  it("portability section is still UNKNOWN (not rejected)", () => {
    expect(r.insights.portability).toEqual({
      is_ported: null,
      porting_status: "UNKNOWN",
      port_date: null,
      original_carrier: null,
      current_carrier: null,
      port_type: null,
    });
  });
  it("number_info has null fields for unparseable input", () => {
    expect(r.insights.number_info).toEqual({
      country: null,
      line_type: "UNKNOWN",
      national_number: null,
      e164: null,
    });
  });
  it("classifies portability as UNKNOWN", () => {
    expect(r.classification).toEqual({
      portability_status: "UNKNOWN",
      port_history: "UNAVAILABLE",
    });
  });
  it("recommends BLOCK for invalid input", () => {
    expect(r.recommendations.primary_action).toBe("BLOCK");
  });
  it("user_message describes invalid format", () => {
    expect(r.recommendations.user_message).toBe("Invalid number format.");
  });
  it("treat_as_ported remains false", () => {
    expect(r.recommendations.business_rules.treat_as_ported).toBe(false);
  });
  it("scores HIGH risk with INVALID_FORMAT factor", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "HIGH",
      fraud_score: 80,
      risk_factors: ["INVALID_FORMAT"],
      confidence_level: 40,
    });
  });
});

describe("characterization: mnp — locks current behavior, may include bugs", () => {
  it("full output for a canonical GB mobile", () => {
    expect(maskVolatile(mnpLookup("+447700000001"))).toMatchSnapshot();
  });
});
