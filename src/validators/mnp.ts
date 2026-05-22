import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { ValidatorOutput } from "../lib/handler";

/**
 * MNP (Mobile Number Portability) lookup.
 *
 * Real MNP queries require carrier API access. Without that, we honestly
 * report porting_status = UNKNOWN. We still populate the country + line
 * type so the response is useful (and so clients aren't blocked by OpenLookup
 * lock-in).
 */
export function mnpLookup(phoneNumber: string): ValidatorOutput {
  const parsed = parsePhoneNumberFromString(phoneNumber);
  const valid = parsed?.isValid() ?? false;
  const lineType = parsed?.getType();
  const country = parsed?.country ?? null;

  return {
    insights: {
      portability: {
        is_ported: null,
        porting_status: "UNKNOWN",
        port_date: null,
        original_carrier: null,
        current_carrier: null,
        port_type: null,
      },
      number_info: {
        country,
        line_type: lineType ?? "UNKNOWN",
        national_number: parsed?.nationalNumber ?? null,
        e164: parsed?.format("E.164") ?? null,
      },
    },
    classification: {
      portability_status: "UNKNOWN",
      port_history: "UNAVAILABLE",
    },
    recommendations: {
      primary_action: valid ? "APPROVE" : "BLOCK",
      secondary_actions: [],
      user_message: valid
        ? "Number format valid; porting database not consulted."
        : "Invalid number format.",
      business_rules: {
        treat_as_ported: false,
      },
    },
    risk_assessment: {
      risk_level: valid ? "LOW" : "HIGH",
      fraud_score: valid ? 10 : 80,
      risk_factors: valid ? [] : ["INVALID_FORMAT"],
      confidence_level: 40,
    },
    data_sources: ["libphonenumber"],
  };
}
