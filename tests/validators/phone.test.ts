import { describe, it, expect } from "bun:test";
import { validatePhone } from "../../src/validators/phone";

describe("validatePhone", () => {
  it("validates a US mobile number", () => {
    const r = validatePhone("+14155552671");
    expect(r.valid).toBe(true);
    expect(r.country_code).toBe("US");
  });

  it("rejects garbage input", () => {
    const r = validatePhone("not a phone");
    expect(r.valid).toBe(false);
  });

  it("rejects empty string", () => {
    const r = validatePhone("");
    expect(r.valid).toBe(false);
  });

  it("classifies US toll-free numbers", () => {
    const r = validatePhone("+18005551234");
    expect(r.valid).toBe(true);
    expect(r.line_type).toBe("toll_free");
  });

  it("validates a UK phone number", () => {
    const r = validatePhone("+442071838750");
    expect(r.valid).toBe(true);
    expect(r.country_code).toBe("GB");
  });
});
