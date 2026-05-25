import { describe, it, expect } from "bun:test";
import { mnpLookupShape } from "../../../src/wire-format/shapes/mnp-lookup";
import { NullVendorAdapter, type MnpVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { phone_number: "+14155552671" };

describe("mnpLookupShape — null vendor", () => {
  it("emits every envelope field path for mnp-lookup", async () => {
    const out = await mnpLookupShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("mnp-lookup", out);
  });
});

describe("mnpLookupShape — vendor result present", () => {
  it("maps vendor fields into mnp_result and classification", async () => {
    const v: MnpVendorResult = {
      id: "m1", cost: "0.005", msisdn: "+14155552671", country: "United States",
      country_code: "US", country_prefix: "1", is_ported: true, number_type: "mobile",
      query_status: "OK", timestamp: "2026-05-22T00:00:00Z", current_carrier: "AT&T",
      current_mccmnc: "310410", original_carrier: "Verizon", original_mccmnc: "311480",
      ported_carrier: "AT&T", ported_country: "US",
    };
    const out = await mnpLookupShape({ parsed, native, vendor: stubVendor({ mnpLookup: async () => v }) });
    const mnp = (out.insights as Record<string, Record<string, unknown>>).mnp_result;
    expect(mnp.current_carrier).toBe("AT&T");
    expect(mnp.is_ported).toBe(true);
    expect(out.classification?.is_ported).toBe(true);
    expect(out.classification?.query_status).toBe("OK");
  });
});
