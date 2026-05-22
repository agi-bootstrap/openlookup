import { describe, it, expect } from "bun:test";
import { emailAppend } from "../../src/validators/email-append";
import { maskVolatile } from "../helpers/envelope";

// ─── Spec-derived layer ──────────────────────────────────────────────────────

// emailAppend is a stub: there is no data-broker wired, so it always returns
// NO_MATCH regardless of input. The key behavioral constraints are:
//   - credits_cost === 0 on no-match (success-based billing)
//   - insights.query echoes back the caller's input, with optional fields null
//   - classification.append_status === "NO_MATCH"
//   - recommendations.primary_action === "ENRICH"

describe("emailAppend — minimal input (first_name + last_name only)", () => {
  const r = emailAppend({ first_name: "Jane", last_name: "Doe" });

  it("echoes first_name in query", () => {
    expect(r.insights.query.first_name).toBe("Jane");
  });
  it("echoes last_name in query", () => {
    expect(r.insights.query.last_name).toBe("Doe");
  });
  it("defaults address to null when not provided", () => {
    expect(r.insights.query.address).toBeNull();
  });
  it("defaults city to null when not provided", () => {
    expect(r.insights.query.city).toBeNull();
  });
  it("defaults state to null when not provided", () => {
    expect(r.insights.query.state).toBeNull();
  });
  it("defaults zip to null when not provided", () => {
    expect(r.insights.query.zip).toBeNull();
  });
  it("returns found=false (stub has no data broker)", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("returns empty emails array", () => {
    expect(r.insights.match.emails).toEqual([]);
  });
  it("returns confidence=0", () => {
    expect(r.insights.match.confidence).toBe(0);
  });
  it("returns match_type NO_MATCH", () => {
    expect(r.insights.match.match_type).toBe("NO_MATCH");
  });
  it("returns append_status NO_MATCH", () => {
    expect(r.classification.append_status).toBe("NO_MATCH");
  });
  it("returns match_quality NONE", () => {
    expect(r.classification.match_quality).toBe("NONE");
  });
  it("recommends ENRICH as primary action", () => {
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("recommends TRY_OTHER_IDENTIFIER as secondary action", () => {
    expect(r.recommendations.secondary_actions).toContain("TRY_OTHER_IDENTIFIER");
  });
  it("returns credits_cost=0 (no match → success-based billing charges nothing)", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("returns empty data_sources (no broker wired)", () => {
    expect(r.data_sources).toEqual([]);
  });
  it("scores LOW risk with fraud_score 0", () => {
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: 100,
    });
  });
});

describe("emailAppend — full input (all optional fields provided)", () => {
  const r = emailAppend({
    first_name: "John",
    last_name: "Smith",
    address: "123 Main St",
    city: "San Francisco",
    state: "CA",
    zip: "94102",
  });

  it("echoes address in query", () => {
    expect(r.insights.query.address).toBe("123 Main St");
  });
  it("echoes city in query", () => {
    expect(r.insights.query.city).toBe("San Francisco");
  });
  it("echoes state in query", () => {
    expect(r.insights.query.state).toBe("CA");
  });
  it("echoes zip in query", () => {
    expect(r.insights.query.zip).toBe("94102");
  });
  it("still returns NO_MATCH regardless of how much input is provided", () => {
    expect(r.insights.match.match_type).toBe("NO_MATCH");
  });
  it("still charges credits_cost=0 even with richer input", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("still recommends ENRICH as primary action", () => {
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: email-append — locks current behavior, may include bugs", () => {
  it("full output for canonical minimal input", () => {
    expect(maskVolatile(emailAppend({ first_name: "Jane", last_name: "Doe" }))).toMatchSnapshot();
  });
});
