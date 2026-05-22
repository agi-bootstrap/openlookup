import { hasMxRecordCached } from "./email";
import type { ValidatorOutput } from "../lib/handler";

interface EmailEnrichmentInput {
  first_name: string;
  last_name: string;
  company_domain: string;
}

const COMMON_PATTERNS = [
  (f: string, l: string) => `${f}.${l}`,
  (f: string, l: string) => `${f}${l}`,
  (f: string, l: string) => `${f[0]}${l}`,
  (f: string, l: string) => `${f}${l[0]}`,
  (f: string, l: string) => `${f}_${l}`,
  (f: string, l: string) => `${f}`,
  (f: string, l: string) => `${l}`,
];

/**
 * Email-enrichment.
 *
 * Predicts the most-likely work email for a person at a domain by trying
 * common patterns. Verifies MX is present on the domain to filter
 * obviously-bad outputs. Cannot verify whether the mailbox exists without
 * SMTP probing (which most providers rate-limit and many block); we mark
 * the result as "predicted" not "verified" so callers know the signal
 * strength.
 *
 * Success-based billing: cost=0 if the domain has no MX, cost=1 on a
 * predicted email.
 */
export async function emailEnrichment(
  input: EmailEnrichmentInput,
): Promise<ValidatorOutput> {
  const first = input.first_name.toLowerCase().trim();
  const last = input.last_name.toLowerCase().trim();
  const domain = input.company_domain.toLowerCase().trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");

  const mx = await hasMxRecordCached(domain);
  const found = mx.found && first.length >= 2 && last.length >= 2;

  if (!found) {
    return {
      insights: {
        query: { first_name: input.first_name, last_name: input.last_name, domain },
        match: {
          found: false,
          email: null,
          confidence: 0,
          match_type: "NO_MX",
          note: mx.found ? "Name input too short" : "Domain has no MX records",
        },
      },
      classification: { enrichment_status: "NO_MATCH" },
      recommendations: {
        primary_action: "ENRICH",
        secondary_actions: [],
        user_message: "Cannot predict email — invalid domain or insufficient name input.",
        business_rules: {},
      },
      risk_assessment: { risk_level: "LOW", fraud_score: 0, risk_factors: [], confidence_level: 100 },
      data_sources: ["dns_mx"],
      credits_cost: 0,
    };
  }

  const primary = `${COMMON_PATTERNS[0]!(first, last)}@${domain}`;
  const alternates = COMMON_PATTERNS.slice(1, 5).map((p) => `${p(first, last)}@${domain}`);

  return {
    insights: {
      query: { first_name: input.first_name, last_name: input.last_name, domain },
      match: {
        found: true,
        email: primary,
        confidence: 40,
        match_type: "PATTERN_PREDICTED",
        alternates,
        note: "Predicted from common email-pattern; mailbox existence not verified",
      },
      domain_info: {
        domain,
        mx_records_present: mx.found,
      },
    },
    classification: {
      enrichment_status: "PREDICTED",
      confidence_tier: "MEDIUM",
    },
    recommendations: {
      primary_action: "ENRICH",
      secondary_actions: ["VERIFY_VIA_EMAIL_VALIDATION"],
      user_message: "Predicted email returned. Run /email to verify deliverability.",
      business_rules: {
        treat_as_verified: false,
      },
    },
    risk_assessment: {
      risk_level: "LOW",
      fraud_score: 5,
      risk_factors: [],
      confidence_level: 40,
    },
    data_sources: ["dns_mx", "email_pattern_predictor"],
    credits_cost: 1,
  };
}
