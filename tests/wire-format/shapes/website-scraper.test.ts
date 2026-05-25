import { describe, it, expect } from "bun:test";
import { websiteScraperShape } from "../../../src/wire-format/shapes/website-scraper";
import { NullVendorAdapter } from "../../../src/wire-format/vendor";
import { expectCoversFixture } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const parsed = { url: "https://example.com" };

describe("websiteScraperShape — empty native", () => {
  it("emits every envelope field path for website-scraper", async () => {
    const out = await websiteScraperShape({ parsed, native: {} as ValidatorOutput, vendor: new NullVendorAdapter() });
    expectCoversFixture("website-scraper", out);
  });
});

describe("websiteScraperShape — computed from native", () => {
  it("restructures the native scrape into the envelope's blocks", async () => {
    const native = {
      insights: {
        url: "https://example.com", title: "Example Domain",
        content: "First paragraph.\n\nSecond paragraph.", word_count: 4,
        meta: { description: "An example page." },
      },
      classification: {}, recommendations: { primary_action: "APPROVE", secondary_actions: [], user_message: "ok", business_rules: {} },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 90 }, data_sources: [],
    } as unknown as ValidatorOutput;
    const out = await websiteScraperShape({ parsed, native, vendor: new NullVendorAdapter() });
    const ins = out.insights as Record<string, Record<string, unknown>>;
    expect(ins.website_scraper_result.name).toBe("Example Domain");
    expect(ins.content_analysis.wordCount).toBe(4);
    expect(out.classification?.hasContent).toBe(true);
    expect(out.business_rules?.metadata_available).toBe(true);
  });
});
