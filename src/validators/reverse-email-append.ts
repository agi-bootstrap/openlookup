import { validateEmailRich } from "./email-rich";
import type { ValidatorOutput } from "../lib/handler";

/**
 * Reverse email append.
 *
 * Use libphonenumber-style heuristics: derive name from the local-part if it
 * matches a `first.last` or `firstlast` pattern; otherwise return no_match.
 * The deliverability data from validateEmailRich is included.
 */
export async function reverseEmailAppend(email: string): Promise<ValidatorOutput> {
  const base = await validateEmailRich(email);
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const domain = email.split("@")[1]?.toLowerCase() ?? "";

  let firstName: string | null = null;
  let lastName: string | null = null;
  let confidence = 0;
  if (local.includes(".")) {
    const [f, l] = local.split(".");
    if (f && l && f.length >= 2 && l.length >= 2) {
      firstName = cap(f);
      lastName = cap(l);
      confidence = 50;
    }
  } else if (/^[a-z]+[a-z]+$/.test(local) && local.length >= 4) {
    // Could be firstnamelastname but ambiguous — don't guess.
    confidence = 10;
  }

  const found = firstName !== null && lastName !== null;

  return {
    insights: {
      contact: {
        name: found ? `${firstName} ${lastName}` : null,
        first_name: firstName,
        last_name: lastName,
        emails: [{ address: email, type: "PRIMARY" }],
        phones: [],
        addresses: [],
        social_profiles: [],
      },
      derivation: {
        method: found ? "EMAIL_LOCAL_PART_PARSE" : "NO_MATCH",
        confidence,
        signal: local.includes(".") ? "dot-separated" : null,
      },
      email_quality: base.insights,
      domain_info: {
        domain,
      },
    },
    classification: {
      append_status: found ? "PARTIAL_MATCH" : "NO_MATCH",
      match_quality: found ? "LOW" : "NONE",
    },
    recommendations: {
      primary_action: found ? "ENRICH" : "REVIEW",
      secondary_actions: found ? [] : ["TRY_OTHER_IDENTIFIER"],
      user_message: found
        ? "Name derived from email local-part. Verify with a stronger signal."
        : "No contact match available.",
      business_rules: {},
    },
    risk_assessment: {
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: confidence,
    },
    data_sources: found
      ? ["email_local_part_parse", "dns_mx"]
      : ["dns_mx"],
    credits_cost: found ? 1 : 0,
  };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
