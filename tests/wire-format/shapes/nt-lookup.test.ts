import { describe, it, expect } from "bun:test";
import { ntLookupShape } from "../../../src/wire-format/shapes/nt-lookup";
import { NullVendorAdapter, type NtVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { phone_number: "+14155552671" };

describe("ntLookupShape — null vendor", () => {
  it("emits every envelope field path for nt-lookup", async () => {
    const out = await ntLookupShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("nt-lookup", out);
  });
});

describe("ntLookupShape — vendor result present", () => {
  it("maps vendor fields into nt_result and classification", async () => {
    const v: NtVendorResult = {
      id: "n1", cost: "0.002", mccmnc: "310410", number: "+14155552671",
      carrier: "AT&T", country: "United States", country_code: "US",
      regions: ["California"], timezones: ["America/Los_Angeles"], is_valid: true,
      info_text: "valid mobile", timestamp: "2026-05-22T00:00:00Z", number_type: "mobile",
      query_status: "OK", invalid_reason: null, is_vanity_number: false,
      is_possibly_ported: true, qualifies_for_hlr_lookup: true,
    };
    const out = await ntLookupShape({ parsed, native, vendor: stubVendor({ ntLookup: async () => v }) });
    const nt = (out.insights as Record<string, Record<string, unknown>>).nt_result;
    expect(nt.carrier).toBe("AT&T");
    expect(nt.is_valid).toBe(true);
    expect(out.classification?.qualifies_for_hlr_lookup).toBe(true);
  });
});
