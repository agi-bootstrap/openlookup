/**
 * Shared fast-check arbitraries and run configuration for all property tests.
 *
 * Design principles:
 *   - Fixed seed 424242 so every CI run is reproducible.
 *   - Broad coverage: valid-looking inputs, garbage, control chars, unicode,
 *     very long strings, empty strings — the full adversarial spectrum.
 *   - arbRequestBody is the main fuzzing entry point: produces arbitrary JSON
 *     objects (including wrong types, missing fields, extra fields, deeply
 *     nested, etc.) suitable for sending to any /api/v1 endpoint.
 */
import * as fc from "fast-check";

/** Run config — import this in every `fc.assert(fc.property(...))` call. */
export const PROP_CONFIG: fc.Parameters<unknown> = {
  seed: 424242,
  numRuns: 200,
};

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

/** Produces syntactically plausible e-mail addresses (may or may not be valid). */
export const arbEmail: fc.Arbitrary<string> = fc.oneof(
  // Valid-looking
  fc.emailAddress(),
  // Edge cases: very long local part, very long domain, subdomain
  fc.tuple(
    fc.string({ minLength: 1, maxLength: 64 }),
    fc.string({ minLength: 1, maxLength: 63 }),
    fc.string({ minLength: 2, maxLength: 6 }),
  ).map(([local, domain, tld]) => `${local}@${domain}.${tld}`),
  // Missing @
  fc.string({ minLength: 0, maxLength: 30 }),
  // Multiple @
  fc.string({ minLength: 1, maxLength: 10 }).map((s) => `${s}@foo@bar.com`),
  // Empty
  fc.constant(""),
  // Just @
  fc.constant("@"),
  // Role-based
  fc.constantFrom(
    "admin@example.com",
    "info@example.com",
    "noreply@example.com",
    "support@example.com",
  ),
);

// ---------------------------------------------------------------------------
// Phone (E.164)
// ---------------------------------------------------------------------------

/** Produces E.164 phone numbers (valid and invalid). */
export const arbPhoneE164: fc.Arbitrary<string> = fc.oneof(
  // Valid E.164 patterns for common countries
  fc
    .tuple(
      fc.constantFrom("+1", "+44", "+49", "+33", "+81", "+86", "+91"),
      fc.integer({ min: 1000000000, max: 9999999999 }),
    )
    .map(([cc, n]) => `${cc}${n}`),
  // Known valid numbers from tests
  fc.constantFrom(
    "+14155552671",
    "+447700000001",
    "+12125551234",
    "+441132960000",
  ),
  // Known invalid patterns
  fc.constantFrom("not-a-number", "12345", "+", "++1234567890", ""),
  // Garbage with + prefix
  fc.string({ minLength: 0, maxLength: 20 }).map((s) => `+${s}`),
  // Pure digits, no + (likely invalid E.164)
  fc.integer({ min: 0, max: 999999999999999 }).map((n) => String(n)),
  // Empty
  fc.constant(""),
);

// ---------------------------------------------------------------------------
// IP addresses
// ---------------------------------------------------------------------------

/** Produces IPv4 addresses (valid and invalid). */
export const arbIPv4: fc.Arbitrary<string> = fc.oneof(
  // Valid IPv4
  fc.ipV4(),
  // Private ranges
  fc.constantFrom("192.168.1.1", "10.0.0.1", "172.16.0.1", "127.0.0.1"),
  // Public
  fc.constantFrom("8.8.8.8", "1.1.1.1", "208.67.222.222"),
  // Invalid: out-of-range octets
  fc
    .tuple(
      fc.integer({ min: 256, max: 999 }),
      fc.integer({ min: 0, max: 255 }),
    )
    .map(([a, b]) => `${a}.${b}.0.1`),
  // Garbage
  fc.string({ minLength: 0, maxLength: 20 }),
  fc.constant(""),
);

/** Produces IPv6 addresses (valid and invalid). */
export const arbIPv6: fc.Arbitrary<string> = fc.oneof(
  // Valid IPv6
  fc.ipV6(),
  // Known valid
  fc.constantFrom(
    "::1",
    "2001:db8::1",
    "::ffff:192.168.1.1",
    "fe80::1",
    "fc00::1",
  ),
  // Invalid
  fc.constantFrom("gggg::1", ":::1", ""),
  // Garbage
  fc.string({ minLength: 0, maxLength: 40 }),
);

// ---------------------------------------------------------------------------
// Adversarial / fuzz strings
// ---------------------------------------------------------------------------

/** Arbitrary that covers the full adversarial input space. */
export const arbArbitraryString: fc.Arbitrary<string> = fc.oneof(
  // Normal ASCII
  fc.string({ minLength: 0, maxLength: 50 }),
  // Unicode
  fc.string({ minLength: 0, maxLength: 30 }),
  // Control characters
  fc.constantFrom(
    "\x00",
    "\x01",
    "\x1f",
    "\x7f",
    "\r",
    "\n",
    "\t",
    "\r\n",
    "\x00foo\x00",
  ),
  // Very long strings
  fc.string({ minLength: 1000, maxLength: 10000 }),
  // Empty
  fc.constant(""),
  // Whitespace variants
  fc.constantFrom("   ", "\t\t", "\n\n", "  foo  ", " \t foo \n "),
  // Mixed unicode
  fc.constantFrom(
    "héllo@wörld.com",
    "тест@пример.рф",
    "用户@例子.广告",
    "﻿", // BOM
    "​", // zero-width space
    "𝒽𝑒𝓁𝓁ℴ",
  ),
  // SQL/injection patterns
  fc.constantFrom(
    "'; DROP TABLE users; --",
    "<script>alert(1)</script>",
    "${7*7}",
    "{{7*7}}",
    "../../../../etc/passwd",
  ),
  // Repeated characters
  fc.integer({ min: 1, max: 10000 }).map((n) => "A".repeat(n)),
  fc.integer({ min: 1, max: 5000 }).map((n) => "\x00".repeat(n)),
);

// ---------------------------------------------------------------------------
// Request body fuzzer
// ---------------------------------------------------------------------------

/**
 * Generates arbitrary JSON-serializable values for use as request bodies.
 * Covers: wrong types (string where object expected), missing fields, extra
 * fields, deeply nested, arrays, numbers, booleans, null.
 */
export const arbRequestBody: fc.Arbitrary<unknown> = fc.oneof(
  // null / primitives
  fc.constant(null),
  fc.constant(undefined),
  fc.boolean(),
  fc.integer(),
  fc.double({ noNaN: true }),
  fc.string({ minLength: 0, maxLength: 200 }),
  // Array of junk
  fc.array(fc.string({ minLength: 0, maxLength: 50 }), { maxLength: 20 }),
  // Empty object
  fc.constant({}),
  // Object with random string keys + primitive values (simulates wrong-type payloads)
  fc.record({
    phone_number: fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
    email: fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
    ip: fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
    url: fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
    domain: fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
    query: fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)),
  }),
  // Object with correct field names but wrong value types
  fc.record({
    phone_number: fc.oneof(fc.integer(), fc.boolean(), fc.array(fc.string())),
    email: fc.oneof(fc.integer(), fc.array(fc.string())),
  }),
  // Object with extra fields + valid-ish required fields
  fc.record({
    phone_number: fc.string({ minLength: 0, maxLength: 30 }),
    extra_junk: fc.string(),
    __proto__: fc.string(),
  }),
  // Deeply nested
  fc.object({ maxDepth: 4 }),
  // bypass_cache edge cases
  fc.record({
    phone_number: fc.constant("+14155552671"),
    bypass_cache: fc.oneof(fc.constant(true), fc.constant(false), fc.string(), fc.integer()),
  }),
  // Very large payload
  fc.string({ minLength: 5000, maxLength: 20000 }).map((s) => ({ phone_number: s })),
);
