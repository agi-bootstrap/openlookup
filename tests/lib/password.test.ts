import { describe, test, expect } from "bun:test";
import { hashPassword, verifyPassword } from "../../src/lib/password";

describe("password", () => {
  test("hashPassword returns bcrypt string", async () => {
    const h = await hashPassword("hunter2");
    expect(h.startsWith("$2")).toBe(true);
    expect(h.length).toBeGreaterThan(50);
  });

  test("verifyPassword accepts correct, rejects wrong", async () => {
    const h = await hashPassword("hunter2");
    expect(await verifyPassword("hunter2", h)).toBe(true);
    expect(await verifyPassword("nope", h)).toBe(false);
  });

  test("verifyPassword tolerates malformed hash (returns false, no throw)", async () => {
    expect(await verifyPassword("hunter2", "not-a-hash")).toBe(false);
  });
});
