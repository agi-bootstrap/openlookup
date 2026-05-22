import type { ValidatorOutput } from "../lib/handler";

interface EmailAppendInput {
  first_name: string;
  last_name: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
}

/**
 * Email-append (skip-trace style).
 *
 * Similar to phone-append — requires data-broker access. We honestly return
 * no_match with cost=0. Success-based billing matches OpenLookup's published
 * pricing model for skip-trace endpoints.
 */
export function emailAppend(input: EmailAppendInput): ValidatorOutput {
  return {
    insights: {
      query: {
        first_name: input.first_name,
        last_name: input.last_name,
        address: input.address ?? null,
        city: input.city ?? null,
        state: input.state ?? null,
        zip: input.zip ?? null,
      },
      match: {
        found: false,
        emails: [],
        confidence: 0,
        match_type: "NO_MATCH",
        note: "No skip-trace data source wired (paid feeds required)",
      },
    },
    classification: {
      append_status: "NO_MATCH",
      match_quality: "NONE",
    },
    recommendations: {
      primary_action: "ENRICH",
      secondary_actions: ["TRY_OTHER_IDENTIFIER"],
      user_message: "No email match for this contact.",
      business_rules: {},
    },
    risk_assessment: {
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: 100,
    },
    data_sources: [],
    credits_cost: 0,
  };
}
