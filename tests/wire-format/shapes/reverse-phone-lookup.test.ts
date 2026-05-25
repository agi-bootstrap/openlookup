import { describe, it, expect } from "bun:test";
import { reversePhoneLookupShape } from "../../../src/wire-format/shapes/reverse-phone-lookup";
import { NullVendorAdapter, type ReversePhoneVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { phone_number: "+14155552671" };

describe("reversePhoneLookupShape — null vendor", () => {
  it("emits every envelope field path for reverse-phone-lookup", async () => {
    const out = await reversePhoneLookupShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("reverse-phone-lookup", out);
  });

  it("emits metadata_extra.lookup_source", async () => {
    const out = await reversePhoneLookupShape({ parsed, native, vendor: new NullVendorAdapter() });
    expect(Object.keys(out.metadata_extra ?? {})).toContain("lookup_source");
  });
});

describe("reversePhoneLookupShape — vendor result present", () => {
  it("maps vendor fields including the nested address", async () => {
    const v: ReversePhoneVendorResult = {
      phone: "+14155552671", email: "jane@example.com", matched: true, phone_type: "Wireless",
      do_not_call: false, company_name: null, order_amount: 0.05, primary_name: "Jane Doe",
      secondary_name: null, processed_time: "2026-05-22T00:00:00Z", lookup_source: "PROVIDER",
      address: { line1: "1 Main St", line2: null, city: "SF", state: "CA", zip: "94102", zip4: "0001" },
    };
    const out = await reversePhoneLookupShape({ parsed, native, vendor: stubVendor({ reversePhone: async () => v }) });
    const r = (out.insights as Record<string, Record<string, unknown>>).reverse_lookup_result;
    expect(r.primary_name).toBe("Jane Doe");
    expect((r.address as Record<string, unknown>).city).toBe("SF");
    expect(out.classification?.matched).toBe(true);
    expect(out.metadata_extra?.lookup_source).toBe("PROVIDER");
  });
});
