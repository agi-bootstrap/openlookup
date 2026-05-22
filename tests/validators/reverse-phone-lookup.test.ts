import { describe, it, expect } from "bun:test";
import { reversePhoneLookup } from "../../src/validators/reverse-phone-lookup";
import { maskVolatile } from "../helpers/envelope";

// ─── Spec-derived layer ──────────────────────────────────────────────────────
//
// reversePhoneLookup(phone) is a stub: no real CNAM/people-search data feed.
// It always returns match.found=false with credits_cost=0.
//
// Branches:
//   A. Valid mobile number     → phone_metadata.valid_format=true, country set,
//                                e164 formatted, line_type from libphonenumber
//   B. Valid non-mobile number → valid_format=true, line_type FIXED_LINE etc.
//   C. Invalid number          → valid_format=false, country=null, e164=null
//
// Invariants across ALL branches (stub behavior):
//   - classification: { lookup_status: "NO_DATA", match_quality: "NONE" }
//   - recommendations.primary_action: "ENRICH"
//   - recommendations.secondary_actions: ["TRY_OTHER_IDENTIFIER"]
//   - risk_assessment: { risk_level: "LOW", fraud_score: 0, risk_factors: [], confidence_level: 100 }
//   - data_sources: ["libphonenumber"]
//   - credits_cost: 0

// ─── Shared constants ─────────────────────────────────────────────────────────

const STUB_MATCH = {
  found: false,
  match_confidence: 0,
  match_type: "NO_MATCH",
  note: "No reverse-phone data source wired (paid feed required)",
};

const STUB_CONTACT = {
  name: null,
  first_name: null,
  last_name: null,
  addresses: [],
  emails: [],
  date_of_birth: null,
  age_range: null,
  relatives: [],
  social_profiles: [],
};

const STUB_RISK = {
  risk_level: "LOW",
  fraud_score: 0,
  risk_factors: [],
  confidence_level: 100,
};

// ─── Branch A: Valid mobile number (GB +447700000001) ────────────────────────

describe("reversePhoneLookup — valid GB mobile number (+447700000001)", () => {
  const r = reversePhoneLookup("+447700000001");

  it("does not set invalid flag", () => {
    expect((r as any).invalid).toBeUndefined();
  });
  it("sets phone_metadata.valid_format to true", () => {
    expect(r.insights.phone_metadata.valid_format).toBe(true);
  });
  it("sets phone_metadata.country to GB", () => {
    expect(r.insights.phone_metadata.country).toBe("GB");
  });
  it("sets phone_metadata.e164 to the E.164 format", () => {
    expect(r.insights.phone_metadata.e164).toBe("+447700000001");
  });
  it("sets phone_metadata.line_type to MOBILE", () => {
    expect(r.insights.phone_metadata.line_type).toBe("MOBILE");
  });
  it("sets phone_metadata.carrier to null (no carrier feed)", () => {
    expect(r.insights.phone_metadata.carrier).toBeNull();
  });
  it("returns contact block with all-null/empty-array fields (no contact found)", () => {
    expect(r.insights.contact).toEqual(STUB_CONTACT);
  });
  it("returns match.found=false (stub has no data broker)", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("returns match.match_confidence=0", () => {
    expect(r.insights.match.match_confidence).toBe(0);
  });
  it("returns match.match_type NO_MATCH", () => {
    expect(r.insights.match.match_type).toBe("NO_MATCH");
  });
  it("returns match.note about missing data source", () => {
    expect(r.insights.match.note).toBe(
      "No reverse-phone data source wired (paid feed required)",
    );
  });
  it("classifies lookup_status as NO_DATA", () => {
    expect(r.classification.lookup_status).toBe("NO_DATA");
  });
  it("classifies match_quality as NONE", () => {
    expect(r.classification.match_quality).toBe("NONE");
  });
  it("recommends ENRICH as primary action", () => {
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("includes TRY_OTHER_IDENTIFIER in secondary_actions", () => {
    expect(r.recommendations.secondary_actions).toContain("TRY_OTHER_IDENTIFIER");
  });
  it("provides user_message about no match available", () => {
    expect(r.recommendations.user_message).toBe(
      "No contact match available for this phone number.",
    );
  });
  it("has empty business_rules object", () => {
    expect(r.recommendations.business_rules).toEqual({});
  });
  it("scores LOW risk with fraud_score 0 and confidence 100", () => {
    expect(r.risk_assessment).toEqual(STUB_RISK);
  });
  it("reports libphonenumber as the only data source", () => {
    expect(r.data_sources).toEqual(["libphonenumber"]);
  });
  it("sets credits_cost to 0 (success-based billing, no match = no charge)", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// ─── Branch B: Valid NANP number (US +12125551234 → FIXED_LINE_OR_MOBILE) ────

describe("reversePhoneLookup — valid US NANP number (+12125551234)", () => {
  const r = reversePhoneLookup("+12125551234");

  it("sets phone_metadata.valid_format to true", () => {
    expect(r.insights.phone_metadata.valid_format).toBe(true);
  });
  it("sets phone_metadata.country to US", () => {
    expect(r.insights.phone_metadata.country).toBe("US");
  });
  it("sets phone_metadata.e164 to the E.164 format", () => {
    expect(r.insights.phone_metadata.e164).toBe("+12125551234");
  });
  it("sets phone_metadata.line_type to FIXED_LINE_OR_MOBILE (NANP)", () => {
    expect(r.insights.phone_metadata.line_type).toBe("FIXED_LINE_OR_MOBILE");
  });
  it("still returns match.found=false (no data broker)", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("still classifies lookup_status as NO_DATA", () => {
    expect(r.classification.lookup_status).toBe("NO_DATA");
  });
  it("still sets credits_cost to 0 for valid NANP number", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("still scores LOW risk with fraud_score 0", () => {
    expect(r.risk_assessment).toEqual(STUB_RISK);
  });
});

// ─── Branch B2: Valid GB fixed-line (+441132960000 → FIXED_LINE) ─────────────

describe("reversePhoneLookup — valid GB fixed-line number (+441132960000)", () => {
  const r = reversePhoneLookup("+441132960000");

  it("sets phone_metadata.valid_format to true", () => {
    expect(r.insights.phone_metadata.valid_format).toBe(true);
  });
  it("sets phone_metadata.country to GB", () => {
    expect(r.insights.phone_metadata.country).toBe("GB");
  });
  it("sets phone_metadata.line_type to FIXED_LINE", () => {
    expect(r.insights.phone_metadata.line_type).toBe("FIXED_LINE");
  });
  it("sets phone_metadata.e164 formatted correctly", () => {
    expect(r.insights.phone_metadata.e164).toBe("+441132960000");
  });
  it("sets credits_cost to 0 for valid fixed-line number", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("recommends ENRICH regardless of line type", () => {
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
});

// ─── Branch C: Invalid phone number ──────────────────────────────────────────

describe("reversePhoneLookup — invalid phone number (not-a-number)", () => {
  const r = reversePhoneLookup("not-a-number");

  it("does not set invalid flag (no hard-reject, just fallback metadata)", () => {
    // reversePhoneLookup does not have a hard-reject path that sets invalid:true.
    // It always returns the same structure; for invalid input the metadata fields are null.
    expect((r as any).invalid).toBeUndefined();
  });
  it("sets phone_metadata.valid_format to false", () => {
    expect(r.insights.phone_metadata.valid_format).toBe(false);
  });
  it("sets phone_metadata.country to null for unparseable number", () => {
    expect(r.insights.phone_metadata.country).toBeNull();
  });
  it("sets phone_metadata.e164 to null for unparseable number", () => {
    expect(r.insights.phone_metadata.e164).toBeNull();
  });
  it("sets phone_metadata.line_type to UNKNOWN for unparseable input", () => {
    expect(r.insights.phone_metadata.line_type).toBe("UNKNOWN");
  });
  it("sets phone_metadata.carrier to null", () => {
    expect(r.insights.phone_metadata.carrier).toBeNull();
  });
  it("still returns match.found=false (no data)", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("still returns contact block with all-null/empty-array fields", () => {
    expect(r.insights.contact).toEqual(STUB_CONTACT);
  });
  it("still classifies lookup_status as NO_DATA even for invalid input", () => {
    expect(r.classification.lookup_status).toBe("NO_DATA");
  });
  it("still classifies match_quality as NONE for invalid input", () => {
    expect(r.classification.match_quality).toBe("NONE");
  });
  it("still recommends ENRICH for invalid input", () => {
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("still includes TRY_OTHER_IDENTIFIER in secondary_actions for invalid input", () => {
    expect(r.recommendations.secondary_actions).toContain("TRY_OTHER_IDENTIFIER");
  });
  it("still scores LOW risk with fraud_score 0 for invalid input", () => {
    // Unlike hlr/phone-rich/ip-rich which escalate risk on invalid input,
    // reversePhoneLookup's stub always returns LOW/0 (no risk model applied).
    expect(r.risk_assessment).toEqual(STUB_RISK);
  });
  it("still reports libphonenumber as data source for invalid input", () => {
    expect(r.data_sources).toEqual(["libphonenumber"]);
  });
  it("sets credits_cost to 0 for invalid number (no match = no charge)", () => {
    expect(r.credits_cost).toBe(0);
  });
});

describe("reversePhoneLookup — invalid phone number (empty string)", () => {
  const r = reversePhoneLookup("");

  it("sets phone_metadata.valid_format to false for empty string", () => {
    expect(r.insights.phone_metadata.valid_format).toBe(false);
  });
  it("sets phone_metadata.country to null for empty string", () => {
    expect(r.insights.phone_metadata.country).toBeNull();
  });
  it("sets phone_metadata.e164 to null for empty string", () => {
    expect(r.insights.phone_metadata.e164).toBeNull();
  });
  it("sets credits_cost to 0 for empty string input", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: reverse-phone-lookup — locks current behavior, may include bugs", () => {
  it("full output for canonical GB mobile (+447700000001)", () => {
    expect(maskVolatile(reversePhoneLookup("+447700000001"))).toMatchSnapshot();
  });
});
