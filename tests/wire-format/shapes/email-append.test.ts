import { describe, it, expect } from "bun:test";
import { emailAppendShape } from "../../../src/wire-format/shapes/email-append";
import { NullVendorAdapter, type AppendVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { input: { firstName: "Jane", lastName: "Smith", address: "1 Main St", city: "SF", zip: "94102" } };

describe("emailAppendShape — null vendor", () => {
  it("emits every envelope field path for email-append", async () => {
    const out = await emailAppendShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("email-append", out);
  });

  it("echoes the request input into append_result.input_data", async () => {
    const out = await emailAppendShape({ parsed, native, vendor: new NullVendorAdapter() });
    const r = (out.insights as Record<string, Record<string, Record<string, unknown>>>).append_result;
    expect(r.input_data.last_name).toBe("Smith");
  });
});

describe("emailAppendShape — vendor result present", () => {
  it("maps email_found into append_result and classification", async () => {
    const v: AppendVendorResult = {
      matched: true, phone_found: null, email_found: "jane.smith@acme.com", phone_type: null,
      phoneTypeLabel: null, do_not_call: null, order_amount: 0.05, processed_time: "2026-05-22T00:00:00Z",
    };
    const out = await emailAppendShape({ parsed, native, vendor: stubVendor({ emailAppend: async () => v }) });
    const r = (out.insights as Record<string, Record<string, unknown>>).append_result;
    expect(r.email_found).toBe("jane.smith@acme.com");
    expect(out.classification?.email).toBe("jane.smith@acme.com");
  });
});
