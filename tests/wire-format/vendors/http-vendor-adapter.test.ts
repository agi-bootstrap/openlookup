import { describe, it, expect } from "bun:test";
import { HttpVendorAdapter } from "../../../src/wire-format/vendors/http-vendor-adapter";
import { type VendorAdapter } from "../../../src/wire-format/vendor";

describe("HttpVendorAdapter — empty config", () => {
  it("returns null for every method when no vendor is configured", async () => {
    const a = new HttpVendorAdapter({});
    expect(await a.hlrLookup("+14155552671")).toBeNull();
    expect(await a.mnpLookup("+14155552671")).toBeNull();
    expect(await a.ntLookup("+14155552671")).toBeNull();
    expect(await a.phoneScrub("+14155552671")).toBeNull();
    expect(await a.spamReputation("+14155552671")).toBeNull();
    expect(await a.reversePhone("+14155552671")).toBeNull();
    expect(await a.reverseEmail("a@b.com")).toBeNull();
    expect(await a.reverseIpContact("8.8.8.8")).toBeNull();
    expect(await a.phoneAppend({ firstName: "A", lastName: "B" })).toBeNull();
    expect(await a.emailAppend({ firstName: "A", lastName: "B" })).toBeNull();
    expect(await a.domainSeo("example.com")).toBeNull();
    expect(await a.serpSearch("query")).toBeNull();
  });

  it("is a VendorAdapter", () => {
    const a: VendorAdapter = new HttpVendorAdapter({});
    expect(typeof a.hlrLookup).toBe("function");
  });
});
