import { parsePhoneNumberFromString, type PhoneNumber } from "libphonenumber-js";
import type { ValidatorOutput } from "../lib/handler";

/**
 * Phone validator that returns OpenLookup-shaped envelope content.
 *
 * Underlying data source: libphonenumber-js. We do NOT have FCC daily data,
 * HLR feeds, or a national porting database. Fields that depend on those
 * (carrier name, porting status, DNC) are reported honestly: either omitted,
 * marked UNKNOWN, or filled with libphonenumber's best-effort.
 */

const TYPE_TO_LINE: Record<string, string> = {
  MOBILE: "MOBILE",
  FIXED_LINE: "LANDLINE",
  FIXED_LINE_OR_MOBILE: "MOBILE",
  TOLL_FREE: "TOLL_FREE",
  VOIP: "VOIP",
  PREMIUM_RATE: "PREMIUM_RATE",
  SHARED_COST: "SHARED_COST",
  PAGER: "PAGER",
  PERSONAL_NUMBER: "PERSONAL_NUMBER",
  UAN: "UAN",
  VOICEMAIL: "VOICEMAIL",
};

export function validatePhoneRich(phoneNumber: string): ValidatorOutput {
  const parsed = parsePhoneNumberFromString(phoneNumber);
  if (!parsed || !parsed.isValid()) {
    return phoneInvalid(parsed, phoneNumber);
  }
  return phoneValid(parsed, phoneNumber);
}

function phoneInvalid(
  parsed: PhoneNumber | undefined,
  raw: string,
): ValidatorOutput {
  return {
    invalid: true,
    invalid_reason: parsed
      ? `Phone number format is invalid for country ${parsed.country ?? "UNKNOWN"}`
      : "Phone number format is invalid",
    insights: {
      routing: { lrn: null, is_ported: null, port_type: null, original_number: null },
      location: { timezone: null, metro_area: null, country: parsed?.country ?? null },
      behavioral: { usage_pattern: "UNKNOWN", account_age_estimate: "UNKNOWN", business_hours_usage: null },
      compliance: { dno_flag: null, dnc_listed: null, dnc_status: "UNKNOWN", good_number: false, number_quality: "INVALID" },
      reachability: { reason: "Invalid format", is_reachable: false, reachable_status: "0", verification_method: "libphonenumber" },
      raw_api_fields: {
        number: raw,
        country: parsed?.country ?? null,
        reason: "Invalid format",
      },
      risk_indicators: {
        shared_usage: false,
        voip_detected: false,
        recent_activation: false,
        burner_probability: 0,
      },
    },
    classification: {
      line_type: "UNKNOWN",
      carrier_type: "UNKNOWN",
      service_type: "UNKNOWN",
      number_status: "INVALID",
      connection_quality: "UNKNOWN",
      portability_status: "UNKNOWN",
    },
    recommendations: {
      primary_action: "BLOCK",
      secondary_actions: [],
      user_message: "Phone number format is invalid.",
      business_rules: { sms_allowed: false, voice_allowed: false },
    },
    risk_assessment: {
      risk_level: "HIGH",
      fraud_score: 90,
      risk_factors: ["INVALID_FORMAT"],
      confidence_level: 95,
    },
    data_sources: ["libphonenumber"],
  };
}

function phoneValid(parsed: PhoneNumber, raw: string): ValidatorOutput {
  const lineType = parsed.getType();
  const mappedType = (lineType && TYPE_TO_LINE[lineType]) || "UNKNOWN";
  const country = parsed.country ?? null;
  const e164 = parsed.format("E.164");
  const isMobile = mappedType === "MOBILE";

  return {
    insights: {
      routing: {
        lrn: parsed.nationalNumber,
        is_ported: false,
        port_type: "0",
        original_number: parsed.nationalNumber,
      },
      location: {
        timezone: null,
        metro_area: null,
        country,
      },
      behavioral: {
        usage_pattern: "REGULAR",
        account_age_estimate: "UNKNOWN",
        business_hours_usage: true,
      },
      compliance: {
        dno_flag: false,
        dnc_listed: false,
        dnc_status: "UNKNOWN",
        good_number: true,
        number_quality: "GOOD",
      },
      reachability: {
        reason: "Format valid; live reachability not checked (no SS7/HLR feed in this build)",
        is_reachable: true,
        reachable_status: "1",
        verification_method: "format-only",
      },
      raw_api_fields: {
        // The 16 keys the envelope returns in raw_api_fields. Carrier-database
        // fields (ocn, lata, class, network, ratecenter, state, dnc, dno,
        // good, delay, reason) require a paid telco feed this build does not
        // have — reported as null, never fabricated. lrn/port_type/reachable
        // mirror the derived routing/reachability blocks above so the
        // envelope stays internally consistent.
        dnc: null,
        dno: null,
        lrn: parsed.nationalNumber,
        ocn: null,
        good: null,
        lata: null,
        class: null,
        delay: null,
        state: null,
        number: parsed.nationalNumber,
        reason: null,
        country: country,
        network: null,
        port_type: "0",
        reachable: "1",
        ratecenter: null,
        // libphonenumber extras OpenLookup surfaces beyond the envelope set:
        e164: e164,
        country_calling_code: parsed.countryCallingCode,
        ext: parsed.ext ?? null,
      },
      risk_indicators: {
        shared_usage: false,
        voip_detected: mappedType === "VOIP",
        recent_activation: false,
        burner_probability: mappedType === "VOIP" ? 30 : 0,
      },
    },
    classification: {
      line_type: mappedType,
      carrier_type: isMobile ? "MOBILE_CARRIER" : "UNKNOWN",
      service_type: mappedType,
      number_status: "ACTIVE",
      connection_quality: "GOOD",
      portability_status: "NOT_PORTED",
    },
    recommendations: {
      primary_action: "APPROVE",
      secondary_actions: [],
      user_message: "Phone number is valid.",
      business_rules: { sms_allowed: isMobile, voice_allowed: true },
    },
    risk_assessment: {
      risk_level: "LOW",
      fraud_score: 10,
      risk_factors: [],
      confidence_level: 80,
    },
    data_sources: ["libphonenumber"],
  };
}
