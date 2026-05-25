import { describe, it, expect } from "bun:test";
import { shapeBuilders } from "../../src/wire-format/index";

describe("shapeBuilders registry", () => {
  it("is an object (endpoint -> builder)", () => {
    expect(typeof shapeBuilders).toBe("object");
    expect(shapeBuilders).not.toBeNull();
  });

  it("every registered value is a function", () => {
    for (const builder of Object.values(shapeBuilders)) {
      expect(typeof builder).toBe("function");
    }
  });

  it("registers a builder for every parity-covered endpoint", () => {
    const expected = [
      "hlr-lookup", "mnp-lookup", "nt-lookup", "phone-scrub", "phone-spam",
      "reverse-ip-append", "reverse-phone-lookup", "reverse-email-append",
      "phone-append", "email-append", "email-enrichment", "website-scraper",
      "website-contacts-scraper", "domain-seo-intelligence",
      "search-intent-lookup", "mobile-finder",
    ];
    for (const ep of expected) {
      expect(Object.keys(shapeBuilders)).toContain(ep);
    }
  });
});
