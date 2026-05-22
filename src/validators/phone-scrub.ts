import { parsePhoneNumberFromString } from "libphonenumber-js";
import { detectSpamHeuristics } from "./phone-spam";
import type { ValidatorOutput } from "../lib/handler";

/**
 * Phone-scrub: combine format validation + spam heuristics + (honest)
 * DNC-status placeholder. Without access to the FCC/CTIA DNC registry,
 * dnc_listed is reported as UNKNOWN — this is the truthful answer rather
 * than guessing.
 */
export function scrubPhone(phoneNumber: string): ValidatorOutput {
  const parsed = parsePhoneNumberFromString(phoneNumber);
  const valid = parsed?.isValid() ?? false;
  const lineType = parsed?.getType() ?? "UNKNOWN";
  const country = parsed?.country ?? null;

  const spam = detectSpamHeuristics(phoneNumber);
  const spamRisk = (spam.risk_assessment.fraud_score ?? 0) as number;

  const tcpaSafe = valid && lineType !== "PREMIUM_RATE" && spamRisk < 50;

  return {
    insights: {
      scrub_result: {
        valid_format: valid,
        line_type: lineType,
        country,
        dnc_listed: null, // no DNC feed available
        dnc_status: "UNKNOWN",
        litigator_listed: null,
        litigator_status: "UNKNOWN",
        wireless: lineType === "MOBILE",
        spam_score: spamRisk,
        tcpa_safe_to_call: tcpaSafe,
      },
      compliance: {
        tcpa_eligible: tcpaSafe,
        notes: [
          "DNC registry not consulted (no FCC/CTIA feed wired)",
          "Litigator list not consulted",
        ],
      },
    },
    classification: {
      scrub_status: valid ? "SCRUBBED" : "INVALID",
      action: tcpaSafe ? "CALLABLE" : "DO_NOT_CALL",
      confidence: valid ? "MEDIUM" : "HIGH",
    },
    recommendations: {
      primary_action: tcpaSafe ? "APPROVE" : "BLOCK",
      secondary_actions: tcpaSafe ? [] : ["CONFIRM_OPT_IN"],
      user_message: tcpaSafe
        ? "Number passes format + spam scrub."
        : "Number flagged for review.",
      business_rules: {
        sms_allowed: tcpaSafe && lineType === "MOBILE",
        voice_allowed: tcpaSafe,
        require_consent_verification: !tcpaSafe,
      },
    },
    risk_assessment: {
      risk_level: tcpaSafe ? "LOW" : spamRisk >= 50 ? "HIGH" : "MEDIUM",
      fraud_score: spamRisk,
      risk_factors: tcpaSafe ? [] : ["NO_DNC_DATA"],
      confidence_level: 60,
    },
    data_sources: ["libphonenumber", "heuristic-spam"],
  };
}
