import { describe, it, expect } from "bun:test";
import { reverseIpAppendShape } from "../../../src/wire-format/shapes/reverse-ip-append";
import { NullVendorAdapter, type ReverseIpContactVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const parsed = { ip: "8.8.8.8" };

describe("reverseIpAppendShape — empty native + null vendor", () => {
  it("emits every envelope field path for reverse-ip-append", async () => {
    const out = await reverseIpAppendShape({ parsed, native: {} as ValidatorOutput, vendor: new NullVendorAdapter() });
    expectCoversFixture("reverse-ip-append", out);
  });
});

describe("reverseIpAppendShape — geo from native, contact from vendor", () => {
  it("maps native IP geo and vendor contact data", async () => {
    const native = {
      insights: {
        ip_intelligence: {
          location: { city: "Mountain View", region: "CA", country: "US", zip: "94043", latitude: 37.4, longitude: -122.0 },
          network: { isp: "Google LLC", org: "Google" },
        },
      },
      classification: {}, recommendations: { primary_action: "APPROVE", secondary_actions: [], user_message: "ok", business_rules: {} },
      risk_assessment: { risk_level: "LOW", risk_factors: [], confidence_level: 80 }, data_sources: [],
    } as unknown as ValidatorOutput;
    const vendorResult: ReverseIpContactVendorResult = {
      matched: true,
      meta: { confidence: 0.9, lastSeenDate: "2026-05-01", orderAmount: 0.1, processedTime: "2026-05-22T00:00:00Z" },
      address: { city: "SF", country: "US", line1: "1 Main St", line2: null, state: "CA", zipCode: "94102" },
      contact: { first_name: "Jane", last_name: "Doe", email: "jane@example.com", phone: "+14155552671", address: "1 Main St", city: "SF", state: "CA", zip_code: "94102" },
    };
    const out = await reverseIpAppendShape({ parsed, native, vendor: stubVendor({ reverseIpContact: async () => vendorResult }) });
    const r = (out.insights as Record<string, Record<string, Record<string, unknown>>>).reverse_ip_result;
    expect(r.primary.city).toBe("Mountain View");
    expect(r.network.isp).toBe("Google LLC");
    expect(r.contact.first_name).toBe("Jane");
    expect(out.classification?.ip_city).toBe("Mountain View");
    expect(out.classification?.email).toBe("jane@example.com");
  });
});
