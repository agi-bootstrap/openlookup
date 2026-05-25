import { describe, it, expect } from "bun:test";
import { phoneAppendShape } from "../../../src/wire-format/shapes/phone-append";
import { NullVendorAdapter, type AppendVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { input: { firstName: "Jane", lastName: "Smith", address: "1 Main St", city: "SF", zip: "94102" } };

describe("phoneAppendShape — null vendor", () => {
  it("emits every envelope field path for phone-append", async () => {
    const out = await phoneAppendShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("phone-append", out);
  });

  it("echoes the request input into append_result.input_data", async () => {
    const out = await phoneAppendShape({ parsed, native, vendor: new NullVendorAdapter() });
    const r = (out.insights as Record<string, Record<string, Record<string, unknown>>>).append_result;
    expect(r.input_data.first_name).toBe("Jane");
    expect(r.input_data.zip).toBe("94102");
  });
});

describe("phoneAppendShape — vendor result present", () => {
  it("maps vendor fields into append_result and classification", async () => {
    const v: AppendVendorResult = {
      matched: true, phone_found: "+14155552671", email_found: null, phone_type: "W",
      phoneTypeLabel: "Wireless", do_not_call: false, order_amount: 0.05, processed_time: "2026-05-22T00:00:00Z",
    };
    const out = await phoneAppendShape({ parsed, native, vendor: stubVendor({ phoneAppend: async () => v }) });
    const r = (out.insights as Record<string, Record<string, unknown>>).append_result;
    expect(r.phone_found).toBe("+14155552671");
    expect(out.classification?.phoneTypeLabel).toBe("Wireless");
  });
});
