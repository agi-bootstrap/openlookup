import { describe, it, expect } from "bun:test";
import { mergeOneLookupShape } from "../../src/onelookup/merge";
import type { ValidatorOutput } from "../../src/lib/handler";

function nativeFixture(): ValidatorOutput {
  return {
    insights: { native_block: { y: 2 } },
    classification: { native_class: "A" },
    recommendations: {
      primary_action: "APPROVE",
      secondary_actions: [],
      user_message: "ok",
      business_rules: { native_rule: true },
    },
    risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 },
    data_sources: ["libphonenumber"],
  };
}

describe("mergeOneLookupShape", () => {
  it("adds 1lookup insights blocks alongside native ones", () => {
    const merged = mergeOneLookupShape(nativeFixture(), {
      insights: { hlr_result: { id: null } },
    });
    expect(merged.insights.native_block).toEqual({ y: 2 });
    expect(merged.insights.hlr_result).toEqual({ id: null });
  });

  it("merges classification and business_rules", () => {
    const merged = mergeOneLookupShape(nativeFixture(), {
      classification: { lookup_type: "hlr" },
      business_rules: { allow_sms: false },
    });
    expect(merged.classification.native_class).toBe("A");
    expect(merged.classification.lookup_type).toBe("hlr");
    expect(merged.recommendations.business_rules.native_rule).toBe(true);
    expect(merged.recommendations.business_rules.allow_sms).toBe(false);
  });

  it("1lookup value wins on a key collision", () => {
    const merged = mergeOneLookupShape(nativeFixture(), {
      classification: { native_class: "B" },
    });
    expect(merged.classification.native_class).toBe("B");
  });

  it("carries metadata_extra through", () => {
    const merged = mergeOneLookupShape(nativeFixture(), {
      metadata_extra: { lookup_source: "vendor" },
    });
    expect(merged.metadata_extra).toEqual({ lookup_source: "vendor" });
  });

  it("is a no-op when the shape output is empty", () => {
    const merged = mergeOneLookupShape(nativeFixture(), {});
    expect(merged.insights).toEqual({ native_block: { y: 2 } });
    expect(merged.metadata_extra).toBeUndefined();
  });

  it("does not mutate the native input", () => {
    const native = nativeFixture();
    const originalInsights = native.insights;
    mergeOneLookupShape(native, { insights: { extra: true } });
    expect(native.insights).toBe(originalInsights); // same reference — not replaced
    expect(native.insights).not.toHaveProperty("extra"); // not mutated
  });
});
