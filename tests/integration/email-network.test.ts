// Integration tests for email validation that hit real DNS. Not part of
// `bun run test`; included in `bun run test:integration`. Requires network.
//
// These tests live separately because:
// - They are non-deterministic (network failure / DNS quirks can fail them)
// - They are slow (each MX lookup is 10-200ms)
// - They require connectivity, which CI / offline dev shouldn't assume
//
// The behaviors are also covered offline in tests/validators/email.test.ts via
// resolver injection (`_setMxResolverForTests`). Keep both: the unit tests
// guarantee algorithm correctness, the integration tests verify the real
// resolver wiring still works.

import { describe, it, expect } from "bun:test";
import { hasMxRecord, validateEmail } from "../../src/validators/email";

describe("hasMxRecord (live DNS)", () => {
  it("returns true for gmail.com", async () => {
    const result = await hasMxRecord("gmail.com");
    expect(result.found).toBe(true);
    expect(result.records.length).toBeGreaterThan(0);
  });

  it("returns false for nonexistent domain", async () => {
    const result = await hasMxRecord("thisdomaindoesnotexistxyz123.com");
    expect(result.found).toBe(false);
  });
});

describe("validateEmail (live DNS)", () => {
  it("returns valid=true for test@gmail.com", async () => {
    const r = await validateEmail("test@gmail.com");
    expect(r.valid).toBe(true);
    expect(r.signals.syntax_ok).toBe(true);
    expect(r.signals.has_mx).toBe(true);
    expect(r.signals.disposable).toBe(false);
  });

  it("flags disposable domain", async () => {
    const r = await validateEmail("test@mailinator.com");
    expect(r.signals.disposable).toBe(true);
  });

  it("returns valid=false when MX missing", async () => {
    const r = await validateEmail("test@thisdomaindoesnotexistxyz123.com");
    expect(r.valid).toBe(false);
    expect(r.reason).toBe("no_mx");
  });
});
