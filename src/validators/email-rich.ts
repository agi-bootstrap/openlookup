import { checkSyntax, hasMxRecordCached, isDisposableDomain } from "./email";
import type { ValidatorOutput } from "../lib/handler";

const FREE_PROVIDERS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "me.com",
  "live.com",
  "aol.com",
  "msn.com",
  "protonmail.com",
  "proton.me",
  "yandex.com",
  "mail.com",
  "gmx.com",
  "163.com",
  "qq.com",
  "126.com",
]);

const ROLE_LOCAL_PARTS = new Set([
  "admin",
  "info",
  "support",
  "contact",
  "sales",
  "hello",
  "team",
  "help",
  "no-reply",
  "noreply",
  "billing",
  "abuse",
  "postmaster",
  "webmaster",
  "marketing",
  "office",
  "service",
  "test",
]);

export async function validateEmailRich(email: string): Promise<ValidatorOutput> {
  const syntax = checkSyntax(email);
  const normalized = email.normalize("NFKC").trim().toLowerCase();
  const [local = "", domain = ""] = normalized.split("@");
  const syntaxOk = syntax.valid;

  // OpenLookup-style HARD reject on egregiously-malformed inputs (no @, empty,
  // control chars). Semantically-invalid-but-shaped-OK emails still pass
  // through with low quality scores.
  if (!syntaxOk && syntax.reason !== "no_tld") {
    return {
      invalid: true,
      invalid_reason: "Invalid email format",
      insights: {},
      classification: {},
      recommendations: {
        primary_action: "BLOCK",
        secondary_actions: [],
        user_message: "Invalid email format.",
        business_rules: {},
      },
      risk_assessment: { risk_level: "HIGH", fraud_score: 100, risk_factors: ["INVALID_FORMAT"], confidence_level: 100 },
      data_sources: ["email_syntax"],
    };
  }
  let mxFound = false;
  let mxRecords: { exchange: string; priority: number }[] = [];
  if (syntaxOk && domain) {
    const mx = await hasMxRecordCached(domain);
    mxFound = mx.found;
    mxRecords = mx.records;
  }
  const disposable = domain ? isDisposableDomain(domain) : false;
  const free = domain ? FREE_PROVIDERS.has(domain) : false;
  const roleBased = ROLE_LOCAL_PARTS.has(local);

  const providerType = disposable
    ? "DISPOSABLE"
    : free
      ? "FREE"
      : domain
        ? "BUSINESS"
        : "UNKNOWN";
  const providerTier =
    domain === "gmail.com" || domain === "yahoo.com" || domain === "outlook.com"
      ? "TIER_1_FREE"
      : free
        ? "TIER_2_FREE"
        : disposable
          ? "DISPOSABLE"
          : "BUSINESS";
  const emailType = roleBased ? "ROLE_BASED" : "INDIVIDUAL";

  let deliverabilityScore = 0;
  if (syntaxOk) deliverabilityScore += 30;
  if (mxFound) deliverabilityScore += 50;
  if (!disposable) deliverabilityScore += 10;
  if (!roleBased) deliverabilityScore += 10;

  let riskScore = 0;
  const riskFactors: string[] = [];
  if (!syntaxOk) {
    riskScore += 60;
    riskFactors.push("INVALID_FORMAT");
  }
  if (!mxFound && syntaxOk) {
    riskScore += 40;
    riskFactors.push("NO_MX_RECORD");
  }
  if (disposable) {
    riskScore += 30;
    riskFactors.push("DISPOSABLE_DOMAIN");
  }
  if (roleBased) {
    riskScore += 10;
    riskFactors.push("ROLE_BASED_EMAIL");
  }

  const validForUse = syntaxOk && mxFound && !disposable;
  const riskLevel = riskScore >= 70 ? "CRITICAL" : riskScore >= 40 ? "HIGH" : riskScore >= 20 ? "MEDIUM" : "LOW";

  return {
    insights: {
      quality: {
        score: Math.max(0, 100 - riskScore),
        name_pattern: local.includes(".") ? "FIRST_DOT_LAST" : "SINGLE_NAME",
        syntax_valid: syntaxOk,
        typo_detected: false,
        professional_format: !roleBased && !free,
      },
      reputation: {
        honeypot_risk: roleBased ? "MEDIUM" : "LOW",
        spam_trap_risk: disposable ? "HIGH" : "NONE",
        domain_age_days: null,
        domain_reputation: disposable ? "LOW" : free ? "MEDIUM" : "UNKNOWN",
      },
      intelligence: {
        lead_score: validForUse && !free && !roleBased ? 75 : 0,
        b2b_indicator: !free && !disposable && !roleBased,
        department_hint: roleBased ? local.toUpperCase() : "INDIVIDUAL",
        seniority_indicator: "UNKNOWN",
      },
      deliverability: {
        score: deliverabilityScore,
        factors: {
          catch_all: false,
          greylisted: false,
          mx_records: mxFound,
          smtp_valid: mxFound,
          mailbox_exists: mxFound,
        },
        mx_records: mxRecords.slice(0, 3),
      },
    },
    classification: {
      email_type: emailType,
      provider_tier: providerTier,
      provider_type: providerType,
      inbox_placement: validForUse ? "INBOX" : "UNDELIVERABLE",
      engagement_potential: validForUse && !free ? "HIGH" : validForUse ? "MEDIUM" : "LOW",
      deliverability_status: validForUse
        ? "DELIVERABLE"
        : mxFound
          ? "RISKY"
          : "UNDELIVERABLE",
      mailbox_verification_state: mxFound ? "MX_VERIFIED" : "FAILED",
    },
    recommendations: {
      primary_action: riskLevel === "CRITICAL" ? "BLOCK" : riskLevel === "HIGH" ? "REVIEW" : "APPROVE",
      secondary_actions: disposable ? ["BLOCK_DISPOSABLE"] : [],
      user_message: validForUse
        ? "Email is deliverable."
        : disposable
          ? "Disposable email — reject."
          : !mxFound
            ? "Domain has no MX records."
            : "Email format is invalid.",
      business_rules: {
        segment: validForUse ? "GOOD" : "RISKY",
        allow_marketing: validForUse && !roleBased,
        allow_transactional: validForUse,
        requires_double_optin: !validForUse,
        communication_frequency: validForUse ? "STANDARD" : "REDUCED",
      },
    },
    risk_assessment: {
      risk_level: riskLevel,
      fraud_score: Math.min(100, riskScore),
      risk_factors: riskFactors,
      confidence_level: 90,
    },
    data_sources: ["email_syntax", "dns_mx", "disposable_domains"],
    // The envelope returns metadata.fallback_used on email responses. OpenLookup
    // has no degraded fallback path (syntax + MX + disposable always run), so
    // the honest value is always false — surfaced via the envelope's
    // metadata_extra mechanism.
    metadata_extra: { fallback_used: false },
  };
}
