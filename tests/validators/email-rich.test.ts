import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { validateEmailRich } from "../../src/validators/email-rich";
import {
  _setMxResolverForTests,
  _restoreMxResolver,
  _internalResetMxCacheForTests,
} from "../../src/validators/email";
import { maskVolatile } from "../helpers/envelope";

// ─── MX stub helpers ─────────────────────────────────────────────────────────

function stubMxPresent(exchange = "mail.example.com"): void {
  _setMxResolverForTests(async (_d) => [{ exchange, priority: 10 }]);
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

// Branch 1: Invalid syntax (missing @, empty, control chars) → hard reject
// Note: emails with no_tld reason (e.g. test@localhost) pass through; only
// emails with reasons other than no_tld are hard-rejected.
describe("validateEmailRich — invalid format (hard reject: no @ sign)", () => {
  it("sets invalid=true", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.invalid).toBe(true);
  });
  it("sets invalid_reason to 'Invalid email format'", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.invalid_reason).toBe("Invalid email format");
  });
  it("returns empty insights object", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.insights).toEqual({});
  });
  it("returns empty classification object", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.classification).toEqual({});
  });
  it("recommends BLOCK", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.recommendations.primary_action).toBe("BLOCK");
  });
  it("secondary_actions is empty on hard reject", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("scores HIGH risk with fraud_score 100 and INVALID_FORMAT factor", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.risk_assessment).toMatchObject({
      risk_level: "HIGH",
      fraud_score: 100,
      risk_factors: ["INVALID_FORMAT"],
      confidence_level: 100,
    });
  });
  it("data_sources is ['email_syntax'] on hard reject", async () => {
    const r = await validateEmailRich("not-an-email");
    expect(r.data_sources).toEqual(["email_syntax"]);
  });
});

describe("validateEmailRich — empty string (hard reject)", () => {
  it("sets invalid=true for empty string", async () => {
    const r = await validateEmailRich("");
    expect(r.invalid).toBe(true);
    expect(r.invalid_reason).toBe("Invalid email format");
  });
});

// Branch 2: Syntax OK, MX present, non-disposable, non-free, non-role-based
// → DELIVERABLE, INBOX, HIGH engagement, LOW risk
describe("validateEmailRich — valid business email, MX present, non-disposable", () => {
  it("does not set invalid flag", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.invalid).toBeUndefined();
  });
  it("sets provider_type to BUSINESS", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.classification.provider_type).toBe("BUSINESS");
  });
  it("sets provider_tier to BUSINESS", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.classification.provider_tier).toBe("BUSINESS");
  });
  it("sets email_type to INDIVIDUAL for a personal local-part", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.classification.email_type).toBe("INDIVIDUAL");
  });
  it("sets deliverability_status to DELIVERABLE", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.classification.deliverability_status).toBe("DELIVERABLE");
  });
  it("sets inbox_placement to INBOX", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.classification.inbox_placement).toBe("INBOX");
  });
  it("sets engagement_potential to HIGH (valid, non-free)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.classification.engagement_potential).toBe("HIGH");
  });
  it("sets mailbox_verification_state to MX_VERIFIED", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.classification.mailbox_verification_state).toBe("MX_VERIFIED");
  });
  it("deliverability score is 100 (syntax 30 + mx 50 + non-disposable 10 + non-role 10)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.deliverability.score).toBe(100);
  });
  it("mx_records is present in deliverability", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.deliverability.factors.mx_records).toBe(true);
    expect(r.insights.deliverability.factors.smtp_valid).toBe(true);
    expect(r.insights.deliverability.factors.mailbox_exists).toBe(true);
  });
  it("mx_records in deliverability output contains the stubbed exchange", async () => {
    stubMxPresent("mail.acme.com");
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.deliverability.mx_records).toEqual([{ exchange: "mail.acme.com", priority: 10 }]);
  });
  it("quality.syntax_valid is true", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.quality.syntax_valid).toBe(true);
  });
  it("quality.name_pattern is FIRST_DOT_LAST for john.doe format", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.quality.name_pattern).toBe("FIRST_DOT_LAST");
  });
  it("quality.professional_format is true (non-role, non-free)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.quality.professional_format).toBe(true);
  });
  it("quality.score is 100 (risk 0)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.quality.score).toBe(100);
  });
  it("reputation.honeypot_risk is LOW for non-role address", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.reputation.honeypot_risk).toBe("LOW");
  });
  it("reputation.spam_trap_risk is NONE for non-disposable domain", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.reputation.spam_trap_risk).toBe("NONE");
  });
  it("reputation.domain_reputation is UNKNOWN for a business domain", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.reputation.domain_reputation).toBe("UNKNOWN");
  });
  it("intelligence.b2b_indicator is true for business email", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.intelligence.b2b_indicator).toBe(true);
  });
  it("intelligence.lead_score is 75 for valid non-free non-role business address", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.intelligence.lead_score).toBe(75);
  });
  it("intelligence.department_hint is INDIVIDUAL for personal local-part", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.insights.intelligence.department_hint).toBe("INDIVIDUAL");
  });
  it("recommends APPROVE for LOW risk", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("secondary_actions is empty for non-disposable", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("business_rules allow marketing for valid non-role address", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.recommendations.business_rules.allow_marketing).toBe(true);
    expect(r.recommendations.business_rules.allow_transactional).toBe(true);
    expect(r.recommendations.business_rules.requires_double_optin).toBe(false);
  });
  it("scores LOW risk with fraud_score 0, no risk_factors", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: 90,
    });
  });
  it("data_sources includes email_syntax, dns_mx, disposable_domains", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.data_sources).toEqual(["email_syntax", "dns_mx", "disposable_domains"]);
  });
  // 1Lookup's email response carries metadata.fallback_used (captured in
  // comparison/reports/onelookup-2026-05-21T05-27-17-097Z.json) — a per-
  // endpoint metadata field absent from phone/ip. The validator emits it via
  // metadata_extra so the envelope surfaces it. OpenLookup never falls back to
  // a degraded path, so the honest value is always false.
  it("returns metadata_extra.fallback_used so the envelope can surface it", async () => {
    stubMxPresent();
    const r = await validateEmailRich("john.doe@acme.com");
    expect(r.metadata_extra).toEqual({ fallback_used: false });
  });
});

// Branch 3: Free provider (gmail.com), MX present → MEDIUM engagement, TIER_1_FREE
describe("validateEmailRich — free provider (gmail.com), MX present", () => {
  it("sets provider_type to FREE", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.classification.provider_type).toBe("FREE");
  });
  it("sets provider_tier to TIER_1_FREE for gmail.com", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.classification.provider_tier).toBe("TIER_1_FREE");
  });
  it("sets engagement_potential to MEDIUM (valid but free)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.classification.engagement_potential).toBe("MEDIUM");
  });
  it("sets deliverability_status to DELIVERABLE (gmail.com has MX)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.classification.deliverability_status).toBe("DELIVERABLE");
  });
  it("intelligence.b2b_indicator is false for free provider", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.insights.intelligence.b2b_indicator).toBe(false);
  });
  it("intelligence.lead_score is 0 for free provider", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.insights.intelligence.lead_score).toBe(0);
  });
  it("quality.professional_format is false for free provider", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.insights.quality.professional_format).toBe(false);
  });
  it("reputation.domain_reputation is MEDIUM for free provider", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.insights.reputation.domain_reputation).toBe("MEDIUM");
  });
  it("recommends APPROVE (risk is still LOW)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("allow_marketing is true for valid free-provider address (DOCUMENTED OBSERVATION)", async () => {
    // validForUse = true (syntax ok, MX found, not disposable), roleBased = false
    // → allow_marketing = validForUse && !roleBased = true
    //
    // DOCUMENTED OBSERVATION (ambiguous behavior — possibly intentional, possibly
    // an oversight; NOT a confirmed bug): unlike `b2b_indicator`, `lead_score`,
    // `professional_format` and `engagement_potential` — which all gate on `!free`
    // — `allow_marketing` does NOT exclude free/consumer providers. Marketing to
    // free addresses is a normal practice (unlike B2B lead-scoring signals), so
    // this may well be intentional. Left as-is pending a product decision; see
    // docs/TEST_FINDINGS.md "Observations" section.
    stubMxPresent();
    const r = await validateEmailRich("user@gmail.com");
    expect(r.recommendations.business_rules.allow_marketing).toBe(true);
  });
});

// Branch 3b: TIER_2_FREE — a free provider that is NOT gmail/yahoo/outlook.
// providerTier is TIER_1_FREE only for those three; any other free provider in
// FREE_PROVIDERS falls to TIER_2_FREE. protonmail.com exercises that branch.
describe("validateEmailRich — TIER_2_FREE provider (protonmail.com), MX present", () => {
  it("sets provider_type to FREE", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@protonmail.com");
    expect(r.classification.provider_type).toBe("FREE");
  });
  it("sets provider_tier to TIER_2_FREE (free but not gmail/yahoo/outlook)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@protonmail.com");
    expect(r.classification.provider_tier).toBe("TIER_2_FREE");
  });
  it("sets engagement_potential to MEDIUM (valid but free)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@protonmail.com");
    expect(r.classification.engagement_potential).toBe("MEDIUM");
  });
  it("intelligence.b2b_indicator is false for a free provider", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@protonmail.com");
    expect(r.insights.intelligence.b2b_indicator).toBe(false);
  });
  it("reputation.domain_reputation is MEDIUM for a free provider", async () => {
    stubMxPresent();
    const r = await validateEmailRich("user@protonmail.com");
    expect(r.insights.reputation.domain_reputation).toBe("MEDIUM");
  });
});

// Branch 4: Role-based local-part (e.g. admin@acme.com) with MX present
describe("validateEmailRich — role-based address (admin@acme.com), MX present", () => {
  it("sets email_type to ROLE_BASED", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.classification.email_type).toBe("ROLE_BASED");
  });
  it("reputation.honeypot_risk is MEDIUM for role-based", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.insights.reputation.honeypot_risk).toBe("MEDIUM");
  });
  it("quality.professional_format is false for role-based", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.insights.quality.professional_format).toBe(false);
  });
  it("risk_factors includes ROLE_BASED_EMAIL", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.risk_assessment.risk_factors).toContain("ROLE_BASED_EMAIL");
  });
  it("fraud_score is 10 for role-based only (no other factors)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.risk_assessment.fraud_score).toBe(10);
  });
  it("risk_level is LOW (score 10 < 20)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("intelligence.department_hint is 'ADMIN' (local-part uppercased)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.insights.intelligence.department_hint).toBe("ADMIN");
  });
  it("allow_marketing is false for role-based address", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.recommendations.business_rules.allow_marketing).toBe(false);
  });
  it("recommends APPROVE (risk still LOW)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("admin@acme.com");
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
});

// Branch 5: Syntax OK but no MX records → UNDELIVERABLE, HIGH risk (score 40)
describe("validateEmailRich — valid syntax but no MX records", () => {
  it("sets deliverability_status to UNDELIVERABLE", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.classification.deliverability_status).toBe("UNDELIVERABLE");
  });
  it("sets inbox_placement to UNDELIVERABLE", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.classification.inbox_placement).toBe("UNDELIVERABLE");
  });
  it("sets mailbox_verification_state to FAILED", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.classification.mailbox_verification_state).toBe("FAILED");
  });
  it("risk_factors includes NO_MX_RECORD", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.risk_assessment.risk_factors).toContain("NO_MX_RECORD");
  });
  it("fraud_score is 40 (no MX adds 40)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.risk_assessment.fraud_score).toBe(40);
  });
  it("risk_level is HIGH (score >= 40)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("recommends REVIEW (risk=HIGH)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("deliverability.factors.mx_records is false", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.insights.deliverability.factors.mx_records).toBe(false);
    expect(r.insights.deliverability.factors.smtp_valid).toBe(false);
    expect(r.insights.deliverability.factors.mailbox_exists).toBe(false);
  });
  it("deliverability score is 50 (syntax 30 + non-disposable 10 + non-role 10, no mx bonus)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.insights.deliverability.score).toBe(50);
  });
  it("user_message mentions 'no MX records'", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.recommendations.user_message).toBe("Domain has no MX records.");
  });
  it("business_rules.requires_double_optin is true (not valid for use)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.recommendations.business_rules.requires_double_optin).toBe(true);
  });
  it("business_rules.allow_marketing is false (not valid for use)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("user@no-mx-domain.example");
    expect(r.recommendations.business_rules.allow_marketing).toBe(false);
  });
});

// Branch 6: Disposable domain with MX → DISPOSABLE type, RISKY status
// Use a known disposable domain from the disposable-email-domains list (mailinator.com).
describe("validateEmailRich — disposable domain (mailinator.com), MX present", () => {
  it("sets provider_type to DISPOSABLE", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.classification.provider_type).toBe("DISPOSABLE");
  });
  it("sets provider_tier to DISPOSABLE", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.classification.provider_tier).toBe("DISPOSABLE");
  });
  it("sets deliverability_status to RISKY (MX found but disposable)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.classification.deliverability_status).toBe("RISKY");
  });
  it("reputation.spam_trap_risk is HIGH for disposable domain", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.insights.reputation.spam_trap_risk).toBe("HIGH");
  });
  it("reputation.domain_reputation is LOW for disposable domain", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.insights.reputation.domain_reputation).toBe("LOW");
  });
  it("risk_factors includes DISPOSABLE_DOMAIN", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.risk_assessment.risk_factors).toContain("DISPOSABLE_DOMAIN");
  });
  it("fraud_score is 30 for disposable-only (adds 30)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.risk_assessment.fraud_score).toBe(30);
  });
  it("risk_level is MEDIUM (score 30 >= 20 but < 40)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
  });
  it("recommends APPROVE (risk=MEDIUM maps to APPROVE)", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.recommendations.primary_action).toBe("APPROVE");
  });
  it("secondary_actions includes BLOCK_DISPOSABLE", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.recommendations.secondary_actions).toContain("BLOCK_DISPOSABLE");
  });
  it("user_message is 'Disposable email — reject.'", async () => {
    stubMxPresent();
    const r = await validateEmailRich("test123@mailinator.com");
    expect(r.recommendations.user_message).toBe("Disposable email — reject.");
  });
});

// Branch 7: No-TLD + role-based email (test@localhost) — hits the CRITICAL risk path.
// "test" is a role local-part, and the no-TLD domain means syntaxOk=false. This
// input passes the hard-reject guard (excluded because syntax.reason === "no_tld")
// but then accumulates riskScore = 60 (INVALID_FORMAT) + 10 (ROLE_BASED_EMAIL) = 70,
// which crosses the CRITICAL threshold (>= 70). This is the ONLY coverage of the
// CRITICAL branch.
describe("validateEmailRich — no-TLD + role-based email (test@localhost) → CRITICAL risk", () => {
  it("does not set invalid=true for no-TLD email (soft path, not hard-rejected)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    // checkSyntax returns { valid: false, reason: "no_tld" } → syntaxOk=false → hard-reject
    // guard is: !syntaxOk && syntax.reason !== "no_tld" → false (excluded) → passes through
    expect(r.invalid).toBeUndefined();
  });
  it("syntax_valid is false for no-TLD email", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    expect(r.insights.quality.syntax_valid).toBe(false);
  });
  it("risk_factors includes INVALID_FORMAT for no-TLD email", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    expect(r.risk_assessment.risk_factors).toContain("INVALID_FORMAT");
  });
  it("risk_factors includes ROLE_BASED_EMAIL ('test' is a role local-part)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    expect(r.risk_assessment.risk_factors).toContain("ROLE_BASED_EMAIL");
  });
  it("fraud_score is 70 (INVALID_FORMAT 60 + ROLE_BASED_EMAIL 10)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    expect(r.risk_assessment.fraud_score).toBe(70);
  });
  it("risk_level is CRITICAL (score 70 crosses the >= 70 threshold)", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    expect(r.risk_assessment.risk_level).toBe("CRITICAL");
  });
  it("recommends BLOCK for a CRITICAL-risk email", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    expect(r.recommendations.primary_action).toBe("BLOCK");
  });
  it("email_type is ROLE_BASED for the 'test' local-part", async () => {
    stubMxAbsent();
    const r = await validateEmailRich("test@localhost");
    expect(r.classification.email_type).toBe("ROLE_BASED");
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: email-rich — locks current behavior, may include bugs", () => {
  it("full output for canonical valid business email (MX present)", async () => {
    stubMxPresent("mail.acme.com");
    const r = await validateEmailRich("john.doe@acme.com");
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
