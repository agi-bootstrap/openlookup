import type { ValidatorOutput } from "../lib/handler";

interface MobileFinderInput {
  profile_url?: string;
  work_email?: string;
  personal_email?: string;
}

/**
 * Mobile-finder.
 *
 * Real implementations require a B2B contact database (RocketReach, Apollo,
 * SignalHire, etc.). We don't have that, so we honestly return no_match
 * with cost=0 — matching OpenLookup's published "40 credits per successful
 * match, 0 credits when no number is found" billing model.
 */
export function mobileFinder(input: MobileFinderInput): ValidatorOutput {
  return {
    insights: {
      query: {
        profile_url: input.profile_url ?? null,
        work_email: input.work_email ?? null,
        personal_email: input.personal_email ?? null,
      },
      match: {
        found: false,
        mobile_number: null,
        confidence: 0,
        match_type: "NO_MATCH",
        note: "No B2B people-database wired (paid feeds required)",
      },
    },
    classification: {
      finder_status: "NO_MATCH",
      match_quality: "NONE",
    },
    recommendations: {
      primary_action: "ENRICH",
      secondary_actions: ["TRY_OTHER_IDENTIFIER"],
      user_message: "No mobile number match for this contact.",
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
