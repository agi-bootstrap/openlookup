import { describe, it, expect } from "bun:test";
import { phoneAppend } from "../../src/validators/phone-append";
import { maskVolatile } from "../helpers/envelope";

// ─── Spec-derived layer ──────────────────────────────────────────────────────

// phoneAppend is a stub — always returns NO_MATCH with credits_cost: 0
// regardless of input. The "match" branch (found: true, phones: [...]) is
// unreachable until a real skip-trace data broker is wired.

// Branch: minimal input — first_name + last_name only, no optional fields
describe("phoneAppend — minimal input (name only, no address)", () => {
  const r = phoneAppend({ first_name: "Jane", last_name: "Doe" });

  it("echoes first_name and last_name in query", () => {
    expect(r.insights.query.first_name).toBe("Jane");
    expect(r.insights.query.last_name).toBe("Doe");
  });
  it("fills optional address fields with null when omitted", () => {
    expect(r.insights.query.address).toBeNull();
    expect(r.insights.query.city).toBeNull();
    expect(r.insights.query.state).toBeNull();
    expect(r.insights.query.zip).toBeNull();
  });
  it("returns found: false (no skip-trace data source)", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("returns an empty phones array", () => {
    expect(r.insights.match.phones).toEqual([]);
  });
  it("returns confidence: 0", () => {
    expect(r.insights.match.confidence).toBe(0);
  });
  it("returns match_type: NO_MATCH", () => {
    expect(r.insights.match.match_type).toBe("NO_MATCH");
  });
  it("includes stub note about no data source", () => {
    expect(r.insights.match.note).toBe("No skip-trace data source wired (paid feeds required)");
  });
  it("classifies append_status as NO_MATCH", () => {
    expect(r.classification.append_status).toBe("NO_MATCH");
  });
  it("classifies match_quality as NONE", () => {
    expect(r.classification.match_quality).toBe("NONE");
  });
  it("recommends ENRICH as primary action", () => {
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("recommends TRY_OTHER_IDENTIFIER as secondary action", () => {
    expect(r.recommendations.secondary_actions).toContain("TRY_OTHER_IDENTIFIER");
  });
  it("provides a no-match user message", () => {
    expect(r.recommendations.user_message).toBe("No phone match for this contact.");
  });
  it("returns empty business_rules object", () => {
    expect(r.recommendations.business_rules).toEqual({});
  });
  it("scores LOW risk", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("scores fraud_score: 0", () => {
    expect(r.risk_assessment.fraud_score).toBe(0);
  });
  it("has no risk_factors", () => {
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
  it("scores confidence_level: 100", () => {
    expect(r.risk_assessment.confidence_level).toBe(100);
  });
  it("returns empty data_sources array (no broker wired)", () => {
    expect(r.data_sources).toEqual([]);
  });
  it("charges credits_cost: 0 on no-match (success-based billing)", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// Branch: full input — all optional fields provided
describe("phoneAppend — full input (name + all address fields)", () => {
  const r = phoneAppend({
    first_name: "John",
    last_name: "Smith",
    address: "123 Main St",
    city: "San Francisco",
    state: "CA",
    zip: "94102",
  });

  it("echoes all provided fields in query", () => {
    expect(r.insights.query).toMatchObject({
      first_name: "John",
      last_name: "Smith",
      address: "123 Main St",
      city: "San Francisco",
      state: "CA",
      zip: "94102",
    });
  });
  it("still returns no match regardless of how complete the address is", () => {
    expect(r.insights.match.found).toBe(false);
    expect(r.insights.match.match_type).toBe("NO_MATCH");
  });
  it("still charges credits_cost: 0 even with full address provided", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("still returns empty data_sources for full input", () => {
    expect(r.data_sources).toEqual([]);
  });
});

// Branch: partial address (only zip — mirrors the quickstart in docs)
describe("phoneAppend — partial address input (name + zip only)", () => {
  const r = phoneAppend({ first_name: "Jane", last_name: "Doe", zip: "94102" });

  it("echoes zip in query", () => {
    expect(r.insights.query.zip).toBe("94102");
  });
  it("sets other optional fields to null", () => {
    expect(r.insights.query.address).toBeNull();
    expect(r.insights.query.city).toBeNull();
    expect(r.insights.query.state).toBeNull();
  });
  it("still returns credits_cost: 0 on no-match", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: phone-append — locks current behavior, may include bugs", () => {
  it("full output for a canonical name+zip query", () => {
    expect(
      maskVolatile(phoneAppend({ first_name: "Jane", last_name: "Doe", zip: "94102" })),
    ).toMatchSnapshot();
  });
});
