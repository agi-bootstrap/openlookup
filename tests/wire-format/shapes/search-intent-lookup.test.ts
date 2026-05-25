import { describe, it, expect } from "bun:test";
import { searchIntentLookupShape } from "../../../src/wire-format/shapes/search-intent-lookup";
import { NullVendorAdapter, type SerpVendorResult } from "../../../src/wire-format/vendor";
import { expectCoversFixture, stubVendor } from "../shape-test-helpers";
import type { ValidatorOutput } from "../../../src/lib/handler";

const native = {} as ValidatorOutput;
const parsed = { q: "best phone validation api" };

describe("searchIntentLookupShape — null vendor", () => {
  it("emits every envelope field path for search-intent-lookup", async () => {
    const out = await searchIntentLookupShape({ parsed, native, vendor: new NullVendorAdapter() });
    expectCoversFixture("search-intent-lookup", out);
  });

  it("emits one-element skeleton arrays so array paths are discoverable", async () => {
    const out = await searchIntentLookupShape({ parsed, native, vendor: new NullVendorAdapter() });
    const r = (out.insights as Record<string, Record<string, unknown>>).search_intent_result;
    expect(Array.isArray(r.organic)).toBe(true);
    expect((r.organic as unknown[]).length).toBe(1);
    expect((r.organic as Record<string, unknown>[])[0]).toHaveProperty("title");
  });

  it("echoes the query", async () => {
    const out = await searchIntentLookupShape({ parsed, native, vendor: new NullVendorAdapter() });
    expect(out.classification?.query).toBe("best phone validation api");
  });
});

describe("searchIntentLookupShape — vendor result present", () => {
  it("maps vendor organic results", async () => {
    const v: SerpVendorResult = {
      answerBox: null, knowledgeGraph: null,
      searchParameters: { q: "best phone validation api", engine: "google", num: 10, type: "search" },
      organic: [{ title: "Result A", link: "https://a.com", snippet: "…", position: 1, date: null }],
      peopleAlsoAsk: [{ question: "Q?", snippet: "…", title: "T", link: "https://b.com" }],
      relatedSearches: [{ query: "related" }],
    };
    const out = await searchIntentLookupShape({ parsed, native, vendor: stubVendor({ serpSearch: async () => v }) });
    const r = (out.insights as Record<string, Record<string, unknown>>).search_intent_result;
    expect((r.organic as Record<string, unknown>[])[0].title).toBe("Result A");
    expect(out.classification?.organicCount).toBe(1);
  });
});
