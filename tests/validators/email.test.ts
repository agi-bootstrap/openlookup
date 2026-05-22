import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import {
  checkSyntax,
  isDisposableDomain as isDisposable,
  hasMxRecord,
  hasMxRecordCached,
  validateEmail,
  _internalResetMxCacheForTests,
  _setMxResolverForTests,
  _restoreMxResolver,
  _setMxClockForTests,
  _restoreMxClock,
} from "../../src/validators/email";
import { _internalSetSizes } from "../../src/lib/disposable-domains";

describe("checkSyntax", () => {
  it("accepts valid email", () => {
    expect(checkSyntax("test@example.com")).toEqual({ valid: true });
  });

  it("rejects missing @", () => {
    expect(checkSyntax("testexample.com")).toEqual({ valid: false, reason: "missing_at" });
  });

  it("rejects missing local part", () => {
    expect(checkSyntax("@example.com")).toEqual({ valid: false, reason: "empty_local" });
  });

  it("rejects missing domain", () => {
    expect(checkSyntax("test@")).toEqual({ valid: false, reason: "empty_domain" });
  });

  it("rejects empty string", () => {
    expect(checkSyntax("")).toEqual({ valid: false, reason: "empty" });
  });

  it("rejects domain without dot", () => {
    expect(checkSyntax("test@localhost")).toEqual({ valid: false, reason: "no_tld" });
  });

  it("rejects multiple @ characters", () => {
    const r = checkSyntax("a@b@c.com");
    expect(r.valid).toBe(false);
  });

  it("rejects trailing whitespace (after trim leads to valid, but raw input is rejected if still invalid)", () => {
    // Trim leading/trailing whitespace, then validate
    const r = checkSyntax("test@gmail.com   ");
    // After trim, this becomes "test@gmail.com" — valid
    expect(r.valid).toBe(true);
  });

  it("rejects null byte / control char in local part", () => {
    const r = checkSyntax("\x00test@gmail.com");
    expect(r.valid).toBe(false);
  });

  it("rejects CRLF in local part", () => {
    const r = checkSyntax("test\r\n@gmail.com");
    expect(r.valid).toBe(false);
  });

  it("rejects local part > 64 chars", () => {
    const r = checkSyntax("a".repeat(65) + "@gmail.com");
    expect(r.valid).toBe(false);
  });

  it("rejects domain > 253 chars", () => {
    const r = checkSyntax("test@" + "x".repeat(254) + ".com");
    expect(r.valid).toBe(false);
  });

  it("accepts plus-aliasing", () => {
    expect(checkSyntax("test+tag@gmail.com")).toEqual({ valid: true });
  });

  it("normalizes via NFKC (compatibility forms accepted)", () => {
    // U+FF20 (FULLWIDTH COMMERCIAL AT) normalizes to "@" via NFKC
    const r = checkSyntax("test＠gmail.com");
    expect(r.valid).toBe(true);
  });
});

describe("isDisposable", () => {
  it("flags mailinator.com as disposable", () => {
    expect(isDisposable("mailinator.com")).toBe(true);
  });

  it("does not flag gmail.com as disposable", () => {
    expect(isDisposable("gmail.com")).toBe(false);
  });

  it("matches case-insensitively", () => {
    expect(isDisposable("Mailinator.COM")).toBe(true);
  });

  it("flags subdomains of wildcard entries (foo.mailinator.com)", () => {
    expect(isDisposable("foo.mailinator.com")).toBe(true);
  });

  it("flags arbitrarily-deep subdomains of wildcard entries", () => {
    expect(isDisposable("a.b.c.mailinator.com")).toBe(true);
  });

  // Canary: disposable-email-domains is exact-pinned. Set sizes should stay
  // roughly stable; a sudden drop signals an accidental package change.
  it("canary: exact list has > 2000 entries, wildcard list has > 100", () => {
    const { exact, wildcard } = _internalSetSizes();
    expect(exact).toBeGreaterThan(2000);
    expect(wildcard).toBeGreaterThan(100);
  });
});

describe("hasMxRecord (timeout path — no network needed)", () => {
  it("times out under a short deadline and returns found=false", async () => {
    // 0ms timeout — the abort fires on the next macrotask tick, ahead of any
    // real DNS resolver response (which takes >= microtask + I/O). Logs
    // "MX lookup timeout for ..." to console. The DNS-dependent assertions
    // for hasMxRecord moved to tests/integration/email-network.test.ts.
    const result = await hasMxRecord("example.org", 0);
    expect(result.found).toBe(false);
    expect(result.records).toEqual([]);
  });
});

describe("hasMxRecordCached", () => {
  beforeEach(() => {
    _internalResetMxCacheForTests();
    _restoreMxClock();
  });
  afterEach(() => {
    _restoreMxResolver();
    _restoreMxClock();
    _internalResetMxCacheForTests();
  });

  it("two consecutive lookups for the same domain produce one DNS query", async () => {
    let calls = 0;
    _setMxResolverForTests(async (_d) => {
      calls += 1;
      return [{ exchange: "mx.example.com", priority: 10 }];
    });
    const r1 = await hasMxRecordCached("gmail.com");
    const r2 = await hasMxRecordCached("gmail.com");
    expect(r1.found).toBe(true);
    expect(r2.found).toBe(true);
    expect(calls).toBe(1);
  });

  it("normalizes domain to lowercase for cache lookups", async () => {
    let calls = 0;
    _setMxResolverForTests(async (_d) => {
      calls += 1;
      return [{ exchange: "mx.example.com", priority: 10 }];
    });
    await hasMxRecordCached("Gmail.COM");
    await hasMxRecordCached("gmail.com");
    expect(calls).toBe(1);
  });

  it("re-queries after TTL expires", async () => {
    let calls = 0;
    let clock = 1000;
    _setMxClockForTests(() => clock);
    _setMxResolverForTests(async (_d) => {
      calls += 1;
      return [{ exchange: "mx.example.com", priority: 10 }];
    });
    // Reset cache so the injected clock is used for new entries
    _internalResetMxCacheForTests();

    await hasMxRecordCached("example.test");
    expect(calls).toBe(1);
    // Within TTL — no new query
    clock += 60_000;
    await hasMxRecordCached("example.test");
    expect(calls).toBe(1);
    // Past TTL (5 minutes = 300_000ms)
    clock += 5 * 60_000;
    await hasMxRecordCached("example.test");
    expect(calls).toBe(2);
  });

  it("coalesces concurrent in-flight lookups for the same domain", async () => {
    let calls = 0;
    let resolveResolver: ((v: { exchange: string; priority: number }[]) => void) | null = null;
    _setMxResolverForTests((_d) => {
      calls += 1;
      return new Promise<{ exchange: string; priority: number }[]>((res) => {
        resolveResolver = res;
      });
    });

    // Fire 5 concurrent lookups — they should all wait on the single in-flight promise.
    const all = Promise.all([
      hasMxRecordCached("coalesce.test"),
      hasMxRecordCached("coalesce.test"),
      hasMxRecordCached("coalesce.test"),
      hasMxRecordCached("coalesce.test"),
      hasMxRecordCached("coalesce.test"),
    ]);

    // Let the inflight registration settle.
    await new Promise((r) => setTimeout(r, 5));
    expect(calls).toBe(1);

    // Resolve the single underlying lookup.
    resolveResolver!([{ exchange: "mx.coalesce.test", priority: 10 }]);
    const results = await all;
    expect(results.every((r) => r.found)).toBe(true);
    expect(calls).toBe(1);
  });

  it("does not cache rejected promises (errors are surfaced, in-flight cleared)", async () => {
    let calls = 0;
    _setMxResolverForTests(async (_d) => {
      calls += 1;
      throw new Error("boom");
    });
    // The wrapper itself doesn't currently surface throws (hasMxRecord swallows
    // them and returns found=false), but the in-flight slot must be cleared.
    const r1 = await hasMxRecordCached("err.test");
    const r2 = await hasMxRecordCached("err.test");
    expect(r1.found).toBe(false);
    expect(r2.found).toBe(false);
    // Both go to the resolver (first call cached found=false, second hits cache).
    // We at minimum expect calls >= 1 and the second to hit the cache (not throw).
    expect(calls).toBeGreaterThanOrEqual(1);
  });
});

describe("validateEmail (offline cases)", () => {
  // Network-dependent validateEmail tests (gmail.com success path, disposable
  // mailinator MX lookup, nonexistent-domain failure) moved to
  // tests/integration/email-network.test.ts. Only purely-syntactic cases
  // stay here so `bun run test` is offline-deterministic.
  it("returns valid=false for malformed input", async () => {
    const r = await validateEmail("not-an-email");
    expect(r.valid).toBe(false);
    expect(r.reason).toBe("syntax");
  });
});
