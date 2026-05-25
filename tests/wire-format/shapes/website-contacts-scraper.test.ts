import { describe, it, expect } from "bun:test";
import { websiteContactsScraperShape } from "../../../src/wire-format/shapes/website-contacts-scraper";
import { NullVendorAdapter } from "../../../src/wire-format/vendor";
import { expectCoversFixture } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const parsed = { domain: "example.com" };

describe("websiteContactsScraperShape — empty native", () => {
  it("emits every envelope field path for website-contacts-scraper", async () => {
    const out = await websiteContactsScraperShape({ parsed, native: {} as ValidatorOutput, vendor: new NullVendorAdapter() });
    expectCoversFixture("website-contacts-scraper", out);
  });
});

describe("websiteContactsScraperShape — computed from native", () => {
  it("restructures native contacts into the envelope's blocks", async () => {
    const native = {
      insights: {
        domain: "example.com",
        contacts: {
          emails: ["info@example.com"],
          phones: ["+14155552671"],
          social_profiles: [{ platform: "twitter", url: "https://x.com/example" }],
        },
      },
      classification: {}, recommendations: { primary_action: "APPROVE", secondary_actions: [], user_message: "ok", business_rules: {} },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 }, data_sources: [],
    } as unknown as ValidatorOutput;
    const out = await websiteContactsScraperShape({ parsed, native, vendor: new NullVendorAdapter() });
    const ins = out.insights as Record<string, Record<string, unknown>>;
    expect(ins.emails).toEqual(["info@example.com"]);
    expect((ins.socials as Record<string, unknown>).twitter).toBe("https://x.com/example");
    expect(out.classification?.emailsCount).toBe(1);
    expect(out.business_rules?.allow_processing).toBe(true);
  });
});
