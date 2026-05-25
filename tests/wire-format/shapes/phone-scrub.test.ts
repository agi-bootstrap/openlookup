import { describe, it, expect } from "bun:test";
import { phoneScrubShape } from "../../../src/wire-format/shapes/phone-scrub";
import { NullVendorAdapter, type ScrubVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { phone_number: "+14155552671" };

describe("phoneScrubShape — null vendor", () => {
  it("emits every envelope field path for phone-scrub", async () => {
    const out = await phoneScrubShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("phone-scrub", out);
  });
});

describe("phoneScrubShape — vendor result present", () => {
  it("maps vendor fields into phone_scrub_result and classification", async () => {
    const v: ScrubVendorResult = {
      phone: "+14155552671", matched: true, doNotCall: true, orderAmount: 0.01,
      phoneTypeCode: "W", processedTime: "2026-05-22T00:00:00Z",
      formattedPhone: "(415) 555-2671", phoneTypeLabel: "Wireless",
    };
    const out = await phoneScrubShape({ parsed, native, vendor: stubVendor({ phoneScrub: async () => v }) });
    const scrub = (out.insights as Record<string, Record<string, unknown>>).phone_scrub_result;
    expect(scrub.doNotCall).toBe(true);
    expect(out.classification?.phoneTypeLabel).toBe("Wireless");
  });
});
