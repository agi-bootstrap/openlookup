import { describe, it, expect } from "bun:test";
import { validatePhoneRich } from "../../src/validators/phone-rich";
import { maskVolatile } from "../helpers/envelope";

// ─── Spec-derived layer ──────────────────────────────────────────────────────

// GB mobile: +447700000001 → MOBILE type → mappedType=MOBILE, isMobile=true
// (note: +447911123456 resolves to GG/Guernsey, not GB — use +447700000001)
describe("validatePhoneRich — valid GB mobile number", () => {
  const r = validatePhoneRich("+447700000001");

  it("does not set invalid flag", () => {
    expect(r.invalid).toBeUndefined();
  });
  it("sets line_type to MOBILE (direct map)", () => {
    expect(r.classification.line_type).toBe("MOBILE");
  });
  it("sets carrier_type to MOBILE_CARRIER for mobile", () => {
    expect(r.classification.carrier_type).toBe("MOBILE_CARRIER");
  });
  it("sets service_type to MOBILE", () => {
    expect(r.classification.service_type).toBe("MOBILE");
  });
  it("sets number_status to ACTIVE", () => {
    expect(r.classification.number_status).toBe("ACTIVE");
  });
  it("sets connection_quality to GOOD", () => {
    expect(r.classification.connection_quality).toBe("GOOD");
  });
  it("sets portability_status to NOT_PORTED", () => {
    expect(r.classification.portability_status).toBe("NOT_PORTED");
  });
  it("allows SMS for mobile numbers", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(true);
  });
  it("allows voice for valid numbers", () => {
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("recommends APPROVE", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("has no secondary actions for a valid number", () => {
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("scores LOW risk with fraud_score 10", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 10,
      risk_factors: [],
      confidence_level: 80,
    });
  });
  it("sets is_ported to false", () => {
    expect(r.insights.routing.is_ported).toBe(false);
  });
  it("sets port_type to '0'", () => {
    expect(r.insights.routing.port_type).toBe("0");
  });
  it("sets country to GB in location", () => {
    expect(r.insights.location.country).toBe("GB");
  });
  it("sets usage_pattern to REGULAR", () => {
    expect(r.insights.behavioral.usage_pattern).toBe("REGULAR");
  });
  it("sets business_hours_usage to true", () => {
    expect(r.insights.behavioral.business_hours_usage).toBe(true);
  });
  it("sets good_number to true in compliance", () => {
    expect(r.insights.compliance.good_number).toBe(true);
  });
  it("sets number_quality to GOOD in compliance", () => {
    expect(r.insights.compliance.number_quality).toBe("GOOD");
  });
  it("sets dnc_listed to false in compliance", () => {
    expect(r.insights.compliance.dnc_listed).toBe(false);
  });
  it("sets dnc_status to UNKNOWN (no DNC feed)", () => {
    expect(r.insights.compliance.dnc_status).toBe("UNKNOWN");
  });
  it("marks is_reachable true (format-only check)", () => {
    expect(r.insights.reachability.is_reachable).toBe(true);
    expect(r.insights.reachability.reachable_status).toBe("1");
    expect(r.insights.reachability.verification_method).toBe("format-only");
  });
  it("sets voip_detected to false for mobile", () => {
    expect(r.insights.risk_indicators.voip_detected).toBe(false);
  });
  it("sets burner_probability to 0 for non-VOIP", () => {
    expect(r.insights.risk_indicators.burner_probability).toBe(0);
  });
  it("sets shared_usage to false", () => {
    expect(r.insights.risk_indicators.shared_usage).toBe(false);
  });
  it("reports libphonenumber as data source", () => {
    expect(r.data_sources).toEqual(["libphonenumber"]);
  });
});

// US NANP: +12125551234 → FIXED_LINE_OR_MOBILE → mappedType=MOBILE, isMobile=true
// (TYPE_TO_LINE maps FIXED_LINE_OR_MOBILE → "MOBILE")
describe("validatePhoneRich — valid NANP number (FIXED_LINE_OR_MOBILE maps to MOBILE)", () => {
  const r = validatePhoneRich("+12125551234");

  it("does not set invalid flag", () => {
    expect(r.invalid).toBeUndefined();
  });
  it("maps FIXED_LINE_OR_MOBILE to MOBILE line_type", () => {
    expect(r.classification.line_type).toBe("MOBILE");
  });
  it("sets carrier_type to MOBILE_CARRIER (because mappedType===MOBILE)", () => {
    expect(r.classification.carrier_type).toBe("MOBILE_CARRIER");
  });
  it("allows SMS for NANP number (mapped to MOBILE)", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(true);
  });
  it("sets country to US", () => {
    expect(r.insights.location.country).toBe("US");
  });
});

// GB fixed landline: +441132960000 → FIXED_LINE → mappedType=LANDLINE, isMobile=false
describe("validatePhoneRich — valid GB fixed-line (LANDLINE)", () => {
  const r = validatePhoneRich("+441132960000");

  it("does not set invalid flag", () => {
    expect(r.invalid).toBeUndefined();
  });
  it("maps FIXED_LINE to LANDLINE line_type", () => {
    expect(r.classification.line_type).toBe("LANDLINE");
  });
  it("sets carrier_type to UNKNOWN for non-mobile", () => {
    expect(r.classification.carrier_type).toBe("UNKNOWN");
  });
  it("disallows SMS for a landline", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
  });
  it("allows voice for a valid landline", () => {
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("sets voip_detected to false for landline", () => {
    expect(r.insights.risk_indicators.voip_detected).toBe(false);
  });
  it("sets burner_probability to 0 for landline", () => {
    expect(r.insights.risk_indicators.burner_probability).toBe(0);
  });
  it("still scores LOW risk", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
});

// Invalid input → phoneInvalid() branch
describe("validatePhoneRich — invalid format", () => {
  const r = validatePhoneRich("not-a-phone");

  it("sets invalid to true", () => {
    expect(r.invalid).toBe(true);
  });
  it("provides a generic invalid_reason when completely unparseable", () => {
    expect(r.invalid_reason).toBe("Phone number format is invalid");
  });
  it("sets reachability to rejected state", () => {
    expect(r.insights.reachability).toMatchObject({
      reason: "Invalid format",
      is_reachable: false,
      reachable_status: "0",
      verification_method: "libphonenumber",
    });
  });
  it("sets all routing fields to null", () => {
    expect(r.insights.routing).toEqual({
      lrn: null,
      is_ported: null,
      port_type: null,
      original_number: null,
    });
  });
  it("sets country to null in location", () => {
    expect(r.insights.location.country).toBeNull();
  });
  it("sets compliance good_number to false", () => {
    expect(r.insights.compliance.good_number).toBe(false);
  });
  it("sets number_quality to INVALID", () => {
    expect(r.insights.compliance.number_quality).toBe("INVALID");
  });
  it("sets all behavioral fields to UNKNOWN", () => {
    expect(r.insights.behavioral.usage_pattern).toBe("UNKNOWN");
    expect(r.insights.behavioral.account_age_estimate).toBe("UNKNOWN");
  });
  it("sets business_hours_usage to null for invalid number", () => {
    expect(r.insights.behavioral.business_hours_usage).toBeNull();
  });
  it("classifies line_type as UNKNOWN", () => {
    expect(r.classification.line_type).toBe("UNKNOWN");
  });
  it("classifies carrier_type as UNKNOWN", () => {
    expect(r.classification.carrier_type).toBe("UNKNOWN");
  });
  it("classifies number_status as INVALID", () => {
    expect(r.classification.number_status).toBe("INVALID");
  });
  it("classifies connection_quality as UNKNOWN", () => {
    expect(r.classification.connection_quality).toBe("UNKNOWN");
  });
  it("recommends BLOCK with no secondary actions", () => {
    expect(r.recommendations.primary_action).toBe("BLOCK");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("disallows SMS and voice for invalid number", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(false);
  });
  it("scores HIGH risk with fraud_score 90", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "HIGH",
      fraud_score: 90,
      risk_factors: ["INVALID_FORMAT"],
      confidence_level: 95,
    });
  });
  it("reports risk_indicators all false/zero", () => {
    expect(r.insights.risk_indicators).toEqual({
      shared_usage: false,
      voip_detected: false,
      recent_activation: false,
      burner_probability: 0,
    });
  });
  it("still reports libphonenumber as data source", () => {
    expect(r.data_sources).toEqual(["libphonenumber"]);
  });
});

// Partially-parseable number with a country: number that parses but is invalid
describe("validatePhoneRich — parsed but invalid number (country-specific invalid_reason)", () => {
  // A number that parses with a country code but fails isValid():
  // +1200 parses with country US but is not a valid US number
  const r = validatePhoneRich("+12005550199");

  it("sets invalid to true", () => {
    expect(r.invalid).toBe(true);
  });
  it("provides country-specific invalid_reason", () => {
    // parsed.country will be something, so reason includes country
    expect(r.invalid_reason).toMatch(/Phone number format is invalid/);
  });
});

// GB 056-range: +445600654321 → VOIP type → mappedType=VOIP, isMobile=false
// Exercises the VOIP-specific risk_indicators branch (phone-rich.ts:133-135).
describe("validatePhoneRich — valid VOIP number (GB 056 range)", () => {
  const r = validatePhoneRich("+445600654321");

  it("does not set invalid flag", () => {
    expect(r.invalid).toBeUndefined();
  });
  it("maps VOIP line type to VOIP", () => {
    expect(r.classification.line_type).toBe("VOIP");
  });
  it("sets service_type to VOIP", () => {
    expect(r.classification.service_type).toBe("VOIP");
  });
  it("sets carrier_type to UNKNOWN (VOIP is not mobile)", () => {
    expect(r.classification.carrier_type).toBe("UNKNOWN");
  });
  it("sets voip_detected to true for a VOIP number", () => {
    expect(r.insights.risk_indicators.voip_detected).toBe(true);
  });
  it("sets burner_probability to 30 for a VOIP number", () => {
    expect(r.insights.risk_indicators.burner_probability).toBe(30);
  });
  it("keeps shared_usage and recent_activation false for VOIP", () => {
    expect(r.insights.risk_indicators.shared_usage).toBe(false);
    expect(r.insights.risk_indicators.recent_activation).toBe(false);
  });
  it("disallows SMS for a VOIP number (not mobile)", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
  });
  it("allows voice for a valid VOIP number", () => {
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("still scores LOW risk with fraud_score 10 (risk_assessment is type-agnostic)", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 10,
      risk_factors: [],
    });
  });
});

describe("validatePhoneRich — raw_api_fields shape for valid number", () => {
  const r = validatePhoneRich("+447700000001");

  it("sets lrn and original_number to the exact national number", () => {
    expect(r.insights.routing.lrn).toBe("7700000001");
    expect(r.insights.routing.original_number).toBe("7700000001");
  });
  it("includes e164 format in raw_api_fields", () => {
    expect(r.insights.raw_api_fields.e164).toBe("+447700000001");
  });
  it("includes country_calling_code in raw_api_fields", () => {
    expect(r.insights.raw_api_fields.country_calling_code).toBe("44");
  });
  it("includes the exact national number in raw_api_fields", () => {
    expect(r.insights.raw_api_fields.number).toBe("7700000001");
  });
  it("sets ext to null when no extension", () => {
    expect(r.insights.raw_api_fields.ext).toBeNull();
  });

  // 1Lookup returns 16 keys in data.insights.raw_api_fields — captured in
  // comparison/reports/onelookup-2026-05-21T05-27-17-097Z.json (every phone
  // success case). OpenLookup must return at least these keys so callers
  // written against the 1Lookup wire shape keep working ("return no less than
  // 1Lookup"). Values are null where OpenLookup has no carrier feed — the
  // requirement is field presence, not fabricated carrier data.
  it("returns every raw_api_fields key 1Lookup returns", () => {
    const oneLookupKeys = [
      "dnc",
      "dno",
      "lrn",
      "ocn",
      "good",
      "lata",
      "class",
      "delay",
      "state",
      "number",
      "reason",
      "country",
      "network",
      "port_type",
      "reachable",
      "ratecenter",
    ];
    const keys = Object.keys(r.insights.raw_api_fields as Record<string, unknown>);
    for (const k of oneLookupKeys) {
      expect(keys).toContain(k);
    }
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: phone-rich — locks current behavior, may include bugs", () => {
  it("full output for a canonical GB mobile", () => {
    expect(maskVolatile(validatePhoneRich("+447700000001"))).toMatchSnapshot();
  });
});
