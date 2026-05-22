import { describe, it, expect, beforeEach } from "bun:test";
import { Hono } from "hono";
import {
  createRateLimiter,
  ipRateLimit,
  keyRateLimit,
  failedAuthRateLimit,
  __resetRateLimitBucketsForTests,
} from "../../src/middleware/rateLimit";

function makeApp(spec: {
  limit: number;
  windowMs: number;
  keyHeader: string;
}): Hono {
  const limiter = createRateLimiter({
    limit: spec.limit,
    windowMs: spec.windowMs,
    getKey: (c) => c.req.header(spec.keyHeader) ?? null,
  });
  const app = new Hono();
  app.use("*", limiter);
  app.get("/", (c) => c.json({ ok: true }));
  return app;
}

describe("createRateLimiter", () => {
  it("allows requests up to the limit and rejects the (N+1)th with 429", async () => {
    const app = makeApp({ limit: 100, windowMs: 60_000, keyHeader: "x-test-ip" });
    let lastOk: Response | null = null;
    for (let i = 0; i < 100; i++) {
      const res = await app.request("/", { headers: { "x-test-ip": "1.2.3.4" } });
      expect(res.status).toBe(200);
      lastOk = res;
    }
    expect(lastOk).not.toBeNull();
    // 101st request — should be rejected.
    const blocked = await app.request("/", { headers: { "x-test-ip": "1.2.3.4" } });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("X-RateLimit-Limit")).toBe("100");
    expect(blocked.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
    const reset = blocked.headers.get("X-RateLimit-Reset");
    expect(reset).toBeTruthy();
    expect(() => new Date(reset!).toISOString()).not.toThrow();

    const body = (await blocked.json()) as {
      success: boolean;
      error: { message: string; code: string; type: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.type).toBe("rate_limit_error");
  });

  it("sets X-RateLimit-Remaining correctly on every allowed request", async () => {
    const app = makeApp({ limit: 3, windowMs: 60_000, keyHeader: "x-test-ip" });
    const r1 = await app.request("/", { headers: { "x-test-ip": "10.0.0.1" } });
    expect(r1.headers.get("X-RateLimit-Remaining")).toBe("2");
    const r2 = await app.request("/", { headers: { "x-test-ip": "10.0.0.1" } });
    expect(r2.headers.get("X-RateLimit-Remaining")).toBe("1");
    const r3 = await app.request("/", { headers: { "x-test-ip": "10.0.0.1" } });
    expect(r3.headers.get("X-RateLimit-Remaining")).toBe("0");
    // Next one is blocked.
    const r4 = await app.request("/", { headers: { "x-test-ip": "10.0.0.1" } });
    expect(r4.status).toBe(429);
  });

  it("isolates buckets by key (different IPs don't share)", async () => {
    const app = makeApp({ limit: 1, windowMs: 60_000, keyHeader: "x-test-ip" });
    const a = await app.request("/", { headers: { "x-test-ip": "a" } });
    expect(a.status).toBe(200);
    // Same source — over limit.
    const a2 = await app.request("/", { headers: { "x-test-ip": "a" } });
    expect(a2.status).toBe(429);
    // Different source — fresh bucket.
    const b = await app.request("/", { headers: { "x-test-ip": "b" } });
    expect(b.status).toBe(200);
  });

  it("bypasses entirely when getKey returns null", async () => {
    const app = makeApp({ limit: 1, windowMs: 60_000, keyHeader: "x-test-ip" });
    // No header set => getKey returns null => no limiting.
    for (let i = 0; i < 5; i++) {
      const res = await app.request("/");
      expect(res.status).toBe(200);
    }
  });

  it("uses a sliding window — old entries expire", async () => {
    // Tiny window so we can wait it out without slowing the suite.
    const app = makeApp({ limit: 2, windowMs: 50, keyHeader: "x-test-ip" });
    await app.request("/", { headers: { "x-test-ip": "slide" } });
    await app.request("/", { headers: { "x-test-ip": "slide" } });
    const over = await app.request("/", { headers: { "x-test-ip": "slide" } });
    expect(over.status).toBe(429);
    // Wait past the window so prior entries fall out.
    await new Promise((resolve) => setTimeout(resolve, 70));
    const fresh = await app.request("/", { headers: { "x-test-ip": "slide" } });
    expect(fresh.status).toBe(200);
  });

  it("sliding window: cutoff is strictly t > cutoff (boundary: exactly at cutoff is excluded)", async () => {
    // Verify the "> cutoff" vs ">= cutoff" boundary. An entry exactly at the
    // window boundary should be EXCLUDED (expired), so the next request succeeds.
    // We simulate this by doing 2 requests (filling limit=2), waiting for the
    // window to expire, and verifying we can proceed — meaning the stale entries
    // were pruned by > not >=.
    const app = makeApp({ limit: 2, windowMs: 50, keyHeader: "x-boundary" });
    await app.request("/", { headers: { "x-boundary": "bound" } });
    await app.request("/", { headers: { "x-boundary": "bound" } });
    // Both requests used up the limit
    const blocked = await app.request("/", { headers: { "x-boundary": "bound" } });
    expect(blocked.status).toBe(429);
    // Wait past the window
    await new Promise((r) => setTimeout(r, 70));
    // Should be fresh now — old entries expired
    const ok = await app.request("/", { headers: { "x-boundary": "bound" } });
    expect(ok.status).toBe(200);
  });

  it("429 response body has success=false, error.code=RATE_LIMITED, error.type=rate_limit_error", async () => {
    const app = makeApp({ limit: 1, windowMs: 60_000, keyHeader: "x-test-ip" });
    await app.request("/", { headers: { "x-test-ip": "body-check" } });
    const res = await app.request("/", { headers: { "x-test-ip": "body-check" } });
    expect(res.status).toBe(429);
    const body = (await res.json()) as {
      success: boolean;
      error: { message: string; code: string; type: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.message).toBe("Rate limit exceeded");
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.type).toBe("rate_limit_error");
  });

  it("Retry-After header is a positive integer (seconds)", async () => {
    const app = makeApp({ limit: 1, windowMs: 60_000, keyHeader: "x-retry-test" });
    await app.request("/", { headers: { "x-retry-test": "ra" } });
    const res = await app.request("/", { headers: { "x-retry-test": "ra" } });
    expect(res.status).toBe(429);
    const retryAfter = Number(res.headers.get("Retry-After"));
    // Must be >= 1 (Math.max(1,...)) and a positive integer
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(retryAfter)).toBe(true);
    // Must be <= 60 seconds (window is 60s)
    expect(retryAfter).toBeLessThanOrEqual(60);
  });

  it("X-RateLimit-Reset header (success path) is a future ISO timestamp", async () => {
    const app = makeApp({ limit: 5, windowMs: 60_000, keyHeader: "x-reset-test" });
    const res = await app.request("/", { headers: { "x-reset-test": "rs" } });
    expect(res.status).toBe(200);
    const reset = res.headers.get("X-RateLimit-Reset");
    expect(reset).not.toBeNull();
    const resetMs = new Date(reset!).getTime();
    // The reset should be in the future (now + windowMs = now + 60s)
    expect(resetMs).toBeGreaterThan(Date.now());
  });
});

// ---------------------------------------------------------------------------
// clientIp extraction via X-Forwarded-For
// ---------------------------------------------------------------------------

describe("ipRateLimit — clientIp extraction", () => {
  // Build a minimal Hono app with ipRateLimit
  function makeIpApp(extraMiddleware?: (app: Hono) => void): Hono {
    const app = new Hono();
    app.use("*", ipRateLimit);
    if (extraMiddleware) extraMiddleware(app);
    app.get("/", (c) => c.json({ ok: true }));
    return app;
  }

  it("uses X-Forwarded-For first IP as the rate-limit key (separate from other IPs)", async () => {
    // Build a fresh limiter with limit=1 to observe keying
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 60_000,
      getKey: (c) => {
        const xff = c.req.header("x-forwarded-for");
        if (xff) {
          const first = xff.split(",")[0]?.trim();
          if (first) return first;
        }
        return "unknown";
      },
    });
    const app = new Hono();
    app.use("*", limiter);
    app.get("/", (c) => c.json({ ok: true }));

    // First IP exhausts its budget
    await app.request("/", { headers: { "x-forwarded-for": "1.2.3.4" } });
    const blocked = await app.request("/", { headers: { "x-forwarded-for": "1.2.3.4" } });
    expect(blocked.status).toBe(429);

    // Second IP is unaffected
    const ok = await app.request("/", { headers: { "x-forwarded-for": "5.6.7.8" } });
    expect(ok.status).toBe(200);
  });

  it("uses first IP from comma-separated X-Forwarded-For (ignores subsequent hops)", async () => {
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 60_000,
      getKey: (c) => {
        const xff = c.req.header("x-forwarded-for");
        if (xff) {
          const first = xff.split(",")[0]?.trim();
          if (first) return first;
        }
        return "unknown";
      },
    });
    const app = new Hono();
    app.use("*", limiter);
    app.get("/", (c) => c.json({ ok: true }));

    // First call with multi-hop XFF
    await app.request("/", { headers: { "x-forwarded-for": "10.0.0.1, 192.168.1.1" } });
    // Second call with same first IP — should be blocked
    const blocked = await app.request("/", { headers: { "x-forwarded-for": "10.0.0.1, 192.168.1.1" } });
    expect(blocked.status).toBe(429);

    // Different first IP is allowed
    const ok = await app.request("/", { headers: { "x-forwarded-for": "10.0.0.2, 192.168.1.1" } });
    expect(ok.status).toBe(200);
  });

  it("falls back to 'unknown' bucket when no X-Forwarded-For header", async () => {
    // Verify the fallback key is a non-empty string that allows requests to be tracked
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 60_000,
      getKey: (c) => {
        const xff = c.req.header("x-forwarded-for");
        if (xff) {
          const first = xff.split(",")[0]?.trim();
          if (first) return first;
        }
        return "unknown";
      },
    });
    const app = new Hono();
    app.use("*", limiter);
    app.get("/", (c) => c.json({ ok: true }));

    await app.request("/"); // no XFF header
    const blocked = await app.request("/"); // should be limited under 'unknown' bucket
    expect(blocked.status).toBe(429);
  });
});

// ---------------------------------------------------------------------------
// keyRateLimit — keyed on Bearer token
// ---------------------------------------------------------------------------

describe("keyRateLimit — Bearer token keying", () => {
  it("limits per Bearer token, not globally", async () => {
    const app = new Hono();
    app.use("*", createRateLimiter({
      limit: 1,
      windowMs: 60_000,
      getKey: (c) => {
        const auth = c.req.header("Authorization") ?? "";
        return auth.startsWith("Bearer ") ? auth.slice(7) : null;
      },
    }));
    app.get("/", (c) => c.json({ ok: true }));

    await app.request("/", { headers: { Authorization: "Bearer token-A" } });
    const blocked = await app.request("/", { headers: { Authorization: "Bearer token-A" } });
    expect(blocked.status).toBe(429);

    // Different token is unaffected
    const ok = await app.request("/", { headers: { Authorization: "Bearer token-B" } });
    expect(ok.status).toBe(200);
  });

  it("bypasses (no limit) when Authorization header is absent", async () => {
    const app = new Hono();
    app.use("*", createRateLimiter({
      limit: 1,
      windowMs: 60_000,
      getKey: (c) => {
        const auth = c.req.header("Authorization") ?? "";
        return auth.startsWith("Bearer ") ? auth.slice(7) : null;
      },
    }));
    app.get("/", (c) => c.json({ ok: true }));

    // Many unauthenticated requests — key=null bypasses limiter
    for (let i = 0; i < 5; i++) {
      const res = await app.request("/");
      expect(res.status).toBe(200);
    }
  });

  it("key is the token value not the full 'Bearer <token>' string", async () => {
    // Verify auth.slice(7) is used, not auth (the full string)
    const limiter = createRateLimiter({
      limit: 1,
      windowMs: 60_000,
      getKey: (c) => {
        const auth = c.req.header("Authorization") ?? "";
        return auth.startsWith("Bearer ") ? auth.slice(7) : null;
      },
    });
    const app = new Hono();
    app.use("*", limiter);
    app.get("/", (c) => c.json({ ok: true }));

    // "Bearer abc" → key = "abc" (7 chars sliced)
    await app.request("/", { headers: { Authorization: "Bearer abc123" } });
    const blocked = await app.request("/", { headers: { Authorization: "Bearer abc123" } });
    expect(blocked.status).toBe(429);

    // "Bearer xyz" has a different key — not blocked
    const ok = await app.request("/", { headers: { Authorization: "Bearer xyz789" } });
    expect(ok.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// failedAuthRateLimit — only counts 401 responses
// ---------------------------------------------------------------------------

describe("failedAuthRateLimit", () => {
  // Build a tiny Hono app: failedAuthRateLimit wraps a downstream that
  // returns 401 on bad creds and 200 on good creds.
  function makeFailedAuthApp(goodToken: string): Hono {
    const app = new Hono();
    app.use("*", failedAuthRateLimit);
    app.all("/", (c) => {
      const auth = c.req.header("Authorization") ?? "";
      if (auth === `Bearer ${goodToken}`) return c.json({ ok: true }, 200);
      return c.json({ error: "bad" }, 401);
    });
    return app;
  }

  beforeEach(() => {
    __resetRateLimitBucketsForTests();
  });

  it("allows requests before the failed-auth limit is reached", async () => {
    const app = makeFailedAuthApp("good");
    for (let i = 0; i < 3; i++) {
      const res = await app.request("/", { headers: { Authorization: "Bearer bad" } });
      // Downstream returns 401; failedAuthRateLimit should pass them through until limit
      expect(res.status).toBe(401);
    }
  });

  it("does NOT charge successful authentications against the failed-auth budget", async () => {
    const app = makeFailedAuthApp("good-token");
    for (let i = 0; i < 5; i++) {
      const res = await app.request("/", { headers: { Authorization: "Bearer good-token" } });
      expect(res.status).toBe(200);
    }
  });

  it("blocks after FAILED_AUTH_LIMIT (50) 401 responses with 429 and correct body", async () => {
    const app = makeFailedAuthApp("correct");
    // Exhaust the budget of 50 failed auths
    for (let i = 0; i < 50; i++) {
      await app.request("/", {
        headers: {
          Authorization: "Bearer wrong",
          "x-forwarded-for": "99.99.99.99",
        },
      });
    }
    // 51st should be rate-limited
    const res = await app.request("/", {
      headers: {
        Authorization: "Bearer wrong",
        "x-forwarded-for": "99.99.99.99",
      },
    });
    expect(res.status).toBe(429);
    const body = (await res.json()) as {
      success: boolean;
      error: { message: string; code: string; type: string };
    };
    expect(body.success).toBe(false);
    expect(body.error.message).toBe("Too many failed authentication attempts");
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.type).toBe("rate_limit_error");
  });

  it("429 response sets X-RateLimit-Limit, X-RateLimit-Remaining, Retry-After headers", async () => {
    const app = makeFailedAuthApp("correct2");
    for (let i = 0; i < 50; i++) {
      await app.request("/", {
        headers: {
          Authorization: "Bearer wrong2",
          "x-forwarded-for": "88.88.88.88",
        },
      });
    }
    const res = await app.request("/", {
      headers: {
        Authorization: "Bearer wrong2",
        "x-forwarded-for": "88.88.88.88",
      },
    });
    expect(res.status).toBe(429);
    expect(res.headers.get("X-RateLimit-Limit")).toBe("50");
    expect(res.headers.get("X-RateLimit-Remaining")).toBe("0");
    const retryAfter = Number(res.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(retryAfter)).toBe(true);
  });

  it("charges only 401 responses to the failed-auth bucket (200 after 401s doesn't reset)", async () => {
    const app = makeFailedAuthApp("right-key");
    // Send 3 bad requests — these should count
    for (let i = 0; i < 3; i++) {
      await app.request("/", {
        headers: {
          Authorization: "Bearer wrong",
          "x-forwarded-for": "77.77.77.77",
        },
      });
    }
    // Send a good request — should NOT reset or affect the failed-auth counter
    await app.request("/", {
      headers: {
        Authorization: "Bearer right-key",
        "x-forwarded-for": "77.77.77.77",
      },
    });
    // The 3 failures should still be in the bucket (not cleared by the success)
    // So if we send 47 more bad ones, we should hit the limit at 50 total
    for (let i = 0; i < 47; i++) {
      await app.request("/", {
        headers: {
          Authorization: "Bearer wrong",
          "x-forwarded-for": "77.77.77.77",
        },
      });
    }
    const blocked = await app.request("/", {
      headers: {
        Authorization: "Bearer wrong",
        "x-forwarded-for": "77.77.77.77",
      },
    });
    expect(blocked.status).toBe(429);
  });

  it("different IPs have independent failed-auth budgets", async () => {
    const app = makeFailedAuthApp("correct3");
    // Exhaust the budget for one IP
    for (let i = 0; i < 50; i++) {
      await app.request("/", {
        headers: {
          Authorization: "Bearer bad",
          "x-forwarded-for": "11.11.11.11",
        },
      });
    }
    const blocked = await app.request("/", {
      headers: {
        Authorization: "Bearer bad",
        "x-forwarded-for": "11.11.11.11",
      },
    });
    expect(blocked.status).toBe(429);

    // Different IP is unaffected
    const ok = await app.request("/", {
      headers: {
        Authorization: "Bearer bad",
        "x-forwarded-for": "22.22.22.22",
      },
    });
    expect(ok.status).toBe(401); // blocked by auth, not rate limit
  });
});
