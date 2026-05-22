import { describe, it, expect } from "bun:test";
import { mobileFinder } from "../../src/validators/mobile-finder";
import { maskVolatile } from "../helpers/envelope";

// ─── Spec-derived layer ──────────────────────────────────────────────────────

// mobileFinder is a stub — always returns NO_MATCH with credits_cost: 0.
// The "found" branch (found: true, mobile_number: "...") is unreachable
// until a real B2B people-database (RocketReach, Apollo, etc.) is wired.

// Branch: work_email only
describe("mobileFinder — work_email input", () => {
  const r = mobileFinder({ work_email: "jane@example.com" });

  it("echoes work_email in query", () => {
    expect(r.insights.query.work_email).toBe("jane@example.com");
  });
  it("sets profile_url and personal_email to null when omitted", () => {
    expect(r.insights.query.profile_url).toBeNull();
    expect(r.insights.query.personal_email).toBeNull();
  });
  it("returns found: false (no B2B database wired)", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("returns mobile_number as null", () => {
    expect(r.insights.match.mobile_number).toBeNull();
  });
  it("returns confidence: 0", () => {
    expect(r.insights.match.confidence).toBe(0);
  });
  it("returns match_type: NO_MATCH", () => {
    expect(r.insights.match.match_type).toBe("NO_MATCH");
  });
  it("includes stub note about no B2B database", () => {
    expect(r.insights.match.note).toBe("No B2B people-database wired (paid feeds required)");
  });
  it("classifies finder_status as NO_MATCH", () => {
    expect(r.classification.finder_status).toBe("NO_MATCH");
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
    expect(r.recommendations.user_message).toBe("No mobile number match for this contact.");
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
  it("scores confidence_level: 100 (stub is certain about its answer)", () => {
    expect(r.risk_assessment.confidence_level).toBe(100);
  });
  it("returns empty data_sources array (no B2B database wired)", () => {
    expect(r.data_sources).toEqual([]);
  });
  it("charges credits_cost: 0 on no-match (success-based billing)", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// Branch: profile_url only
describe("mobileFinder — profile_url input", () => {
  const r = mobileFinder({ profile_url: "https://linkedin.com/in/janedoe" });

  it("echoes profile_url in query", () => {
    expect(r.insights.query.profile_url).toBe("https://linkedin.com/in/janedoe");
  });
  it("sets work_email and personal_email to null when omitted", () => {
    expect(r.insights.query.work_email).toBeNull();
    expect(r.insights.query.personal_email).toBeNull();
  });
  it("still returns no match regardless of identifier type", () => {
    expect(r.insights.match.found).toBe(false);
    expect(r.insights.match.match_type).toBe("NO_MATCH");
  });
  it("still charges credits_cost: 0 for profile_url input", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// Branch: personal_email only
describe("mobileFinder — personal_email input", () => {
  const r = mobileFinder({ personal_email: "jane.doe@gmail.com" });

  it("echoes personal_email in query", () => {
    expect(r.insights.query.personal_email).toBe("jane.doe@gmail.com");
  });
  it("sets profile_url and work_email to null when omitted", () => {
    expect(r.insights.query.profile_url).toBeNull();
    expect(r.insights.query.work_email).toBeNull();
  });
  it("still charges credits_cost: 0", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// Branch: all three identifiers provided
describe("mobileFinder — all three identifiers provided", () => {
  const r = mobileFinder({
    profile_url: "https://linkedin.com/in/johnsmith",
    work_email: "john@acme.com",
    personal_email: "john.smith@gmail.com",
  });

  it("echoes all three in query", () => {
    expect(r.insights.query).toMatchObject({
      profile_url: "https://linkedin.com/in/johnsmith",
      work_email: "john@acme.com",
      personal_email: "john.smith@gmail.com",
    });
  });
  it("still returns no match with all identifiers", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("still charges credits_cost: 0 on no-match", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// Branch: empty input object — all fields optional, all should default to null
describe("mobileFinder — empty input (no identifiers)", () => {
  const r = mobileFinder({});

  it("sets all query fields to null", () => {
    expect(r.insights.query.profile_url).toBeNull();
    expect(r.insights.query.work_email).toBeNull();
    expect(r.insights.query.personal_email).toBeNull();
  });
  it("still returns no match", () => {
    expect(r.insights.match.found).toBe(false);
  });
  it("charges credits_cost: 0", () => {
    expect(r.credits_cost).toBe(0);
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: mobile-finder — locks current behavior, may include bugs", () => {
  it("full output for a canonical work_email query", () => {
    expect(
      maskVolatile(mobileFinder({ work_email: "jane@example.com" })),
    ).toMatchSnapshot();
  });
});
