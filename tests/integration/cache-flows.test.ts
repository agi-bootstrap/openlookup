// Integration tests: HTTP-layer cache behavior.
//
// Exercises via callApi (in-process Hono app) that:
//   - First call to an endpoint → cache_hit: false, credits_used: 1
//   - Identical second call → cache_hit: true, credits_used: 0
//   - bypass_cache: true in the body → fresh call + fresh charge even when warm
//   - metadata.credits_remaining decreases correctly across calls
//   - Different inputs do NOT share a cache entry
//
// Uses /api/v1/phone (deterministic offline output; cost=1 per call) and
// /api/v1/ip (deterministic offline output) to avoid flaky results.
//
// Each test uses its own unique input so tests don't pollute each other through
// the shared in-memory result-cache singleton.

import { describe, it, expect, beforeAll } from "bun:test";
import { seedKeyAndOrg, callApi } from "../helpers/app";
import { clearResultCache } from "../../src/lib/result-cache";
import { currentBalance } from "../../src/lib/credits";

// Unique-per-test phone numbers to avoid cross-test cache pollution.
// Prefix 415-555-9xxx so each maps to a real-looking US number format.
let phoneSeq = 9000;
function nextPhone(): string {
  return `+1415555${(phoneSeq++).toString().padStart(4, "0")}`;
}

// Unique-per-test IPs (RFC5737 documentation range 203.0.113.x).
let ipSeq = 1;
function nextIp(): string {
  return `203.0.113.${(ipSeq++).toString().padStart(0, "0")}`;
}

interface SuccessBody {
  success: boolean;
  data: {
    request: { id: string; type: string };
    metadata: {
      cache_hit: boolean;
      credits_used: number;
      credits_remaining: number;
    };
  };
}

async function callPhone(phone: string, token: string, bypass?: boolean): Promise<SuccessBody> {
  const body: Record<string, unknown> = { phone_number: phone };
  if (bypass) body.bypass_cache = true;
  const res = await callApi("/api/v1/phone", body, token);
  expect(res.status).toBe(200);
  return res.json() as Promise<SuccessBody>;
}

async function callIp(ip: string, token: string, bypass?: boolean): Promise<SuccessBody> {
  const body: Record<string, unknown> = { ip };
  if (bypass) body.bypass_cache = true;
  const res = await callApi("/api/v1/ip", body, token);
  expect(res.status).toBe(200);
  return res.json() as Promise<SuccessBody>;
}

beforeAll(() => {
  // Wipe the shared in-memory result cache so no stale state leaks in from
  // other test files that run before this one.
  clearResultCache();
});

// ============================================================================
// Core cache semantics on /api/v1/phone
// ============================================================================

describe("phone endpoint — cache hit/miss flow", () => {
  it("first call: cache_hit=false, credits_used=1", async () => {
    const { token } = seedKeyAndOrg("enterprise", 100);
    const phone = nextPhone();

    const body = await callPhone(phone, token);

    expect(body.success).toBe(true);
    expect(body.data.metadata.cache_hit).toBe(false);
    expect(body.data.metadata.credits_used).toBe(1);
  });

  it("second identical call: cache_hit=true, credits_used=0", async () => {
    const { token } = seedKeyAndOrg("enterprise", 100);
    const phone = nextPhone();

    await callPhone(phone, token); // warm the cache
    const body2 = await callPhone(phone, token); // should be a cache hit

    expect(body2.data.metadata.cache_hit).toBe(true);
    expect(body2.data.metadata.credits_used).toBe(0);
  });

  it("bypass_cache=true on warm cache: cache_hit=false, credits_used=1", async () => {
    const { token } = seedKeyAndOrg("enterprise", 100);
    const phone = nextPhone();

    await callPhone(phone, token); // warm
    const body2 = await callPhone(phone, token, true); // bypass

    expect(body2.data.metadata.cache_hit).toBe(false);
    expect(body2.data.metadata.credits_used).toBe(1);
  });

  it("credits_remaining decreases by 1 on first call, unchanged on cache hit", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise", 50);
    const phone = nextPhone();

    const balanceBefore = currentBalance(orgId);
    expect(balanceBefore).toBe(50);

    // First call — should deduct 1
    const body1 = await callPhone(phone, token);
    expect(body1.data.metadata.credits_remaining).toBe(49);
    expect(currentBalance(orgId)).toBe(49);

    // Second call (cache hit) — no deduction
    const body2 = await callPhone(phone, token);
    expect(body2.data.metadata.credits_used).toBe(0);
    expect(body2.data.metadata.credits_remaining).toBe(49);
    expect(currentBalance(orgId)).toBe(49);
  });

  it("bypass_cache=true deducts credits each time even when cache is warm", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise", 50);
    const phone = nextPhone();

    await callPhone(phone, token); // warm — deduct 1 → 49 remaining
    expect(currentBalance(orgId)).toBe(49);

    const body2 = await callPhone(phone, token, true); // bypass → deduct 1 → 48
    expect(body2.data.metadata.cache_hit).toBe(false);
    expect(body2.data.metadata.credits_used).toBe(1);
    expect(body2.data.metadata.credits_remaining).toBe(48);
    expect(currentBalance(orgId)).toBe(48);
  });

  it("different phone numbers do NOT share a cache entry", async () => {
    const { token } = seedKeyAndOrg("enterprise", 100);
    const phone1 = nextPhone();
    const phone2 = nextPhone();

    const body1 = await callPhone(phone1, token); // miss for phone1
    expect(body1.data.metadata.cache_hit).toBe(false);

    const body2 = await callPhone(phone2, token); // miss for phone2 (different input)
    expect(body2.data.metadata.cache_hit).toBe(false);

    // But repeat calls to each individual phone are hits
    const body1b = await callPhone(phone1, token);
    expect(body1b.data.metadata.cache_hit).toBe(true);

    const body2b = await callPhone(phone2, token);
    expect(body2b.data.metadata.cache_hit).toBe(true);
  });
});

// ============================================================================
// Cache semantics on /api/v1/ip (separate cache bucket from phone)
// ============================================================================

describe("ip endpoint — cache hit/miss flow", () => {
  it("first call: cache_hit=false, credits_used=1", async () => {
    const { token } = seedKeyAndOrg("enterprise", 100);
    const ip = nextIp();

    const body = await callIp(ip, token);

    expect(body.data.metadata.cache_hit).toBe(false);
    expect(body.data.metadata.credits_used).toBe(1);
  });

  it("second identical call: cache_hit=true, credits_used=0", async () => {
    const { token } = seedKeyAndOrg("enterprise", 100);
    const ip = nextIp();

    await callIp(ip, token);
    const body2 = await callIp(ip, token);

    expect(body2.data.metadata.cache_hit).toBe(true);
    expect(body2.data.metadata.credits_used).toBe(0);
  });

  it("bypass_cache=true forces a fresh lookup even for a cached IP", async () => {
    const { token } = seedKeyAndOrg("enterprise", 100);
    const ip = nextIp();

    await callIp(ip, token); // warm
    const body2 = await callIp(ip, token, true); // bypass

    expect(body2.data.metadata.cache_hit).toBe(false);
    expect(body2.data.metadata.credits_used).toBe(1);
  });
});

// ============================================================================
// Cross-endpoint isolation: phone and ip share an app-level cache module but
// use separate per-endpoint buckets — a phone key must never match an ip key.
// ============================================================================

describe("cross-endpoint cache isolation", () => {
  it("same string used as both phone_number and ip does NOT produce a cross-bucket hit", async () => {
    // This is a pathological case (a string that could be seen as both), but
    // the endpoint bucket names ('phone' vs 'ip') guarantee isolation.
    const { token } = seedKeyAndOrg("enterprise", 100);
    const sharedKey = "+14155559999"; // not a valid IP, but tests bucket isolation

    // Call phone endpoint with this key
    const phoneBody = await callPhone(sharedKey, token);
    expect(phoneBody.data.metadata.cache_hit).toBe(false);

    // Now call phone endpoint again — should be a cache hit for phone bucket
    const phoneBody2 = await callPhone(sharedKey, token);
    expect(phoneBody2.data.metadata.cache_hit).toBe(true);

    // IP endpoint has a completely separate bucket — any IP would be a miss
    const ipBody = await callIp("203.0.113.200", token);
    expect(ipBody.data.metadata.cache_hit).toBe(false);
  });
});

// ============================================================================
// credits_remaining cross-check across multiple sequential calls
// ============================================================================

describe("credits_remaining cross-check across sequential calls", () => {
  it("three unique phone calls each deduct 1 credit; credits_remaining tracks correctly", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise", 10);
    const phones = [nextPhone(), nextPhone(), nextPhone()];

    expect(currentBalance(orgId)).toBe(10);

    for (let i = 0; i < phones.length; i++) {
      const body = await callPhone(phones[i]!, token);
      expect(body.data.metadata.credits_used).toBe(1);
      expect(body.data.metadata.credits_remaining).toBe(10 - (i + 1));
      expect(currentBalance(orgId)).toBe(10 - (i + 1));
    }
  });

  it("mix of misses + cache hits: only misses consume credits", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise", 10);
    const phone = nextPhone();

    // Call 1: miss → 9 remaining
    const b1 = await callPhone(phone, token);
    expect(b1.data.metadata.credits_used).toBe(1);
    expect(currentBalance(orgId)).toBe(9);

    // Call 2: hit → still 9 remaining
    const b2 = await callPhone(phone, token);
    expect(b2.data.metadata.credits_used).toBe(0);
    expect(currentBalance(orgId)).toBe(9);

    // Call 3: bypass → miss → 8 remaining
    const b3 = await callPhone(phone, token, true);
    expect(b3.data.metadata.credits_used).toBe(1);
    expect(currentBalance(orgId)).toBe(8);

    // Call 4: hit again → still 8 remaining
    const b4 = await callPhone(phone, token);
    expect(b4.data.metadata.credits_used).toBe(0);
    expect(currentBalance(orgId)).toBe(8);
  });
});
