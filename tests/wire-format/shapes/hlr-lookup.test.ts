import { describe, it, expect } from "bun:test";
import { hlrLookupShape } from "../../../src/wire-format/shapes/hlr-lookup";
import { NullVendorAdapter, type HlrVendorResult } from "../../../src/wire-format/vendor";
import type { ValidatorOutput } from "../../../src/lib/handler";

// Keep in sync with HLR_RESULT_KEYS in src/wire-format/shapes/hlr-lookup.ts.
const HLR_RESULT_KEYS = [
  "id", "cost", "imsi", "msisdn", "country", "country_code", "country_prefix",
  "is_ported", "is_roaming", "timestamp", "data_source", "current_carrier",
  "current_mccmnc", "original_carrier", "original_mccmnc", "ported_carrier",
  "ported_country", "roaming_carrier", "roaming_country", "connectivity_status",
];
const CLASSIFICATION_KEYS = [
  "connectivity_status", "is_ported", "is_roaming", "is_valid", "lookup_type",
  "mcc", "mccmnc", "mnc", "number_type",
];
const BUSINESS_RULES_KEYS = ["allow_sms", "allow_voice", "requires_verification"];

const native = {} as ValidatorOutput; // hlr builder does not read native

describe("hlrLookupShape — null vendor (no vendor wired)", () => {
  it("emits every hlr_result key, all null", async () => {
    const out = await hlrLookupShape({
      parsed: { phone_number: "+14155552671" },
      native,
      vendor: new NullVendorAdapter(),
    });
    const hlr = (out.insights as Record<string, Record<string, unknown>>).hlr_result;
    for (const k of HLR_RESULT_KEYS) {
      expect(Object.keys(hlr)).toContain(k);
      expect(hlr[k]).toBeNull();
    }
  });

  it("emits every classification key", async () => {
    const out = await hlrLookupShape({
      parsed: { phone_number: "+14155552671" },
      native,
      vendor: new NullVendorAdapter(),
    });
    for (const k of CLASSIFICATION_KEYS) {
      expect(Object.keys(out.classification ?? {})).toContain(k);
      expect((out.classification ?? {})[k]).toBeNull();
    }
  });

  it("emits every business_rules key", async () => {
    const out = await hlrLookupShape({
      parsed: { phone_number: "+14155552671" },
      native,
      vendor: new NullVendorAdapter(),
    });
    for (const k of BUSINESS_RULES_KEYS) {
      expect(Object.keys(out.business_rules ?? {})).toContain(k);
    }
    expect(out.business_rules?.allow_sms).toBe(false);
    expect(out.business_rules?.allow_voice).toBe(false);
    expect(out.business_rules?.requires_verification).toBe(true);
  });
});

describe("hlrLookupShape — vendor result present", () => {
  it("maps vendor fields into hlr_result", async () => {
    const vendorResult: HlrVendorResult = {
      id: "abc", cost: "0.01", imsi: "310150123456789", msisdn: "+14155552671",
      country: "United States", country_code: "US", country_prefix: "1",
      is_ported: true, is_roaming: false, timestamp: "2026-05-22T00:00:00Z",
      data_source: "HLR", current_carrier: "AT&T", current_mccmnc: "310410",
      original_carrier: "Verizon", original_mccmnc: "311480",
      ported_carrier: "AT&T", ported_country: "US",
      roaming_carrier: null, roaming_country: null,
      connectivity_status: "CONNECTED",
    };
    const out = await hlrLookupShape({
      parsed: { phone_number: "+14155552671" },
      native,
      vendor: Object.assign(new NullVendorAdapter(), { hlrLookup: async () => vendorResult }),
    });
    const hlr = (out.insights as Record<string, Record<string, unknown>>).hlr_result;
    expect(hlr.imsi).toBe("310150123456789");
    expect(hlr.current_carrier).toBe("AT&T");
    expect(hlr.connectivity_status).toBe("CONNECTED");
    expect(out.classification?.is_ported).toBe(true);
    for (const k of HLR_RESULT_KEYS) {
      expect(hlr[k]).toBe(vendorResult[k as keyof HlrVendorResult]);
    }
  });
});
