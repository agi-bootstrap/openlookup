import { describe, it, expect } from "bun:test";
import { loadVendorConfig, hasAnyVendor } from "../../src/wire-format/vendor-config";
import { getVendorAdapter, NullVendorAdapter } from "../../src/wire-format/vendor";

describe("loadVendorConfig", () => {
  it("returns an empty config when no vendor env vars are set", () => {
    const cfg = loadVendorConfig({});
    expect(cfg).toEqual({});
    expect(hasAnyVendor(cfg)).toBe(false);
  });

  it("reads a single-key vendor", () => {
    const cfg = loadVendorConfig({ IPQS_API_KEY: "abc" });
    expect(cfg.ipqs).toEqual({ apiKey: "abc" });
    expect(hasAnyVendor(cfg)).toBe(true);
  });

  it("reads hlr-lookups only when BOTH key and secret are present", () => {
    expect(loadVendorConfig({ HLR_LOOKUPS_API_KEY: "k" }).hlrLookups).toBeUndefined();
    const cfg = loadVendorConfig({
      HLR_LOOKUPS_API_KEY: "k",
      HLR_LOOKUPS_API_SECRET: "s",
    });
    expect(cfg.hlrLookups).toEqual({ apiKey: "k", apiSecret: "s" });
  });

  it("reads every vendor when all keys are present", () => {
    const cfg = loadVendorConfig({
      IPQS_API_KEY: "i",
      SERPER_API_KEY: "se",
      HLR_LOOKUPS_API_KEY: "hk",
      HLR_LOOKUPS_API_SECRET: "hs",
      DOMDETAILER_API_KEY: "d",
      REALVALIDATION_API_KEY: "rv",
    });
    expect(Object.keys(cfg).sort()).toEqual(
      ["domDetailer", "hlrLookups", "ipqs", "realValidation", "serper"].sort(),
    );
    expect(hasAnyVendor(cfg)).toBe(true);
  });
});

describe("startup wiring — no vendor keys in the test env", () => {
  it("leaves NullVendorAdapter active after the server module loads", async () => {
    await import("../../src/server");
    expect(getVendorAdapter()).toBeInstanceOf(NullVendorAdapter);
  });
});
