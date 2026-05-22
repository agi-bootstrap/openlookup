// Integration tests for IP geolocation that require the MaxMind GeoLite2 DB.
// Not part of `bun run test`; included in `bun run test:integration`.
//
// These tests live separately because they require ~70 MB of binary data
// (data/GeoLite2-City.mmdb) that we cannot ship in the repo (MaxMind license)
// and that CI may not have downloaded. The offline tests for private-range
// detection live in tests/validators/ip.test.ts and run unconditionally.
//
// When the DB is absent the entire describe block is SKIPPED (not failed).

import { describe, it, expect } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { validateIp, geoIpReady } from "../../src/validators/ip";

// Resolve path the same way src/config.ts does (GEOLITE2_PATH env override or
// the default relative to the project root).
const GEOLITE2_PATH = process.env.GEOLITE2_PATH ?? resolve(import.meta.dir, "../../data/GeoLite2-City.mmdb");
const hasGeoLite2 = existsSync(GEOLITE2_PATH);

describe.skipIf(!hasGeoLite2)("validateIp (MaxMind GeoLite2-backed)", () => {
  it("validates 8.8.8.8 as US", async () => {
    const r = await validateIp("8.8.8.8");
    expect(r.valid).toBe(true);
    expect(r.country_code).toBe("US");
    expect(r.is_private).toBe(false);
  });

  it("handles IPv6 (Google)", async () => {
    const r = await validateIp("2001:4860:4860::8888");
    expect(r.valid).toBe(true);
    expect(r.country_code).toBe("US");
  });

  it("geoIpReady() opens DB and passes sentinel (8.8.8.8 -> US)", async () => {
    const reader = await geoIpReady();
    const lookup = reader.get("8.8.8.8");
    expect(lookup?.country?.iso_code).toBe("US");
  });

  it("does not flag 8.8.8.8 as private (public)", async () => {
    const r = await validateIp("8.8.8.8");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(false);
  });
});
