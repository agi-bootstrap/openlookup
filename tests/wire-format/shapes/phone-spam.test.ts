import { describe, it, expect } from "bun:test";
import { phoneSpamShape } from "../../../src/wire-format/shapes/phone-spam";
import { NullVendorAdapter, type SpamVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { phone_number: "+14155552671" };

describe("phoneSpamShape — null vendor", () => {
  it("emits every envelope field path for phone-spam", async () => {
    const out = await phoneSpamShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("phone-spam", out);
  });
});

describe("phoneSpamShape — vendor result present", () => {
  it("maps the four insight blocks and classification from the vendor", async () => {
    const v: SpamVendorResult = {
      behavior: { call_duration_avg_seconds: 12, call_frequency: "HIGH", callback_probability: 0.1, voicemail_tendency: "LOW" },
      reputation: { geographic_spread: "WIDE", last_report_days_ago: 2, report_count: 87, report_velocity: "RISING" },
      network_analysis: { associated_numbers: ["+14155550000"], campaign_id: "c-9", origin_country: "US" },
      threat_intelligence: { data_theft_risk: "HIGH", financial_loss_risk: "HIGH", scam_types: ["IRS"], target_demographics: ["seniors"] },
      classification: { caller_type: "ROBOCALL", industry_category: "DEBT", persistence_level: "HIGH", sophistication_level: "MEDIUM", threat_category: "SCAM" },
    };
    const out = await phoneSpamShape({ parsed, native, vendor: stubVendor({ spamReputation: async () => v }) });
    const ins = out.insights as Record<string, Record<string, unknown>>;
    expect(ins.behavior.call_frequency).toBe("HIGH");
    expect(ins.threat_intelligence.data_theft_risk).toBe("HIGH");
    expect(out.classification?.threat_category).toBe("SCAM");
  });
});
