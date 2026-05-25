import { describe, it, expect } from "bun:test";
import { domainSeoIntelligenceShape } from "../../../src/wire-format/shapes/domain-seo-intelligence";
import { NullVendorAdapter, type DomainSeoVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { domain: "example.com" };

describe("domainSeoIntelligenceShape — null vendor", () => {
  it("emits every envelope field path for domain-seo-intelligence", async () => {
    const out = await domainSeoIntelligenceShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("domain-seo-intelligence", out);
  });

  it("echoes the requested domain even with no vendor", async () => {
    const out = await domainSeoIntelligenceShape({ parsed, native, vendor: new NullVendorAdapter() });
    const result = (out.insights as Record<string, Record<string, unknown>>).domain_seo_intelligence_result;
    expect(result.domain).toBe("example.com");
    expect(result.domainAsEntered).toBe("example.com");
  });
});

describe("domainSeoIntelligenceShape — vendor result present", () => {
  it("maps vendor metrics into the authority block and classification", async () => {
    const v = { mozDA: 70, ahrefsDR: 65, ahrefsBacklinks: 1200, majesticCF: 40 } as DomainSeoVendorResult;
    const out = await domainSeoIntelligenceShape({ parsed, native, vendor: stubVendor({ domainSeo: async () => v }) });
    const ins = out.insights as Record<string, Record<string, unknown>>;
    expect(ins.authority.mozDA).toBe(70);
    expect(ins.backlinks.ahrefsBacklinks).toBe(1200);
    expect(out.classification?.domainAuthority).toBe(70);
  });
});
