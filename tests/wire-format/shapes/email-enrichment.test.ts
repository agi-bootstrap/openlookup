import { describe, it, expect } from "bun:test";
import { emailEnrichmentShape } from "../../../src/wire-format/shapes/email-enrichment";
import { NullVendorAdapter } from "../../../src/wire-format/vendor";
import { expectCoversFixture } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const parsed = { first_name: "Jane", last_name: "Doe", company_domain: "acme.com" };

describe("emailEnrichmentShape — empty native (no prediction)", () => {
  it("emits every envelope field path for email-enrichment", async () => {
    const out = await emailEnrichmentShape({ parsed, native: {} as ValidatorOutput, vendor: new NullVendorAdapter() });
    expectCoversFixture("email-enrichment", out);
  });
});

describe("emailEnrichmentShape — computed from native", () => {
  it("surfaces the native predicted email and query", async () => {
    const native = {
      insights: {
        query: { first_name: "Jane", last_name: "Doe", domain: "acme.com" },
        match: { found: true, email: "jane.doe@acme.com", note: "Predicted from common email-pattern" },
      },
      classification: {},
      recommendations: { primary_action: "ENRICH", secondary_actions: [], user_message: "ok", business_rules: {} },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 40 },
      data_sources: [],
    } as unknown as ValidatorOutput;
    const out = await emailEnrichmentShape({ parsed, native, vendor: new NullVendorAdapter() });
    const e = (out.insights as Record<string, Record<string, unknown>>).email_enrichment;
    expect(e.email).toBe("jane.doe@acme.com");
    expect(e.domain).toBe("acme.com");
    expect(out.classification?.matched).toBe(true);
    expect(out.classification?.message).toBe("Predicted from common email-pattern");
  });
});
