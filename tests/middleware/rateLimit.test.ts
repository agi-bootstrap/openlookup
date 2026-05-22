import { describe, it, expect } from "bun:test";
import { Hono } from "hono";
import { createRateLimiter } from "../../src/middleware/rateLimit";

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
});
