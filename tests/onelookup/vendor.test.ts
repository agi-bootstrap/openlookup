import { describe, it, expect, afterEach } from "bun:test";
import {
  NullVendorAdapter,
  getVendorAdapter,
  setVendorAdapter,
} from "../../src/onelookup/vendor";

describe("NullVendorAdapter", () => {
  it("returns null for hlrLookup (no vendor wired)", async () => {
    const a = new NullVendorAdapter();
    expect(await a.hlrLookup("+14155552671")).toBeNull();
  });
});

describe("getVendorAdapter", () => {
  afterEach(() => {
    setVendorAdapter(new NullVendorAdapter());
  });

  it("returns a NullVendorAdapter by default", () => {
    expect(getVendorAdapter()).toBeInstanceOf(NullVendorAdapter);
  });

  it("setVendorAdapter swaps the active adapter", () => {
    const replacement = new NullVendorAdapter();
    setVendorAdapter(replacement);
    expect(getVendorAdapter()).toBe(replacement);
  });
});
