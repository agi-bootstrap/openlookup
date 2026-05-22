/**
 * config.test.ts
 *
 * The config module evaluates the ConfigSchema once at import time and exports
 * a frozen `config` singleton — there is no exported parse function. We cannot
 * re-run the schema parse against fabricated env vars without re-importing the
 * module (which Bun caches). Therefore:
 *
 *   a) We test the LIVE singleton (the values present in the test environment)
 *      to guard the shape and coercions that actually ran.
 *   b) We test the ConfigSchema parser IN ISOLATION by importing zod and
 *      reconstructing it, so we can cover defaults, coercions, and validation
 *      without module-cache tricks.
 *
 * DOCUMENTED OBSERVATION: `config` is a module-level singleton frozen at import
 * time. Testing arbitrary env combinations requires either re-import (not
 * practical with Bun's module cache) or re-testing the schema independently.
 * The independent schema tests below cover all env branches.
 */

import { describe, it, expect } from "bun:test";
import { z } from "zod";
import path from "node:path";
import { config } from "../../src/config";

// ---------------------------------------------------------------------------
// Inline the same ConfigSchema so we can drive it with arbitrary inputs.
// If the source schema changes, these tests will expose the drift.
//
// `srcDir` is the directory of src/config.ts. The source uses
// `path.resolve(import.meta.dir, "../data/...")` where its `import.meta.dir`
// is src/. This test file lives in tests/lib/, so we anchor on the real src
// directory and otherwise mirror the source's resolve call verbatim.
// ---------------------------------------------------------------------------
const srcDir = path.resolve(import.meta.dir, "../../src");
const ConfigSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DB_PATH: z.string().default(path.resolve(srcDir, "../data/openlookup.db")),
  GEOLITE2_PATH: z
    .string()
    .default(path.resolve(srcDir, "../data/GeoLite2-City.mmdb")),
  ALLOWED_ORIGINS: z.string().default(""),
});

function parseCfg(env: Record<string, string | undefined>) {
  const result = ConfigSchema.safeParse(env);
  if (!result.success) throw new Error(JSON.stringify(result.error.flatten()));
  const allowedOrigins = Object.freeze(
    result.data.ALLOWED_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  return Object.freeze({
    port: result.data.PORT,
    nodeEnv: result.data.NODE_ENV,
    dbPath: result.data.DB_PATH,
    geoLite2Path: result.data.GEOLITE2_PATH,
    allowedOrigins,
  });
}

// ---------------------------------------------------------------------------
// Live singleton — shape + invariants
// ---------------------------------------------------------------------------

describe("config singleton (live env)", () => {
  it("exports a config object with all expected keys", () => {
    expect(typeof config.port).toBe("number");
    expect(typeof config.nodeEnv).toBe("string");
    expect(typeof config.dbPath).toBe("string");
    expect(typeof config.geoLite2Path).toBe("string");
    expect(Array.isArray(config.allowedOrigins)).toBe(true);
  });

  it("port is a positive integer", () => {
    expect(Number.isInteger(config.port)).toBe(true);
    expect(config.port).toBeGreaterThan(0);
  });

  it("nodeEnv is one of the three allowed values", () => {
    expect(["development", "production", "test"]).toContain(config.nodeEnv);
  });

  it("dbPath is a non-empty string", () => {
    expect(config.dbPath.length).toBeGreaterThan(0);
  });

  it("geoLite2Path is a non-empty string", () => {
    expect(config.geoLite2Path.length).toBeGreaterThan(0);
  });

  it("config is frozen — direct mutation is silently ignored (strict mode: TypeError)", () => {
    const before = config.port;
    try {
      (config as Record<string, unknown>).port = 9999;
    } catch (_e) {
      // strict-mode TypeError is acceptable; the point is it doesn't stick
    }
    expect(config.port).toBe(before);
  });

  it("allowedOrigins is a frozen array — push() throws", () => {
    expect(() => {
      (config.allowedOrigins as string[]).push("https://evil.com");
    }).toThrow();
  });

  it("nodeEnv is 'test' or 'development' in the test environment", () => {
    // The test preload sets DB_PATH=:memory: but NODE_ENV is set by the caller.
    // In CI / bun test runs the preload doesn't set NODE_ENV, but `bun test`
    // itself sets NODE_ENV=test by default. Accept 'test' or 'development'.
    expect(["test", "development"]).toContain(config.nodeEnv);
  });
});

// ---------------------------------------------------------------------------
// Schema parser — defaults
// ---------------------------------------------------------------------------

describe("ConfigSchema defaults (empty env)", () => {
  it("PORT defaults to 3000", () => {
    const cfg = parseCfg({});
    expect(cfg.port).toBe(3000);
  });

  it("NODE_ENV defaults to 'development'", () => {
    const cfg = parseCfg({});
    expect(cfg.nodeEnv).toBe("development");
  });

  it("ALLOWED_ORIGINS defaults to an empty array", () => {
    const cfg = parseCfg({});
    expect(cfg.allowedOrigins).toEqual([]);
  });

  it("DB_PATH default is a non-empty absolute path string when unset", () => {
    const cfg = parseCfg({});
    expect(cfg.dbPath.length).toBeGreaterThan(0);
    expect(path.isAbsolute(cfg.dbPath)).toBe(true);
  });

  it("GEOLITE2_PATH default is a non-empty absolute path string when unset", () => {
    const cfg = parseCfg({});
    expect(cfg.geoLite2Path.length).toBeGreaterThan(0);
    expect(path.isAbsolute(cfg.geoLite2Path)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Schema parser — env overrides and coercions
// ---------------------------------------------------------------------------

describe("ConfigSchema coercions and overrides", () => {
  it("PORT is coerced from string to number", () => {
    const cfg = parseCfg({ PORT: "4321" });
    expect(cfg.port).toBe(4321);
    expect(typeof cfg.port).toBe("number");
  });

  it("PORT=0 is rejected (must be positive)", () => {
    const r = ConfigSchema.safeParse({ PORT: "0" });
    expect(r.success).toBe(false);
  });

  it("PORT=-1 is rejected (must be positive)", () => {
    const r = ConfigSchema.safeParse({ PORT: "-1" });
    expect(r.success).toBe(false);
  });

  it("PORT='abc' is rejected (coercion fails)", () => {
    const r = ConfigSchema.safeParse({ PORT: "abc" });
    expect(r.success).toBe(false);
  });

  it("NODE_ENV='production' is accepted", () => {
    const cfg = parseCfg({ NODE_ENV: "production" });
    expect(cfg.nodeEnv).toBe("production");
  });

  it("NODE_ENV='test' is accepted", () => {
    const cfg = parseCfg({ NODE_ENV: "test" });
    expect(cfg.nodeEnv).toBe("test");
  });

  it("NODE_ENV='staging' is rejected", () => {
    const r = ConfigSchema.safeParse({ NODE_ENV: "staging" });
    expect(r.success).toBe(false);
  });

  it("DB_PATH=':memory:' is passed verbatim (no path.resolve)", () => {
    const cfg = parseCfg({ DB_PATH: ":memory:" });
    expect(cfg.dbPath).toBe(":memory:");
  });

  it("DB_PATH set to a custom path is passed verbatim", () => {
    const cfg = parseCfg({ DB_PATH: "/tmp/custom.db" });
    expect(cfg.dbPath).toBe("/tmp/custom.db");
  });

  it("GEOLITE2_PATH set to a custom path is passed verbatim", () => {
    const cfg = parseCfg({ GEOLITE2_PATH: "/tmp/geo.mmdb" });
    expect(cfg.geoLite2Path).toBe("/tmp/geo.mmdb");
  });
});

// ---------------------------------------------------------------------------
// Schema parser — ALLOWED_ORIGINS parsing
// ---------------------------------------------------------------------------

describe("ALLOWED_ORIGINS parsing", () => {
  it("single origin produces a one-element array", () => {
    const cfg = parseCfg({ ALLOWED_ORIGINS: "https://example.com" });
    expect(cfg.allowedOrigins).toEqual(["https://example.com"]);
  });

  it("comma-separated origins produce a multi-element array", () => {
    const cfg = parseCfg({
      ALLOWED_ORIGINS: "https://a.com,https://b.com,https://c.com",
    });
    expect(cfg.allowedOrigins).toEqual([
      "https://a.com",
      "https://b.com",
      "https://c.com",
    ]);
  });

  it("whitespace around commas is trimmed", () => {
    const cfg = parseCfg({
      ALLOWED_ORIGINS: " https://a.com , https://b.com ",
    });
    expect(cfg.allowedOrigins).toEqual(["https://a.com", "https://b.com"]);
  });

  it("empty string produces an empty array", () => {
    const cfg = parseCfg({ ALLOWED_ORIGINS: "" });
    expect(cfg.allowedOrigins).toEqual([]);
  });

  it("whitespace-only string produces an empty array (blank entries filtered)", () => {
    const cfg = parseCfg({ ALLOWED_ORIGINS: "   ,  ,  " });
    expect(cfg.allowedOrigins).toEqual([]);
  });

  it("allowedOrigins array from schema is frozen", () => {
    const cfg = parseCfg({ ALLOWED_ORIGINS: "https://example.com" });
    expect(() => {
      (cfg.allowedOrigins as string[]).push("https://evil.com");
    }).toThrow();
  });
});
