import { describe, it, expect } from "bun:test";
import { isDisposableDomain, _internalSetSizes } from "../../src/lib/disposable-domains";

describe("isDisposableDomain — exact matches", () => {
  it("identifies mailinator.com as disposable (exact match)", () => {
    expect(isDisposableDomain("mailinator.com")).toBe(true);
  });

  it("identifies guerrillamail.com as disposable (exact match)", () => {
    expect(isDisposableDomain("guerrillamail.com")).toBe(true);
  });

  it("identifies gmail.com as NOT disposable", () => {
    expect(isDisposableDomain("gmail.com")).toBe(false);
  });

  it("identifies yahoo.com as NOT disposable", () => {
    expect(isDisposableDomain("yahoo.com")).toBe(false);
  });

  it("identifies outlook.com as NOT disposable", () => {
    expect(isDisposableDomain("outlook.com")).toBe(false);
  });

  it("returns false for an entirely unknown domain", () => {
    expect(isDisposableDomain("definitely-not-a-real-domain-xyz123.example")).toBe(false);
  });
});

describe("isDisposableDomain — case insensitivity", () => {
  it("matches uppercase input (MAILINATOR.COM)", () => {
    expect(isDisposableDomain("MAILINATOR.COM")).toBe(true);
  });

  it("matches mixed-case input (Mailinator.Com)", () => {
    expect(isDisposableDomain("Mailinator.Com")).toBe(true);
  });

  it("matches mixed-case for wildcard domains (FOO.Mailinator.COM)", () => {
    expect(isDisposableDomain("FOO.Mailinator.COM")).toBe(true);
  });
});

describe("isDisposableDomain — wildcard / subdomain matching", () => {
  it("flags a direct subdomain of a wildcard entry (foo.mailinator.com)", () => {
    expect(isDisposableDomain("foo.mailinator.com")).toBe(true);
  });

  it("flags a two-level subdomain of a wildcard entry (a.b.mailinator.com)", () => {
    expect(isDisposableDomain("a.b.mailinator.com")).toBe(true);
  });

  it("flags arbitrarily-deep subdomains (a.b.c.mailinator.com)", () => {
    expect(isDisposableDomain("a.b.c.mailinator.com")).toBe(true);
  });

  it("flags the bare wildcard apex itself (mailinator.com is in both lists)", () => {
    // mailinator.com appears in both the exact list and the wildcard list;
    // either path should return true.
    expect(isDisposableDomain("mailinator.com")).toBe(true);
  });

  it("does not treat a non-matching suffix as a wildcard hit", () => {
    // 'mymailinator.com' is NOT in the exact or wildcard lists; it merely
    // contains the word 'mailinator' but is not a subdomain of mailinator.com
    // and is not a known disposable provider.
    expect(isDisposableDomain("mymailinator.com")).toBe(false);
  });

  it("does not match a legitimate domain with a similar-sounding name that is not in any list", () => {
    // 'randommailinator.net' is verifiably absent from both lists.
    expect(isDisposableDomain("randommailinator.net")).toBe(false);
  });
});

describe("isDisposableDomain — edge inputs", () => {
  it("returns false for an empty string", () => {
    expect(isDisposableDomain("")).toBe(false);
  });

  it("returns false for a single dot", () => {
    expect(isDisposableDomain(".")).toBe(false);
  });

  it("returns false for a plain TLD with no second-level label", () => {
    expect(isDisposableDomain("com")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Canary: package downgrade / accidental list truncation guard
// These thresholds are kept consistent with tests/validators/email.test.ts.
// ---------------------------------------------------------------------------

describe("_internalSetSizes — canary bounds", () => {
  it("exact disposable-domain list contains more than 2000 entries", () => {
    const { exact } = _internalSetSizes();
    expect(exact).toBeGreaterThan(2000);
  });

  it("wildcard disposable-domain list contains more than 100 entries", () => {
    const { wildcard } = _internalSetSizes();
    expect(wildcard).toBeGreaterThan(100);
  });

  it("returns separate exact and wildcard counts as plain numbers", () => {
    const { exact, wildcard } = _internalSetSizes();
    expect(typeof exact).toBe("number");
    expect(typeof wildcard).toBe("number");
  });

  it("exact count is greater than wildcard count (exact list is much larger)", () => {
    const { exact, wildcard } = _internalSetSizes();
    expect(exact).toBeGreaterThan(wildcard);
  });
});
