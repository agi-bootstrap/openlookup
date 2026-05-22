import { describe, it, expect } from "bun:test";
import { validateIp } from "../../src/validators/ip";

// Offline-only tests. The GeoLite2-backed geolocation tests
// (8.8.8.8 → US, IPv6 → US, sentinel verification) moved to
// tests/integration/ip-geo.test.ts and run only via `bun run test:integration`
// because they need the ~70 MB MaxMind binary database which we can't ship.
//
// Tests here exercise validateIp's logic that short-circuits BEFORE the
// MaxMind reader is consulted: invalid syntax, empty input, and the full
// private-range matrix (RFC 1918, loopback, link-local, ULA, CGNAT, multicast,
// IPv4-mapped IPv6) implemented via ipaddr.js.

describe("validateIp (offline)", () => {
  it("flags 192.168.1.1 as private", async () => {
    const r = await validateIp("192.168.1.1");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });

  it("rejects garbage input", async () => {
    const r = await validateIp("not-an-ip");
    expect(r.valid).toBe(false);
  });

  it("rejects empty string", async () => {
    const r = await validateIp("");
    expect(r.valid).toBe(false);
  });

  // Private-range coverage (does not require the MaxMind DB — short-circuits
  // before the reader). validateIp returns valid=true, is_private=true.
  it("flags fe80::1 as private (IPv6 link-local)", async () => {
    const r = await validateIp("fe80::1");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });

  it("flags fc00::1 as private (IPv6 unique local)", async () => {
    const r = await validateIp("fc00::1");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });

  it("flags 169.254.169.254 as private (AWS IMDS / link-local)", async () => {
    const r = await validateIp("169.254.169.254");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });

  it("flags ::ffff:192.168.1.1 as private (IPv4-mapped IPv6)", async () => {
    const r = await validateIp("::ffff:192.168.1.1");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });

  it("flags 100.64.0.1 as private (CGNAT)", async () => {
    const r = await validateIp("100.64.0.1");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });

  it("flags 127.5.5.5 as private (loopback /8)", async () => {
    const r = await validateIp("127.5.5.5");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });

  it("flags 224.0.0.1 as private (multicast)", async () => {
    const r = await validateIp("224.0.0.1");
    expect(r.valid).toBe(true);
    expect(r.is_private).toBe(true);
  });
});
