import { describe, it, expect } from "bun:test";
import { buildEnvelope, buildError } from "../../src/lib/envelope";

describe("buildEnvelope", () => {
  it("produces the canonical OpenLookup wire shape", () => {
    const env = buildEnvelope({
      type: "phone",
      input: { phone_number: "+14155552671" },
      startedAt: performance.now() - 100,
      insights: { foo: "bar" },
      classification: { line_type: "MOBILE" },
      recommendations: {
        primary_action: "APPROVE",
        secondary_actions: [],
        user_message: "ok",
        business_rules: {},
      },
      risk_assessment: {
        risk_level: "LOW",
        fraud_score: 5,
        risk_factors: [],
        confidence_level: 90,
      },
      metadata: {
        cache_hit: false,
        credits_used: 1,
        credits_remaining: 4999,
        data_sources: ["libphonenumber"],
      },
    });

    expect(env.success).toBe(true);
    expect(env.data.request.type).toBe("phone");
    expect(env.data.request.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(env.data.request.processing_time_ms).toBeGreaterThanOrEqual(0);
    expect(env.data.metadata.api_version).toBe("1.0");
    expect(env.data.metadata.schema_version).toBe("1.0");
    expect(env.data.metadata.credits_remaining).toBe(4999);
    expect(env.data.insights.foo).toBe("bar");
    expect(env.data.classification.line_type).toBe("MOBILE");
    expect(env.data.recommendations.primary_action).toBe("APPROVE");
    expect(env.data.risk_assessment.risk_level).toBe("LOW");
  });

  it("includes cached_at only when present", () => {
    const env = buildEnvelope({
      type: "ip",
      input: { ip: "8.8.8.8" },
      startedAt: performance.now(),
      insights: {},
      classification: {},
      recommendations: {
        primary_action: "APPROVE",
        secondary_actions: [],
        user_message: "",
        business_rules: {},
      },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 },
      metadata: { cache_hit: false, credits_used: 1, credits_remaining: 99, data_sources: [] },
    });
    expect("cached_at" in env.data.metadata).toBe(false);
  });

  it("includes cached_at when supplied", () => {
    const env = buildEnvelope({
      type: "ip",
      input: { ip: "8.8.8.8" },
      startedAt: performance.now(),
      insights: {},
      classification: {},
      recommendations: {
        primary_action: "APPROVE",
        secondary_actions: [],
        user_message: "",
        business_rules: {},
      },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 },
      metadata: {
        cache_hit: true,
        credits_used: 0,
        credits_remaining: 99,
        data_sources: [],
        cached_at: "2026-05-21T05:20:00.000Z",
      },
    });
    expect(env.data.metadata.cached_at).toBe("2026-05-21T05:20:00.000Z");
  });

  it("surfaces metadata_extra fields into data.metadata", () => {
    const env = buildEnvelope({
      type: "email",
      input: { email: "a@b.com" },
      startedAt: performance.now(),
      insights: {},
      classification: {},
      recommendations: {
        primary_action: "APPROVE",
        secondary_actions: [],
        user_message: "",
        business_rules: {},
      },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 },
      metadata: { cache_hit: false, credits_used: 1, credits_remaining: 99, data_sources: [] },
      metadata_extra: { fallback_used: false },
    });
    expect(env.data.metadata.fallback_used).toBe(false);
  });

  it("omits metadata_extra keys when none are supplied", () => {
    const env = buildEnvelope({
      type: "phone",
      input: { phone_number: "+14155552671" },
      startedAt: performance.now(),
      insights: {},
      classification: {},
      recommendations: {
        primary_action: "APPROVE",
        secondary_actions: [],
        user_message: "",
        business_rules: {},
      },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 },
      metadata: { cache_hit: false, credits_used: 1, credits_remaining: 99, data_sources: [] },
    });
    expect("fallback_used" in env.data.metadata).toBe(false);
  });
});

describe("buildError", () => {
  it("produces the canonical OpenLookup error shape", () => {
    const err = buildError("INVALID_INPUT", "Invalid email format", "api_error");
    expect(err.success).toBe(false);
    expect(err.error.code).toBe("INVALID_INPUT");
    expect(err.error.message).toBe("Invalid email format");
    expect(err.error.type).toBe("api_error");
  });
});
