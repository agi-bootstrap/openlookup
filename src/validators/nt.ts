import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { ValidatorOutput } from "../lib/handler";

const TYPE_TO_LINE: Record<string, string> = {
  MOBILE: "MOBILE",
  FIXED_LINE: "LANDLINE",
  FIXED_LINE_OR_MOBILE: "MOBILE_OR_LANDLINE",
  TOLL_FREE: "TOLL_FREE",
  VOIP: "VOIP",
  PREMIUM_RATE: "PREMIUM_RATE",
  SHARED_COST: "SHARED_COST",
  PAGER: "PAGER",
  PERSONAL_NUMBER: "PERSONAL_NUMBER",
  UAN: "UAN",
  VOICEMAIL: "VOICEMAIL",
};

/**
 * NT (Number Type) lookup. Classifies the number into mobile / landline /
 * VoIP / toll-free / etc. and reports validity + country. Backed entirely
 * by libphonenumber — no external feeds needed.
 */
export function ntLookup(phoneNumber: string): ValidatorOutput {
  const parsed = parsePhoneNumberFromString(phoneNumber);
  const valid = parsed?.isValid() ?? false;
  const lineType = parsed?.getType();
  const mappedType = (lineType && TYPE_TO_LINE[lineType]) || "UNKNOWN";
  const country = parsed?.country ?? null;

  return {
    insights: {
      number_type: {
        type: mappedType,
        is_mobile: mappedType === "MOBILE",
        is_landline: mappedType === "LANDLINE",
        is_voip: mappedType === "VOIP",
        is_toll_free: mappedType === "TOLL_FREE",
        is_premium: mappedType === "PREMIUM_RATE",
      },
      validation: {
        valid_format: valid,
        possible: parsed?.isPossible() ?? false,
        country,
        country_calling_code: parsed?.countryCallingCode ?? null,
        e164: parsed?.format("E.164") ?? null,
        national: parsed?.format("NATIONAL") ?? null,
      },
    },
    classification: {
      line_type: mappedType,
      number_format: valid ? "E.164_VALID" : "INVALID",
    },
    recommendations: {
      primary_action: valid ? "APPROVE" : "BLOCK",
      secondary_actions: [],
      user_message: valid ? "Number type identified." : "Invalid number format.",
      business_rules: {
        sms_allowed: mappedType === "MOBILE",
        voice_allowed: valid && mappedType !== "PREMIUM_RATE",
      },
    },
    risk_assessment: {
      risk_level: valid ? "LOW" : "HIGH",
      fraud_score: valid ? (mappedType === "PREMIUM_RATE" ? 40 : 10) : 80,
      risk_factors: valid ? [] : ["INVALID_FORMAT"],
      confidence_level: 90,
    },
    data_sources: ["libphonenumber"],
  };
}
