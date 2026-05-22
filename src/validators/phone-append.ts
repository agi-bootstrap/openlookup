import type { ValidatorOutput } from "../lib/handler";

interface PhoneAppendInput {
  first_name: string;
  last_name: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
}

/**
 * Phone-append (skip-trace style).
 *
 * Identifying a phone from a name+address requires access to public-records
 * data brokers (LexisNexis, TLO, IDI, etc.). We don't have those, so this
 * endpoint honestly reports no match — and charges 0 credits when there's
 * no result, matching OpenLookup's success-based billing for skip-trace.
 *
 * The shape is still produced so the contract matches; downstream callers
 * can probe `match.found` and react.
 */
export function phoneAppend(input: PhoneAppendInput): ValidatorOutput {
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
        phones: [],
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
      user_message: "No phone match for this contact.",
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
