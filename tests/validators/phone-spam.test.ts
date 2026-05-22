import { describe, it, expect } from "bun:test";
import { detectSpamHeuristics } from "../../src/validators/phone-spam";
import { maskVolatile } from "../helpers/envelope";

// detectSpamHeuristics branches by score:
//   score < 20  → LOW   / CLEAR     / APPROVE
//   score 20-39 → MEDIUM / SUSPICIOUS / REVIEW
//   score 40-69 → HIGH   / SUSPICIOUS or LIKELY_SPAM / depends on threshold
//   score 70+   → CRITICAL / LIKELY_SPAM / BLOCK
//
// Score drivers (stackable):
//   INVALID_FORMAT      +60
//   TOLL_FREE           +20
//   PREMIUM_RATE        +50
//   SHARED_COST/PERSONAL+30
//   VOIP                +25
//   LOW_DIGIT_ENTROPY   +40 (entropy < 1.5, digits >= 7)
//   SEQUENTIAL_DIGITS   +30 (>half digits ascending/descending)
//
// spam_category threshold:  score >= 50 → LIKELY_SPAM; >= 20 → SUSPICIOUS; else CLEAR
// block_recommended:        score >= 50
// voice_allowed:            score < 70
// sms_allowed:              score < 50
// require_consent_verification: score >= 20

describe("detectSpamHeuristics — clean mobile (LOW / APPROVE)", () => {
  // +447777123456 → GB MOBILE, digits 7777123456 → entropy ~2.52, no sequential → score 0
  const r = detectSpamHeuristics("+447777123456");
  it("scores 0 with LOW risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(0);
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("has no spam indicators", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual([]);
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
  it("classifies as CLEAR with block_recommended=false", () => {
    expect(r.classification.spam_category).toBe("CLEAR");
    expect(r.classification.block_recommended).toBe(false);
  });
  it("recommends APPROVE with no secondary actions", () => {
    expect(r.recommendations.primary_action).toBe("APPROVE");
    expect(r.recommendations.secondary_actions).toEqual([]);
    expect(r.recommendations.user_message).toBe("Number appears clean.");
  });
  it("allows SMS, voice, and no consent requirement", () => {
    expect(r.recommendations.business_rules).toEqual({
      sms_allowed: true,
      voice_allowed: true,
      require_consent_verification: false,
    });
  });
  it("sets spam_likelihood to LOW", () => {
    expect(r.insights.spam_intelligence.spam_likelihood).toBe("LOW");
    expect(r.insights.spam_intelligence.spam_score).toBe(0);
  });
  it("has null community fields", () => {
    expect(r.insights.spam_intelligence.report_count).toBeNull();
    expect(r.insights.spam_intelligence.community_label).toBeNull();
  });
  it("reports libphonenumber and heuristic-only as data sources", () => {
    expect(r.data_sources).toEqual(["libphonenumber", "heuristic-only"]);
  });
});

describe("detectSpamHeuristics — TOLL_FREE (MEDIUM / REVIEW)", () => {
  // +18005551234 → US TOLL_FREE → score 20 = TOLL_FREE
  const r = detectSpamHeuristics("+18005551234");
  it("scores 20 with MEDIUM risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(20);
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
  });
  it("has TOLL_FREE indicator", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual(["TOLL_FREE"]);
    expect(r.risk_assessment.risk_factors).toEqual(["TOLL_FREE"]);
  });
  it("classifies as SUSPICIOUS with block_recommended=false", () => {
    expect(r.classification.spam_category).toBe("SUSPICIOUS");
    expect(r.classification.block_recommended).toBe(false);
  });
  it("recommends REVIEW", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
    expect(r.recommendations.secondary_actions).toEqual([]);
    expect(r.recommendations.user_message).toBe("Some spam indicators present.");
  });
  it("allows SMS and voice but requires consent verification", () => {
    expect(r.recommendations.business_rules).toEqual({
      sms_allowed: true,
      voice_allowed: true,
      require_consent_verification: true,
    });
  });
  it("sets spam_likelihood to MEDIUM", () => {
    expect(r.insights.spam_intelligence.spam_likelihood).toBe("MEDIUM");
  });
  it("has null community_label (not PREMIUM_RATE)", () => {
    expect(r.insights.spam_intelligence.community_label).toBeNull();
  });
  it("reports line_type as TOLL_FREE in insights", () => {
    expect(r.insights.line_type).toBe("TOLL_FREE");
    expect(r.insights.country).toBe("US");
  });
});

describe("detectSpamHeuristics — sequential digits (MEDIUM / REVIEW)", () => {
  // +447534123456 → GB MOBILE, digits 7534123456 → sequential ascending → score 30
  const r = detectSpamHeuristics("+447534123456");
  it("scores 30 with MEDIUM risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(30);
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
  });
  it("has SEQUENTIAL_DIGITS indicator", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual(["SEQUENTIAL_DIGITS"]);
  });
  it("classifies as SUSPICIOUS", () => {
    expect(r.classification.spam_category).toBe("SUSPICIOUS");
  });
  it("recommends REVIEW", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("reports sequential_pattern=true in pattern_analysis", () => {
    expect(r.insights.pattern_analysis.sequential_pattern).toBe(true);
  });
});

describe("detectSpamHeuristics — low digit entropy (HIGH / REVIEW)", () => {
  // +447700000001 → GB MOBILE, digits 7700000001 → entropy ~1.16 < 1.5 → score 40
  const r = detectSpamHeuristics("+447700000001");
  it("scores 40 with HIGH risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(40);
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("has LOW_DIGIT_ENTROPY indicator", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual(["LOW_DIGIT_ENTROPY"]);
  });
  it("classifies as SUSPICIOUS (score 40 < 50 threshold)", () => {
    expect(r.classification.spam_category).toBe("SUSPICIOUS");
    expect(r.classification.block_recommended).toBe(false);
  });
  it("recommends REVIEW (not BLOCK — score is 40, block threshold is 50)", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
  });
  it("still allows SMS and voice (score < 50 and < 70)", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(true);
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("reports low digit_entropy in pattern_analysis", () => {
    expect(r.insights.pattern_analysis.digit_entropy).toBeLessThan(1.5);
  });
});

describe("detectSpamHeuristics — VOIP (MEDIUM / REVIEW)", () => {
  // +445600654321 → GB VOIP (056 range), digits 5600654321 → entropy ~2.72, no
  // sequential → only the VOIP heuristic fires → score 25.
  const r = detectSpamHeuristics("+445600654321");
  it("scores 25 with MEDIUM risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(25);
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
  });
  it("has only the VOIP indicator", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual(["VOIP"]);
    expect(r.risk_assessment.risk_factors).toEqual(["VOIP"]);
  });
  it("classifies as SUSPICIOUS with block_recommended=false", () => {
    expect(r.classification.spam_category).toBe("SUSPICIOUS");
    expect(r.classification.block_recommended).toBe(false);
  });
  it("recommends REVIEW", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
    expect(r.recommendations.secondary_actions).toEqual([]);
    expect(r.recommendations.user_message).toBe("Some spam indicators present.");
  });
  it("allows SMS and voice but requires consent verification", () => {
    expect(r.recommendations.business_rules).toEqual({
      sms_allowed: true,
      voice_allowed: true,
      require_consent_verification: true,
    });
  });
  it("reports line_type as VOIP", () => {
    expect(r.insights.line_type).toBe("VOIP");
    expect(r.insights.country).toBe("GB");
  });
});

describe("detectSpamHeuristics — SHARED_COST (MEDIUM / REVIEW)", () => {
  // +611300468279 → AU SHARED_COST (1300 range), digits 1300468279 → entropy
  // ~3.12, no sequential → only the SHARED_COST heuristic fires → score 30.
  const r = detectSpamHeuristics("+611300468279");
  it("scores 30 with MEDIUM risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(30);
    expect(r.risk_assessment.risk_level).toBe("MEDIUM");
  });
  it("has only the SHARED_COST_OR_PERSONAL indicator", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual(["SHARED_COST_OR_PERSONAL"]);
    expect(r.risk_assessment.risk_factors).toEqual(["SHARED_COST_OR_PERSONAL"]);
  });
  it("classifies as SUSPICIOUS with block_recommended=false", () => {
    expect(r.classification.spam_category).toBe("SUSPICIOUS");
    expect(r.classification.block_recommended).toBe(false);
  });
  it("recommends REVIEW", () => {
    expect(r.recommendations.primary_action).toBe("REVIEW");
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("allows SMS and voice but requires consent verification", () => {
    expect(r.recommendations.business_rules).toEqual({
      sms_allowed: true,
      voice_allowed: true,
      require_consent_verification: true,
    });
  });
  it("reports line_type as SHARED_COST", () => {
    expect(r.insights.line_type).toBe("SHARED_COST");
    expect(r.insights.country).toBe("AU");
  });
});

describe("detectSpamHeuristics — PREMIUM_RATE (HIGH / BLOCK)", () => {
  // +19005551234 → US PREMIUM_RATE → score 50
  const r = detectSpamHeuristics("+19005551234");
  it("scores 50 with HIGH risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(50);
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("has PREMIUM_RATE indicator", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual(["PREMIUM_RATE"]);
  });
  it("classifies as LIKELY_SPAM with block_recommended=true", () => {
    expect(r.classification.spam_category).toBe("LIKELY_SPAM");
    expect(r.classification.block_recommended).toBe(true);
  });
  it("recommends BLOCK with WARN_USER secondary action", () => {
    expect(r.recommendations.primary_action).toBe("BLOCK");
    expect(r.recommendations.secondary_actions).toEqual(["WARN_USER"]);
    expect(r.recommendations.user_message).toBe("High spam-risk number.");
  });
  it("disallows SMS but allows voice (score 50 >= 50 but < 70)", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("sets community_label to TELEMARKETER for PREMIUM_RATE", () => {
    expect(r.insights.spam_intelligence.community_label).toBe("TELEMARKETER");
  });
  it("sets spam_likelihood to HIGH", () => {
    expect(r.insights.spam_intelligence.spam_likelihood).toBe("HIGH");
  });
});

describe("detectSpamHeuristics — CRITICAL (PERSONAL_NUMBER + low entropy)", () => {
  // +447050000001 → GB PERSONAL_NUMBER, digits 7050000001 → entropy ~1.36 < 1.5
  // score = 30 (SHARED_COST_OR_PERSONAL) + 40 (LOW_DIGIT_ENTROPY) = 70 → CRITICAL
  const r = detectSpamHeuristics("+447050000001");
  it("scores 70 with CRITICAL risk level", () => {
    expect(r.risk_assessment.fraud_score).toBe(70);
    expect(r.risk_assessment.risk_level).toBe("CRITICAL");
  });
  it("has SHARED_COST_OR_PERSONAL and LOW_DIGIT_ENTROPY indicators", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual([
      "SHARED_COST_OR_PERSONAL",
      "LOW_DIGIT_ENTROPY",
    ]);
  });
  it("classifies as LIKELY_SPAM with block_recommended=true", () => {
    expect(r.classification.spam_category).toBe("LIKELY_SPAM");
    expect(r.classification.block_recommended).toBe(true);
  });
  it("recommends BLOCK with WARN_USER secondary action", () => {
    expect(r.recommendations.primary_action).toBe("BLOCK");
    expect(r.recommendations.secondary_actions).toEqual(["WARN_USER"]);
  });
  it("disallows both SMS and voice at CRITICAL level", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
    expect(r.recommendations.business_rules.voice_allowed).toBe(false);
  });
  it("sets spam_likelihood to CRITICAL", () => {
    expect(r.insights.spam_intelligence.spam_likelihood).toBe("CRITICAL");
  });
});

describe("detectSpamHeuristics — invalid format", () => {
  // invalid → score 60 (INVALID_FORMAT only; empty digits → no entropy check)
  const r = detectSpamHeuristics("not-a-number");
  it("scores 60 with HIGH risk level (not CRITICAL — entropy check skipped for empty digits)", () => {
    expect(r.risk_assessment.fraud_score).toBe(60);
    expect(r.risk_assessment.risk_level).toBe("HIGH");
  });
  it("has only INVALID_FORMAT indicator", () => {
    expect(r.insights.spam_intelligence.indicators).toEqual(["INVALID_FORMAT"]);
    expect(r.risk_assessment.risk_factors).toEqual(["INVALID_FORMAT"]);
  });
  it("classifies as LIKELY_SPAM with block_recommended=true", () => {
    expect(r.classification.spam_category).toBe("LIKELY_SPAM");
    expect(r.classification.block_recommended).toBe(true);
  });
  it("recommends BLOCK with WARN_USER secondary action", () => {
    expect(r.recommendations.primary_action).toBe("BLOCK");
    expect(r.recommendations.secondary_actions).toEqual(["WARN_USER"]);
    expect(r.recommendations.user_message).toBe("High spam-risk number.");
  });
  it("disallows SMS (score >= 50)", () => {
    expect(r.recommendations.business_rules.sms_allowed).toBe(false);
  });
  it("SUSPECTED BUG: voice_allowed=true for invalid number (score 60 < 70 threshold)", () => {
    // The validator allows voice for any number scoring < 70, regardless of validity.
    // An invalid number (unparseable format) cannot receive voice calls.
    // Expected correct behavior: voice_allowed should be false when the number format is invalid.
    // Current behavior: voice_allowed=true because score (60) < voice threshold (70).
    expect(r.recommendations.business_rules.voice_allowed).toBe(true);
  });
  it("sets null country and UNKNOWN line_type for unparseable input", () => {
    expect(r.insights.country).toBeNull();
    expect(r.insights.line_type).toBe("UNKNOWN");
  });
  it("reports zero digit_entropy and no sequential pattern for empty digits", () => {
    expect(r.insights.pattern_analysis.digit_entropy).toBe(0);
    expect(r.insights.pattern_analysis.sequential_pattern).toBe(false);
    expect(r.insights.pattern_analysis.repeated_digit_ratio).toBe(0);
  });
  it("has null community_label for invalid number", () => {
    expect(r.insights.spam_intelligence.community_label).toBeNull();
  });
  it("reports community_consensus as INSUFFICIENT_DATA", () => {
    expect(r.classification.community_consensus).toBe("INSUFFICIENT_DATA");
  });
  it("has confidence_level 60", () => {
    expect(r.risk_assessment.confidence_level).toBe(60);
  });
});

describe("characterization: phone-spam — locks current behavior, may include bugs", () => {
  it("full output for a canonical clean GB mobile", () => {
    expect(maskVolatile(detectSpamHeuristics("+447777123456"))).toMatchSnapshot();
  });
});
