import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { ValidatorOutput } from "../lib/handler";

/**
 * Phone-spam heuristics.
 *
 * Without a real community-report feed we score conservatively using a few
 * cheap signals:
 *   - Toll-free numbers (8xx) get a baseline +20 spam risk
 *   - Premium-rate / shared-cost / personal-number ranges get +30
 *   - Numbers with low digit entropy (all same digit, sequential) +40
 *   - Country mismatch with default region (no data here -> 0)
 * Cap at 100. Returns a fraud_score, risk_level, and `spam_indicators`.
 *
 * Documented honestly via `data_sources: ["heuristic-only"]` so callers can
 * tell this is not the same signal as OpenLookup's real spam DB.
 */

function digitEntropy(digits: string): number {
  if (!digits) return 0;
  const counts: Record<string, number> = {};
  for (const c of digits) counts[c] = (counts[c] ?? 0) + 1;
  let h = 0;
  const n = digits.length;
  for (const v of Object.values(counts)) {
    const p = v / n;
    h -= p * Math.log2(p);
  }
  return h;
}

function isSequential(digits: string): boolean {
  let asc = 0,
    desc = 0;
  for (let i = 1; i < digits.length; i++) {
    if (digits.charCodeAt(i) === digits.charCodeAt(i - 1) + 1) asc++;
    if (digits.charCodeAt(i) === digits.charCodeAt(i - 1) - 1) desc++;
  }
  return asc > digits.length / 2 || desc > digits.length / 2;
}

export function detectSpamHeuristics(phoneNumber: string): ValidatorOutput {
  const parsed = parsePhoneNumberFromString(phoneNumber);
  const valid = parsed?.isValid() ?? false;
  const lineType = parsed?.getType();
  const digits = parsed?.nationalNumber.toString() ?? "";
  const country = parsed?.country ?? null;

  let score = 0;
  const indicators: string[] = [];

  if (!valid) {
    score += 60;
    indicators.push("INVALID_FORMAT");
  }
  if (lineType === "TOLL_FREE") {
    score += 20;
    indicators.push("TOLL_FREE");
  }
  if (lineType === "PREMIUM_RATE") {
    score += 50;
    indicators.push("PREMIUM_RATE");
  }
  if (lineType === "SHARED_COST" || lineType === "PERSONAL_NUMBER") {
    score += 30;
    indicators.push("SHARED_COST_OR_PERSONAL");
  }
  if (lineType === "VOIP") {
    score += 25;
    indicators.push("VOIP");
  }
  if (digits.length >= 7) {
    const h = digitEntropy(digits);
    if (h < 1.5) {
      score += 40;
      indicators.push("LOW_DIGIT_ENTROPY");
    } else if (isSequential(digits)) {
      score += 30;
      indicators.push("SEQUENTIAL_DIGITS");
    }
  }

  score = Math.min(100, score);
  const risk =
    score >= 70 ? "CRITICAL" : score >= 40 ? "HIGH" : score >= 20 ? "MEDIUM" : "LOW";

  return {
    insights: {
      spam_intelligence: {
        spam_score: score,
        spam_likelihood: risk,
        indicators,
        report_count: null,
        first_reported: null,
        last_reported: null,
        community_label: indicators.includes("PREMIUM_RATE") ? "TELEMARKETER" : null,
      },
      pattern_analysis: {
        digit_entropy: digitEntropy(digits),
        sequential_pattern: digits ? isSequential(digits) : false,
        repeated_digit_ratio: digits ? maxRepeatRatio(digits) : 0,
      },
      country,
      line_type: lineType ?? "UNKNOWN",
    },
    classification: {
      spam_category: score >= 50 ? "LIKELY_SPAM" : score >= 20 ? "SUSPICIOUS" : "CLEAR",
      block_recommended: score >= 50,
      community_consensus: "INSUFFICIENT_DATA",
    },
    recommendations: {
      primary_action: score >= 50 ? "BLOCK" : score >= 20 ? "REVIEW" : "APPROVE",
      secondary_actions: score >= 50 ? ["WARN_USER"] : [],
      user_message:
        score >= 50
          ? "High spam-risk number."
          : score >= 20
            ? "Some spam indicators present."
            : "Number appears clean.",
      business_rules: {
        sms_allowed: score < 50,
        voice_allowed: valid && score < 70,
        require_consent_verification: score >= 20,
      },
    },
    risk_assessment: {
      risk_level: risk,
      fraud_score: score,
      risk_factors: indicators,
      confidence_level: 60,
    },
    data_sources: ["libphonenumber", "heuristic-only"],
  };
}

function maxRepeatRatio(digits: string): number {
  const counts: Record<string, number> = {};
  for (const c of digits) counts[c] = (counts[c] ?? 0) + 1;
  return Math.max(...Object.values(counts)) / digits.length;
}
