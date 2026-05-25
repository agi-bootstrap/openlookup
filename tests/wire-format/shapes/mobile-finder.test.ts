import { describe, it, expect } from "bun:test";
import { mobileFinderShape } from "../../../src/wire-format/shapes/mobile-finder";
import { NullVendorAdapter } from "../../../src/wire-format/vendor";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { work_email: "jane@example.com" };

describe("mobileFinderShape — best-effort (no parity fixture)", () => {
  it("emits insights.mobile_finder_result with all keys present", async () => {
    const out = await mobileFinderShape({ parsed, native, vendor: new NullVendorAdapter() });
    const result = (out.insights as Record<string, Record<string, unknown>>).mobile_finder_result;
    expect(result).toBeDefined();
    for (const k of ["matched", "phone", "phone_type", "carrier", "confidence", "source"]) {
      expect(Object.keys(result)).toContain(k);
      expect(result[k]).toBeNull();
    }
  });

  it("emits classification.matched", async () => {
    const out = await mobileFinderShape({ parsed, native, vendor: new NullVendorAdapter() });
    expect(Object.keys(out.classification ?? {})).toContain("matched");
  });
});
