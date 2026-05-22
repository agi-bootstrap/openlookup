import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { ValidatorOutput } from "../lib/handler";

/**
 * HLR (Home Location Register) lookup.
 *
 * A real HLR query hits SS7 / SMSC infrastructure via a carrier API
 * (Telnyx, Telstra, etc.). We don't have that here. What we CAN do honestly:
 *
 *   - Use libphonenumber to identify country + line type (mobile vs landline)
 *   - Set is_reachable = true for valid mobile numbers (format-only signal)
 *   - Mark `verification_method: "format-only"` so callers know the source
 *
 * For non-mobile or invalid numbers we return is_reachable=false with reason.
 */
export function hlrLookup(phoneNumber: string): ValidatorOutput {
  const parsed = parsePhoneNumberFromString(phoneNumber);
  const valid = parsed?.isValid() ?? false;
  const lineType = parsed?.getType();
  const country = parsed?.country ?? null;
  const isMobile = lineType === "MOBILE";

  let reachable = false;
  let reason = "Invalid format";
  if (valid && isMobile) {
    reachable = true;
    reason = "Format valid; live HLR not consulted (no SS7 carrier in this build)";
  } else if (valid && !isMobile) {
    reason = `Not a mobile line (${lineType ?? "UNKNOWN"})`;
  }

  return {
    insights: {
      connectivity: {
        msisdn: phoneNumber,
        is_reachable: reachable,
        reachable_status: reachable ? "1" : "0",
        reason,
        verification_method: valid ? "format-only" : "format-rejected",
      },
      network: {
        mcc: null, // mobile country code requires HLR
        mnc: null, // mobile network code requires HLR
        original_mcc: null,
        original_mnc: null,
        country,
        roaming: false,
        roaming_country: null,
      },
      carrier: {
        name: null,
        type: lineType ?? "UNKNOWN",
      },
      ported: {
        is_ported: null, // no porting DB available
        original_network: null,
        current_network: null,
      },
    },
    classification: {
      connection_status: reachable ? "ACTIVE" : "INACTIVE_OR_UNVERIFIED",
      mobile_subscriber: isMobile,
      international_format_valid: valid,
    },
    recommendations: {
      primary_action: reachable ? "APPROVE" : "REVIEW",
      secondary_actions: reachable ? [] : ["TRY_ALTERNATE_CHANNEL"],
      user_message: reachable ? "Number format valid for SMS." : reason,
      business_rules: {
        sms_allowed: reachable && isMobile,
        voice_allowed: valid,
      },
    },
    risk_assessment: {
      risk_level: valid ? "LOW" : "HIGH",
      fraud_score: valid ? 10 : 80,
      risk_factors: valid ? [] : ["INVALID_FORMAT"],
      confidence_level: 50,
    },
    data_sources: ["libphonenumber"],
  };
}
