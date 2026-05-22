import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { api } from "../../src/api/client";

// Helper that builds a minimal fetch mock returning a successful envelope
function okFetch<T>(data: T) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ success: true, data }),
  });
}

describe("api() — request construction", () => {
  afterEach(() => vi.restoreAllMocks());

  test("calls fetch with the supplied path", async () => {
    vi.stubGlobal("fetch", okFetch({ value: 1 }));
    await api("/web/me");
    expect(fetch).toHaveBeenCalledWith("/web/me", expect.any(Object));
  });

  test("sends credentials: include by default", async () => {
    vi.stubGlobal("fetch", okFetch({}));
    await api("/web/me");
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.credentials).toBe("include");
  });

  test("sets Content-Type: application/json by default", async () => {
    vi.stubGlobal("fetch", okFetch({}));
    await api("/web/me");
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers["content-type"]).toBe("application/json");
  });

  test("passes through custom method", async () => {
    vi.stubGlobal("fetch", okFetch({}));
    await api("/web/login", { method: "POST" });
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.method).toBe("POST");
  });

  test("passes through a body string", async () => {
    vi.stubGlobal("fetch", okFetch({}));
    const body = JSON.stringify({ email: "a@b.co", password: "secret" });
    await api("/web/login", { method: "POST", body });
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.body).toBe(body);
  });
});

describe("api() — header merging (key correctness fix)", () => {
  afterEach(() => vi.restoreAllMocks());

  test("custom headers survive alongside the default content-type header", async () => {
    vi.stubGlobal("fetch", okFetch({}));
    await api("/web/api-keys", {
      method: "POST",
      headers: { "x-custom-header": "custom-value" },
    });
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    // Default header must survive
    expect(init.headers["content-type"]).toBe("application/json");
    // Custom header must also survive — the init spread must not wipe defaults
    expect(init.headers["x-custom-header"]).toBe("custom-value");
  });

  test("default content-type header is not wiped when caller passes other headers", async () => {
    vi.stubGlobal("fetch", okFetch({}));
    await api("/web/me", { headers: { authorization: "Bearer tok" } });
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers["content-type"]).toBe("application/json");
    expect(init.headers["authorization"]).toBe("Bearer tok");
  });

  test("caller-supplied content-type overrides the default", async () => {
    // Callers should be able to override the default if they want
    vi.stubGlobal("fetch", okFetch({}));
    await api("/web/upload", {
      method: "POST",
      headers: { "content-type": "multipart/form-data" },
    });
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.headers["content-type"]).toBe("multipart/form-data");
  });

  test("no caller headers — only defaults are present", async () => {
    vi.stubGlobal("fetch", okFetch({}));
    await api("/web/me");
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(Object.keys(init.headers)).toEqual(["content-type"]);
  });
});

describe("api() — response handling", () => {
  afterEach(() => vi.restoreAllMocks());

  test("returns the data field from a successful envelope", async () => {
    vi.stubGlobal("fetch", okFetch({ id: "u1", email: "a@b.co" }));
    const result = await api<{ id: string; email: string }>("/web/me");
    expect(result).toEqual({ id: "u1", email: "a@b.co" });
  });

  test("returns undefined data when the envelope data field is absent", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    }));
    const result = await api("/web/logout");
    expect(result).toBeUndefined();
  });
});

describe("api() — error handling", () => {
  afterEach(() => vi.restoreAllMocks());

  test("throws an Error with the server error message on non-OK status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: { message: "invalid credentials", code: "AUTH_FAILED", type: "auth" } }),
    }));
    await expect(api("/web/login")).rejects.toThrow("invalid credentials");
  });

  test("throws an Error with HTTP status fallback when error.message is absent", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ success: false }),
    }));
    await expect(api("/web/me")).rejects.toThrow("HTTP 500");
  });

  test("throws when success is false even if HTTP status is 200", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: false, error: { message: "logic error", code: "ERR", type: "api" } }),
    }));
    await expect(api("/web/me")).rejects.toThrow("logic error");
  });

  test("propagates a network failure (fetch rejects)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(api("/web/me")).rejects.toThrow("Failed to fetch");
  });

  test("throws Error instance (not just a string) so callers can catch with instanceof", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ success: false, error: { message: "forbidden" } }),
    }));
    try {
      await api("/web/me");
      expect.fail("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message).toBe("forbidden");
    }
  });
});
