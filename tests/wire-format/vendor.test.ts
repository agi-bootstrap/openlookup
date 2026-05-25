import { describe, it, expect, afterEach } from "bun:test";
import {
  NullVendorAdapter,
  getVendorAdapter,
  setVendorAdapter,
} from "../../src/wire-format/vendor";

describe("NullVendorAdapter", () => {
  const a = new NullVendorAdapter();
  it("returns null for every vendor method (no vendor wired)", async () => {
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
