import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { reverseEmailAppend } from "../../src/validators/reverse-email-append";
import {
  _setMxResolverForTests,
  _restoreMxResolver,
  _internalResetMxCacheForTests,
} from "../../src/validators/email";
import { maskVolatile } from "../helpers/envelope";

// ─── MX stub helpers ─────────────────────────────────────────────────────────
// reverseEmailAppend delegates to validateEmailRich which calls hasMxRecordCached.
// Inject a stub to avoid real DNS and keep tests offline-deterministic.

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

// Branch 1: first.last@domain pattern where both parts >= 2 chars → PARTIAL_MATCH
describe("reverseEmailAppend — dot-separated local-part (john.doe@example.com)", () => {
  it("returns contact.first_name as 'John' (capitalized)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.contact.first_name).toBe("John");
  });
  it("returns contact.last_name as 'Doe' (capitalized)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.contact.last_name).toBe("Doe");
  });
  it("returns contact.name as 'John Doe'", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.contact.name).toBe("John Doe");
  });
  it("includes the email in contact.emails list with type PRIMARY", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.contact.emails).toEqual([{ address: "john.doe@example.com", type: "PRIMARY" }]);
  });
  it("sets contact.phones to empty array", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.contact.phones).toEqual([]);
  });
  it("sets contact.addresses to empty array", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.contact.addresses).toEqual([]);
  });
  it("sets contact.social_profiles to empty array", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.contact.social_profiles).toEqual([]);
  });
  it("sets derivation.method to EMAIL_LOCAL_PART_PARSE", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.derivation.method).toBe("EMAIL_LOCAL_PART_PARSE");
  });
  it("sets derivation.confidence to 50", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.derivation.confidence).toBe(50);
  });
  it("sets derivation.signal to 'dot-separated'", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.derivation.signal).toBe("dot-separated");
  });
  it("sets domain_info.domain to 'example.com'", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.domain_info).toEqual({ domain: "example.com" });
  });
  it("sets classification.append_status to PARTIAL_MATCH", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.classification.append_status).toBe("PARTIAL_MATCH");
  });
  it("sets classification.match_quality to LOW", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.classification.match_quality).toBe("LOW");
  });
  it("recommends ENRICH as primary action on a match", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("secondary_actions is empty on a match", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("scores LOW risk with fraud_score 0", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: 50,
    });
  });
  it("credits_cost is 1 on a successful derivation", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.credits_cost).toBe(1);
  });
  it("data_sources includes email_local_part_parse and dns_mx on match", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.data_sources).toEqual(["email_local_part_parse", "dns_mx"]);
  });
});

// Branch 2: dot-separated but one part < 2 chars → NO_MATCH
// e.g. j.doe@example.com → f="j" (length 1) → no match
describe("reverseEmailAppend — dot-separated but first part too short (j.doe@example.com)", () => {
  it("returns first_name null", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.insights.contact.first_name).toBeNull();
  });
  it("returns last_name null", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.insights.contact.last_name).toBeNull();
  });
  it("returns contact.name null", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.insights.contact.name).toBeNull();
  });
  it("sets derivation.method to NO_MATCH", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.insights.derivation.method).toBe("NO_MATCH");
  });
  it("sets classification.append_status to NO_MATCH", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.classification.append_status).toBe("NO_MATCH");
  });
  it("credits_cost is 0 on no-match (success-based billing)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.credits_cost).toBe(0);
  });
  it("data_sources is ['dns_mx'] (no local-part parse) on no-match", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.data_sources).toEqual(["dns_mx"]);
  });
  it("recommends REVIEW on no-match", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("secondary_actions includes TRY_OTHER_IDENTIFIER on no-match", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("j.doe@example.com");
    expect(r.recommendations.secondary_actions).toContain("TRY_OTHER_IDENTIFIER");
  });
});

// Branch 3: No dot in local-part, all lowercase alpha >= 4 chars → ambiguous, confidence 10, no name
// e.g. johndoe@example.com → no dot → goes to regex branch, sets confidence=10, no name derived
describe("reverseEmailAppend — no-dot local-part (johndoe@example.com) → ambiguous, no name", () => {
  it("returns first_name null (ambiguous single-token local-part)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.insights.contact.first_name).toBeNull();
  });
  it("returns last_name null", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.insights.contact.last_name).toBeNull();
  });
  it("sets derivation.confidence to 10 (ambiguous)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.insights.derivation.confidence).toBe(10);
  });
  it("sets derivation.method to NO_MATCH (no name derived even with confidence 10)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.insights.derivation.method).toBe("NO_MATCH");
  });
  it("sets classification.append_status to NO_MATCH", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.classification.append_status).toBe("NO_MATCH");
  });
  it("credits_cost is 0 for no-match ambiguous case", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.credits_cost).toBe(0);
  });
  it("risk_assessment.confidence_level is 10 (reflects derivation confidence)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.risk_assessment.confidence_level).toBe(10);
  });
  it("derivation.signal is null (no dot found in local-part)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("johndoe@example.com");
    expect(r.insights.derivation.signal).toBeNull();
  });
});

// Branch 4: Local-part has no dot and is < 4 chars (short username) → confidence 0, no name
describe("reverseEmailAppend — short local-part (ab@example.com) → no name, confidence 0", () => {
  it("returns first_name null for short local-part", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("ab@example.com");
    expect(r.insights.contact.first_name).toBeNull();
  });
  it("sets derivation.confidence to 0 for short local-part", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("ab@example.com");
    expect(r.insights.derivation.confidence).toBe(0);
  });
  it("credits_cost is 0 for short local-part", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("ab@example.com");
    expect(r.credits_cost).toBe(0);
  });
});

// Branch 5: Invalid email address → base validateEmailRich returns hard-reject,
// reverseEmailAppend still wraps the result with contact/derivation fields.
describe("reverseEmailAppend — invalid email (hard-reject path from validateEmailRich)", () => {
  it("returns first_name null for invalid email", async () => {
    const r = await reverseEmailAppend("not-an-email");
    expect(r.insights.contact.first_name).toBeNull();
  });
  it("returns last_name null for invalid email", async () => {
    const r = await reverseEmailAppend("not-an-email");
    expect(r.insights.contact.last_name).toBeNull();
  });
  it("sets classification.append_status to NO_MATCH for invalid email", async () => {
    const r = await reverseEmailAppend("not-an-email");
    expect(r.classification.append_status).toBe("NO_MATCH");
  });
  it("credits_cost is 0 for invalid email", async () => {
    const r = await reverseEmailAppend("not-an-email");
    expect(r.credits_cost).toBe(0);
  });
  it("recommends REVIEW for no-match invalid-email path", async () => {
    const r = await reverseEmailAppend("not-an-email");
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("scores LOW risk with confidence_level 0", async () => {
    const r = await reverseEmailAppend("not-an-email");
    expect(r.risk_assessment).toMatchObject({
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: 0,
    });
  });
});

// Branch 6: dot-separated but last part < 2 chars → no match
describe("reverseEmailAppend — dot-separated but last part too short (john.d@example.com)", () => {
  it("returns first_name null when last part is < 2 chars", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.d@example.com");
    expect(r.insights.contact.first_name).toBeNull();
  });
  it("sets classification.append_status to NO_MATCH", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.d@example.com");
    expect(r.classification.append_status).toBe("NO_MATCH");
  });
  it("credits_cost is 0 when last part too short", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.d@example.com");
    expect(r.credits_cost).toBe(0);
  });
});

// Branch 7: email_quality reflects the validateEmailRich output
describe("reverseEmailAppend — email_quality field reflects validateEmailRich insights", () => {
  it("email_quality exposes exactly validateEmailRich's insights top-level keys", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    // email_quality is set to validateEmailRich(email).insights verbatim. For a
    // valid email that object has exactly these four insight blocks.
    expect(Object.keys(r.insights.email_quality).sort()).toEqual([
      "deliverability",
      "intelligence",
      "quality",
      "reputation",
    ]);
  });
  it("email_quality.quality.syntax_valid is true for a valid email", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.email_quality.quality.syntax_valid).toBe(true);
  });
  it("email_quality.deliverability.factors.mx_records is true when MX stubbed as present", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.email_quality.deliverability.factors.mx_records).toBe(true);
  });
  it("email_quality.deliverability.factors.mx_records is false when MX absent", async () => {
    stubMxAbsent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(r.insights.email_quality.deliverability.factors.mx_records).toBe(false);
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: reverse-email-append — locks current behavior, may include bugs", () => {
  it("full output for canonical dot-separated email (john.doe@example.com)", async () => {
    stubMxPresent();
    const r = await reverseEmailAppend("john.doe@example.com");
    expect(maskVolatile(r)).toMatchSnapshot();
  });
});
