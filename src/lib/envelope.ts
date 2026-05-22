import { randomUUID } from "node:crypto";

/**
 * OpenLookup-style response envelope.
 *
 * Wraps any validator output in the canonical
 *   { success: true, data: { request, insights, classification, metadata,
 *                            recommendations, risk_assessment } }
 * shape that the real OpenLookup API returns. See `comparison/SHAPES.md` for the
 * captured wire format.
 *
 * Callers populate `insights`, `classification`, `recommendations`, and
 * `risk_assessment` with endpoint-specific content; this helper supplies the
 * `request` block (id, type, input, timestamp, processing_time_ms) and the
 * `metadata` block (cache_hit, api_version, credits_used, credits_remaining,
 * data_sources, schema_version).
 */

export type EndpointType =
  | "phone"
  | "email"
  | "ip"
  | "phone-spam"
  | "phone-scrub"
  | "reverse-ip-append"
  | "website-scraper"
  | "domain-seo-intelligence"
  | "website-contacts-scraper"
  | "search-intent-lookup"
  | "phone-append"
  | "email-append"
  | "reverse-email-append"
  | "reverse-phone-lookup"
  | "hlr-lookup"
  | "mnp-lookup"
  | "nt-lookup"
  | "mobile-finder"
  | "email-enrichment";

export interface RiskAssessment {
  risk_level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  fraud_score?: number;
  risk_factors: string[];
  confidence_level: number;
}

export interface Recommendations {
  primary_action: "APPROVE" | "REVIEW" | "BLOCK" | "ENRICH" | "RETRY";
  secondary_actions: string[];
  user_message: string;
  business_rules: Record<string, unknown>;
}

export interface BuildEnvelopeInput<I> {
  type: EndpointType;
  input: I;
  startedAt: number;
  insights: Record<string, unknown>;
  classification: Record<string, unknown>;
  recommendations: Recommendations;
  risk_assessment: RiskAssessment;
  metadata: {
    cache_hit: boolean;
    credits_used: number;
    credits_remaining: number;
    data_sources: string[];
    cached_at?: string;
  };
  /**
   * Endpoint-specific extra metadata keys merged into `data.metadata`. Used
   * for fields 1Lookup returns on some endpoints but not others (e.g. email's
   * `fallback_used`). Canonical metadata keys always take precedence.
   */
  metadata_extra?: Record<string, unknown>;
}

export interface Envelope<I> {
  success: true;
  data: {
    request: {
      id: string;
      type: EndpointType;
      input: I;
      timestamp: string;
      processing_time_ms: number;
    };
    insights: Record<string, unknown>;
    classification: Record<string, unknown>;
    metadata: {
      cache_hit: boolean;
      api_version: "1.0";
      credits_used: number;
      data_sources: string[];
      schema_version: "1.0";
      credits_remaining: number;
      cached_at?: string;
      /** Endpoint-specific extra metadata keys (see BuildEnvelopeInput). */
      [key: string]: unknown;
    };
    recommendations: Recommendations;
    risk_assessment: RiskAssessment;
  };
}

export function buildEnvelope<I>(args: BuildEnvelopeInput<I>): Envelope<I> {
  const now = new Date();
  return {
    success: true,
    data: {
      request: {
        id: randomUUID(),
        type: args.type,
        input: args.input,
        timestamp: now.toISOString(),
        processing_time_ms: Math.round(performance.now() - args.startedAt),
      },
      insights: args.insights,
      classification: args.classification,
      metadata: {
        // Extras first so the canonical keys below always take precedence.
        ...(args.metadata_extra ?? {}),
        cache_hit: args.metadata.cache_hit,
        api_version: "1.0",
        credits_used: args.metadata.credits_used,
        data_sources: args.metadata.data_sources,
        schema_version: "1.0",
        credits_remaining: args.metadata.credits_remaining,
        ...(args.metadata.cached_at ? { cached_at: args.metadata.cached_at } : {}),
      },
      recommendations: args.recommendations,
      risk_assessment: args.risk_assessment,
    },
  };
}

/** OpenLookup error envelope (always HTTP 4xx/5xx). */
export interface ErrorEnvelope {
  success: false;
  error: {
    message: string;
    code: ErrorCode;
    type: ErrorType;
  };
}

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "MISSING_FIELD"
  | "INVALID_INPUT"
  | "UNAUTHORIZED"
  | "INSUFFICIENT_CREDITS"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "NOT_FOUND";

export type ErrorType =
  | "api_error"
  | "authentication_error"
  | "rate_limit_error"
  | "server_error"
  | "billing_error";

export function buildError(code: ErrorCode, message: string, type: ErrorType): ErrorEnvelope {
  return { success: false, error: { message, code, type } };
}
