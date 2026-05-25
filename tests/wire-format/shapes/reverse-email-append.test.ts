import { describe, it, expect } from "bun:test";
import { reverseEmailAppendShape } from "../../../src/wire-format/shapes/reverse-email-append";
import { NullVendorAdapter, type ReverseEmailVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { email: "jane.doe@example.com" };

describe("reverseEmailAppendShape — null vendor", () => {
  it("emits every envelope field path for reverse-email-append", async () => {
    const out = await reverseEmailAppendShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("reverse-email-append", out);
  });

  it("echoes the requested email", async () => {
    const out = await reverseEmailAppendShape({ parsed, native, vendor: new NullVendorAdapter() });
    const r = (out.insights as Record<string, Record<string, unknown>>).reverse_email_result;
    expect(r.email).toBe("jane.doe@example.com");
    expect(out.classification?.email).toBe("jane.doe@example.com");
  });
});

describe("reverseEmailAppendShape — vendor result present", () => {
  it("maps the nested company / contact / phones blocks", async () => {
    const v: ReverseEmailVendorResult = {
      email: "jane.doe@example.com", matched: true,
      meta: { orderAmount: 0.1, processedTime: "2026-05-22T00:00:00Z" },
      address: { city: "SF", line1: "1 Main St", state: "CA", country: "US", zipCode: "94102" },
      company: { name: "Acme", country: "US", website: "acme.com", industry: "Tech", jobTitle: "CTO", linkedInUrl: "li/jane" },
      contact: { firstName: "Jane", lastName: "Doe", fullName: "Jane Doe" },
      phones: { cellDnc: false, cellNumber: "+14155550000", phoneDnc: true, phoneNumber: "+14155551111" },
    };
    const out = await reverseEmailAppendShape({ parsed, native, vendor: stubVendor({ reverseEmail: async () => v }) });
    const r = (out.insights as Record<string, Record<string, Record<string, unknown>>>).reverse_email_result;
    expect(r.company.name).toBe("Acme");
    expect(r.contact.fullName).toBe("Jane Doe");
    expect(out.classification?.cell).toBe("+14155550000");
  });
});
