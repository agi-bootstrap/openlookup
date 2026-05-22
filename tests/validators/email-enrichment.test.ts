import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { emailEnrichment } from "../../src/validators/email-enrichment";
import {
  _setMxResolverForTests,
  _restoreMxResolver,
  _internalResetMxCacheForTests,
} from "../../src/validators/email";
import { maskVolatile } from "../helpers/envelope";

// ─── MX stub helpers ─────────────────────────────────────────────────────────
// emailEnrichment calls hasMxRecordCached internally. We inject a stub so
// tests are offline-deterministic and fast.

function stubMxPresent(): void {
  _setMxResolverForTests(async (_d) => [{ exchange: "mail.example.com", priority: 10 }]);
}
function stubMxAbsent(): void {
  _setMxResolverForTests(async (_d) => []);
}

beforeEach(() => {
  _internalResetMxCacheForTests();
});
afterEach(() => {
  _restoreMxResolver();
  _internalResetMxCacheForTests();
});

// ─── Spec-derived layer ──────────────────────────────────────────────────────

// Branch 1: MX present + name long enough → PATTERN_PREDICTED, credits_cost=1
describe("emailEnrichment — MX present, valid name → pattern predicted", () => {
  it("returns found=true with a primary email in first.last@domain form", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.match.found).toBe(true);
    expect(r.insights.match.email).toBe("jane.doe@example.com");
  });
  it("confidence is 40 (pattern prediction only, not verified)", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.match.confidence).toBe(40);
  });
  it("match_type is PATTERN_PREDICTED", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.match.match_type).toBe("PATTERN_PREDICTED");
  });
  it("alternates include janedoe, jdoe, janed, jane_doe at the domain", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.match.alternates).toEqual([
      "janedoe@example.com",
      "jdoe@example.com",
      "janed@example.com",
      "jane_doe@example.com",
    ]);
  });
  it("domain_info reflects mx_records_present=true", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.domain_info).toEqual({ domain: "example.com", mx_records_present: true });
  });
  it("echoes first_name, last_name, domain in query", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.query).toEqual({ first_name: "Jane", last_name: "Doe", domain: "example.com" });
  });
  it("classification enrichment_status is PREDICTED", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.classification.enrichment_status).toBe("PREDICTED");
  });
  it("classification confidence_tier is MEDIUM", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.classification.confidence_tier).toBe("MEDIUM");
  });
  it("recommends ENRICH as primary action", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("recommends VERIFY_VIA_EMAIL_VALIDATION as secondary action", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.recommendations.secondary_actions).toContain("VERIFY_VIA_EMAIL_VALIDATION");
  });
  it("business_rules.treat_as_verified is false (not verified)", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.recommendations.business_rules.treat_as_verified).toBe(false);
  });
  it("scores LOW risk with fraud_score 5", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 5,
      risk_factors: [],
      confidence_level: 40,
    });
  });
  it("credits_cost=1 on a successful prediction", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.credits_cost).toBe(1);
  });
  it("data_sources includes dns_mx and email_pattern_predictor", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(r.data_sources).toEqual(["dns_mx", "email_pattern_predictor"]);
  });
});

// Branch 2: MX absent → NO_MX, credits_cost=0
describe("emailEnrichment — MX absent → no prediction, credits_cost=0", () => {
  it("returns found=false when domain has no MX records", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.insights.match.found).toBe(false);
  });
  it("sets email to null on no-MX path", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.insights.match.email).toBeNull();
  });
  it("sets match_type to NO_MX", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.insights.match.match_type).toBe("NO_MX");
  });
  it("note explains domain has no MX records", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.insights.match.note).toBe("Domain has no MX records");
  });
  it("confidence is 0 on no-MX path", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.insights.match.confidence).toBe(0);
  });
  it("classification enrichment_status is NO_MATCH", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.classification.enrichment_status).toBe("NO_MATCH");
  });
  it("credits_cost=0 when no prediction (success-based billing)", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.credits_cost).toBe(0);
  });
  it("data_sources is exactly ['dns_mx'] when no MX found", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.data_sources).toEqual(["dns_mx"]);
  });
  it("recommends ENRICH as primary action on the no-MX path", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("secondary_actions is empty on no-MX path", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("scores LOW risk with fraud_score 0", async () => {
    stubMxAbsent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "no-mx.example" });
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: 100,
    });
  });
});

// Branch 3: MX present but name too short → NO_MX match_type, note = "Name input too short"
describe("emailEnrichment — MX present but name too short → no prediction", () => {
  it("returns found=false when first_name is < 2 chars", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "J", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.match.found).toBe(false);
  });
  it("note says 'Name input too short' (MX was found but name rejected)", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "J", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.match.note).toBe("Name input too short");
  });
  it("returns found=false when last_name is < 2 chars", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "D", company_domain: "example.com" });
    expect(r.insights.match.found).toBe(false);
  });
  it("sets match_type to NO_MX even though MX was found (name input rejected)", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "J", last_name: "Doe", company_domain: "example.com" });
    expect(r.insights.match.match_type).toBe("NO_MX");
  });
  it("sets classification enrichment_status to NO_MATCH", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "J", last_name: "Doe", company_domain: "example.com" });
    expect(r.classification.enrichment_status).toBe("NO_MATCH");
  });
  it("recommends ENRICH as primary action when name too short", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "J", last_name: "Doe", company_domain: "example.com" });
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("data_sources is exactly ['dns_mx'] when name too short", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "J", last_name: "Doe", company_domain: "example.com" });
    expect(r.data_sources).toEqual(["dns_mx"]);
  });
  it("credits_cost=0 when name too short", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "J", last_name: "Doe", company_domain: "example.com" });
    expect(r.credits_cost).toBe(0);
  });
});

// Branch 4: domain URL normalisation (strips https:// prefix and trailing path)
describe("emailEnrichment — company_domain with https:// prefix is normalised", () => {
  it("strips the https:// prefix before predicting email", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "https://example.com" });
    expect(r.insights.match.email).toBe("jane.doe@example.com");
  });
  it("strips path suffixes from the domain", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com/about" });
    expect(r.insights.match.email).toBe("jane.doe@example.com");
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: email-enrichment — locks current behavior, may include bugs", () => {
  it("full output for canonical MX-present prediction", async () => {
    stubMxPresent();
    const r = await emailEnrichment({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" });
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
