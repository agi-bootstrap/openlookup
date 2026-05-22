import type { Context } from "hono";
import { z } from "zod";
import {
  buildEnvelope,
  buildError,
  type EndpointType,
  type Recommendations,
  type RiskAssessment,
} from "./envelope";
import { getCached, setCached } from "./result-cache";
import { deduct, getOrgForKey } from "./credits";
import { mergeOneLookupShape } from "../onelookup/merge";
import { getVendorAdapter } from "../onelookup/vendor";
import type { ShapeBuilder } from "../onelookup/types";

/**
 * Output of a validator: everything an envelope needs except request metadata.
 */
export interface ValidatorOutput {
  insights: Record<string, unknown>;
  classification: Record<string, unknown>;
  recommendations: Recommendations;
  risk_assessment: RiskAssessment;
  /** Sources actually consulted for this call (e.g., libphonenumber, dns). */
  data_sources: string[];
  /**
   * Endpoint-specific extra metadata keys merged into `data.metadata` by the
   * handler. For fields 1Lookup returns on some endpoints only (e.g. email's
   * `fallback_used`). Survives the result cache.
   */
  metadata_extra?: Record<string, unknown>;
  /**
   * Override the default 1-credit cost. Set to 0 to charge nothing (e.g.
   * mobile-finder when nothing was found).
   */
  credits_cost?: number;
  /**
   * Set to true when the input failed format-level validation. The handler
   * converts this into HTTP 400 + a VALIDATION_FAILED error envelope,
   * matching OpenLookup's behavior on malformed phone/email/IP inputs. When
   * unset/false the response is HTTP 200 with the envelope.
   */
  invalid?: boolean;
  /** Optional override of the error message when `invalid` is true. */
  invalid_reason?: string;
}

export interface HandlerSpec<I, NormI extends string> {
  endpoint: EndpointType;
  /** Zod schema for request body. */
  requestSchema: z.ZodType<I>;
  /**
   * Extract a stable, lowercased, trimmed string key from the parsed input —
   * used both for caching and for the request.input echo (if you want the
   * raw input echoed, return it from validate() inside insights).
   */
  cacheKey: (parsed: I) => NormI;
  /**
   * The expensive call. Receives the parsed input and returns content for the
   * envelope. May throw — the handler treats throws as 500 INTERNAL_ERROR.
   */
  validate: (parsed: I) => Promise<ValidatorOutput> | ValidatorOutput;
  /** Default credit cost when validator doesn't override. */
  defaultCost?: number;
  /**
   * Optional 1Lookup-compatibility shape builder. When set, runHandler invokes
   * it after the native validator and merges its 1Lookup-shaped blocks onto the
   * result before caching and enveloping. May throw — the handler treats throws
   * as 500 INTERNAL_ERROR.
   */
  oneLookupShape?: ShapeBuilder<I>;
}

/**
 * Standard handler: every /api/v1/* POST route is a thin wrapper around this.
 *
 * Order of operations:
 *   1. Parse body (strict schema). Honor bypass_cache (top-level boolean).
 *   2. If !bypass and we have a cache hit -> respond cached, charge 0 credits.
 *   3. Otherwise call validator, then deduct credits (402 on insufficient).
 *   4. Store result in cache for the next 7 days.
 *   5. Wrap in envelope, return.
 */
export async function runHandler<I, NormI extends string>(
  c: Context,
  spec: HandlerSpec<I, NormI>,
): Promise<Response> {
  const startedAt = performance.now();

  const json = await c.req.json().catch(() => null);
  const bypassCache = !!(json && typeof json === "object" && (json as Record<string, unknown>).bypass_cache === true);

  // Validate against schema (without the bypass_cache field — it's "global").
  const cleaned =
    json && typeof json === "object"
      ? Object.fromEntries(Object.entries(json as Record<string, unknown>).filter(([k]) => k !== "bypass_cache"))
      : json;
  const parsed = spec.requestSchema.safeParse(cleaned);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    // Zod v4 carries "received: undefined" inside the message rather than as
    // a distinct field, so detect the missing-field case by message text.
    const isMissing =
      first?.code === "invalid_type" &&
      (first.message?.toLowerCase().includes("received undefined") ?? false);
    const code = isMissing ? "MISSING_FIELD" : "INVALID_INPUT";
    const message = isMissing
      ? `Missing required field: ${first?.path.join(".") || "body"}`
      : first?.message || "Invalid input";
    return c.json(buildError(code, message, "api_error"), 400);
  }

  const normInput = spec.cacheKey(parsed.data);

  // Resolve org for credit accounting. apiKeyMiddleware has already authed.
  const auth = c.req.header("Authorization") ?? "";
  const plaintext = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const org = getOrgForKey(plaintext);

  // Cache lookup
  if (!bypassCache) {
    const hit = getCached(spec.endpoint, normInput);
    if (hit) {
      const env = buildEnvelope({
        type: spec.endpoint,
        input: parsed.data,
        startedAt,
        insights: hit.insights,
        classification: hit.classification,
        recommendations: hit.recommendations,
        risk_assessment: hit.risk_assessment,
        metadata: {
          cache_hit: true,
          credits_used: 0,
          credits_remaining: org?.credits_remaining ?? 0,
          data_sources: hit.data_sources,
          cached_at: hit.cachedAt,
        },
        metadata_extra: hit.metadata_extra,
      });
      c.header("Cache-Control", "no-store");
      return c.json(env, 200);
    }
  }

  // Cache miss -> run validator
  let result: ValidatorOutput;
  try {
    result = await spec.validate(parsed.data);
  } catch (e) {
    console.error(`[${spec.endpoint}] validator threw`, e);
    return c.json(buildError("INTERNAL_ERROR", "internal_error", "server_error"), 500);
  }

  // Format-invalid input: OpenLookup-style 400. No credit charge, no cache write.
  if (result.invalid) {
    return c.json(
      buildError(
        "VALIDATION_FAILED",
        result.invalid_reason ?? `Invalid input for ${spec.endpoint}`,
        "api_error",
      ),
      400,
    );
  }

  // 1Lookup-compatibility layer: merge endpoint-specific 1Lookup-shaped blocks
  // onto the native validator output before it is cached and enveloped.
  if (spec.oneLookupShape) {
    try {
      const shape = await spec.oneLookupShape({
        parsed: parsed.data,
        native: result,
        vendor: getVendorAdapter(),
      });
      result = mergeOneLookupShape(result, shape);
    } catch (e) {
      console.error(`[${spec.endpoint}] oneLookupShape threw`, e);
      return c.json(buildError("INTERNAL_ERROR", "internal_error", "server_error"), 500);
    }
  }

  const cost = result.credits_cost ?? spec.defaultCost ?? 1;

  // Deduct credits (skip if no org — gives back-compat with legacy paths that
  // don't have credit gating; the new /api/v1 routes will always have org).
  // `creditsUsed` is past-tense: it tracks what was ACTUALLY deducted, so it
  // stays 0 unless a deduction succeeds. Reporting the nominal `cost` when no
  // deduction occurred (no-org key, or cost 0) would make a billing
  // reconciliation consumer overcount.
  let creditsRemaining = org?.credits_remaining ?? 0;
  let creditsUsed = 0;
  if (org && cost > 0) {
    const dr = deduct(org.org_id, cost);
    if (!dr.ok) {
      return c.json(
        buildError("INSUFFICIENT_CREDITS", "Insufficient credits", "billing_error"),
        402,
      );
    }
    creditsRemaining = dr.remaining;
    creditsUsed = cost;
  }

  // Cache the result for next time
  setCached(spec.endpoint, normInput, {
    cachedAt: new Date().toISOString(),
    originalProcessingMs: Math.round(performance.now() - startedAt),
    insights: result.insights,
    classification: result.classification,
    recommendations: result.recommendations,
    risk_assessment: result.risk_assessment,
    data_sources: result.data_sources,
    metadata_extra: result.metadata_extra,
  });

  const env = buildEnvelope({
    type: spec.endpoint,
    input: parsed.data,
    startedAt,
    insights: result.insights,
    classification: result.classification,
    recommendations: result.recommendations,
    risk_assessment: result.risk_assessment,
    metadata: {
      cache_hit: false,
      credits_used: creditsUsed,
      credits_remaining: creditsRemaining,
      data_sources: result.data_sources,
    },
    metadata_extra: result.metadata_extra,
  });
  c.header("Cache-Control", "no-store");
  return c.json(env, 200);
}
