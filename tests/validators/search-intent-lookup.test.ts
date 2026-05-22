import { describe, it, expect } from "bun:test";
import { searchIntentLookup } from "../../src/validators/search-intent-lookup";
import { maskVolatile } from "../helpers/envelope";

// ─── Static / invariant fields ────────────────────────────────────────────────
//
// searchIntentLookup is purely synchronous and fires no network requests.
// Every response shares: provider="none_wired", organic_results=[], ads=[],
// people_also_ask=[], related_searches=[], knowledge_graph=null,
// total_results_estimate=null, credits_cost=0, data_sources=[].

describe("searchIntentLookup — static fields (invariant across all inputs)", () => {
  const r = searchIntentLookup("buy laptops", { location: "US", num_results: 5 });

  it("always sets provider to 'none_wired'", () => {
    expect(r.insights.provider).toBe("none_wired");
  });
  it("always returns an empty organic_results array", () => {
    expect(r.insights.organic_results).toEqual([]);
  });
  it("always returns null knowledge_graph", () => {
    expect(r.insights.knowledge_graph).toBeNull();
  });
  it("always returns an empty people_also_ask array", () => {
    expect(r.insights.people_also_ask).toEqual([]);
  });
  it("always returns an empty related_searches array", () => {
    expect(r.insights.related_searches).toEqual([]);
  });
  it("always returns an empty ads array", () => {
    expect(r.insights.ads).toEqual([]);
  });
  it("always returns null total_results_estimate", () => {
    expect(r.insights.total_results_estimate).toBeNull();
  });
  it("always includes a note about missing SERP provider", () => {
    expect(r.insights.note).toBe("No SERP provider wired (paid SERP API required)");
  });
  it("always returns credits_cost of 0", () => {
    expect(r.credits_cost).toBe(0);
  });
  it("always returns empty data_sources array", () => {
    expect(r.data_sources).toEqual([]);
  });
  it("always sets serp_status to NO_DATA", () => {
    expect(r.classification.serp_status).toBe("NO_DATA");
  });
  it("always recommends ENRICH as primary_action", () => {
    expect(r.recommendations.primary_action).toBe("ENRICH");
  });
  it("always has empty secondary_actions", () => {
    expect(r.recommendations.secondary_actions).toEqual([]);
  });
  it("always sets the ENRICH user_message", () => {
    expect(r.recommendations.user_message).toBe(
      "No SERP data available — wire a SERP provider for live results.",
    );
  });
  it("always returns empty business_rules", () => {
    expect(r.recommendations.business_rules).toEqual({});
  });
  it("always sets risk_level to LOW", () => {
    expect(r.risk_assessment.risk_level).toBe("LOW");
  });
  it("always sets fraud_score to 0", () => {
    expect(r.risk_assessment.fraud_score).toBe(0);
  });
  it("always sets risk_factors to empty array", () => {
    expect(r.risk_assessment.risk_factors).toEqual([]);
  });
  it("always sets confidence_level to 100", () => {
    expect(r.risk_assessment.confidence_level).toBe(100);
  });
});

// ─── opts forwarding ──────────────────────────────────────────────────────────

describe("searchIntentLookup — opts.location forwarded to insights", () => {
  it("echoes opts.location into insights.location", () => {
    const r = searchIntentLookup("query", { location: "New York" });
    expect(r.insights.location).toBe("New York");
  });
  it("sets insights.location to null when location is omitted", () => {
    const r = searchIntentLookup("query", {});
    expect(r.insights.location).toBeNull();
  });
});

describe("searchIntentLookup — opts.num_results forwarded to insights", () => {
  it("echoes opts.num_results into insights.requested_num", () => {
    const r = searchIntentLookup("query", { num_results: 20 });
    expect(r.insights.requested_num).toBe(20);
  });
  it("defaults requested_num to 10 when num_results is omitted", () => {
    const r = searchIntentLookup("query", {});
    expect(r.insights.requested_num).toBe(10);
  });
  it("echoes the query string verbatim into insights.query", () => {
    const r = searchIntentLookup("How to bake bread", {});
    expect(r.insights.query).toBe("How to bake bread");
  });
});

// ─── Intent classification branches ──────────────────────────────────────────
//
// classifyIntent(q) branches (case-insensitive, order matters):
//   1. INFORMATIONAL — starts with "how to", "what is", "why", "when", "where"
//   2. TRANSACTIONAL  — contains "buy", "price", "cheap", "deal", "discount", "shop"
//   3. LOCAL          — contains "near me", "directions", "location", "address", "hours"
//   4. NAVIGATIONAL   — contains "login", "sign in", "website", "official"
//   5. COMMERCIAL_INVESTIGATION — contains "vs", "compare", "best", "review", "alternative"
//   6. UNKNOWN        — none of the above

describe("searchIntentLookup — intent: INFORMATIONAL ('how to' prefix)", () => {
  it("classifies 'how to bake bread' as INFORMATIONAL", () => {
    const r = searchIntentLookup("how to bake bread", {});
    expect(r.classification.search_intent).toBe("INFORMATIONAL");
  });
  it("classifies 'what is TypeScript' as INFORMATIONAL", () => {
    const r = searchIntentLookup("what is TypeScript", {});
    expect(r.classification.search_intent).toBe("INFORMATIONAL");
  });
  it("classifies 'why is the sky blue' as INFORMATIONAL", () => {
    const r = searchIntentLookup("why is the sky blue", {});
    expect(r.classification.search_intent).toBe("INFORMATIONAL");
  });
  it("classifies 'when did WW2 end' as INFORMATIONAL", () => {
    const r = searchIntentLookup("when did WW2 end", {});
    expect(r.classification.search_intent).toBe("INFORMATIONAL");
  });
  it("classifies 'where is Paris' as INFORMATIONAL", () => {
    const r = searchIntentLookup("where is Paris", {});
    expect(r.classification.search_intent).toBe("INFORMATIONAL");
  });
  it("is case-insensitive — 'HOW TO cook' classifies as INFORMATIONAL", () => {
    const r = searchIntentLookup("HOW TO cook", {});
    expect(r.classification.search_intent).toBe("INFORMATIONAL");
  });
});

describe("searchIntentLookup — intent: TRANSACTIONAL (buy/price/cheap/deal/discount/shop keyword)", () => {
  it("classifies 'buy cheap laptops' as TRANSACTIONAL", () => {
    const r = searchIntentLookup("buy cheap laptops", {});
    expect(r.classification.search_intent).toBe("TRANSACTIONAL");
  });
  it("classifies 'iPhone price' as TRANSACTIONAL", () => {
    const r = searchIntentLookup("iPhone price", {});
    expect(r.classification.search_intent).toBe("TRANSACTIONAL");
  });
  it("classifies 'best deal on headphones' as TRANSACTIONAL", () => {
    const r = searchIntentLookup("best deal on headphones", {});
    expect(r.classification.search_intent).toBe("TRANSACTIONAL");
  });
  it("classifies 'discount codes for Nike' as TRANSACTIONAL", () => {
    const r = searchIntentLookup("discount codes for Nike", {});
    expect(r.classification.search_intent).toBe("TRANSACTIONAL");
  });
  it("classifies 'shop online clothes' as TRANSACTIONAL", () => {
    const r = searchIntentLookup("shop online clothes", {});
    expect(r.classification.search_intent).toBe("TRANSACTIONAL");
  });
});

describe("searchIntentLookup — intent: LOCAL (near me/directions/location/address/hours keyword)", () => {
  it("classifies 'pizza near me' as LOCAL", () => {
    const r = searchIntentLookup("pizza near me", {});
    expect(r.classification.search_intent).toBe("LOCAL");
  });
  it("classifies 'directions to JFK' as LOCAL", () => {
    const r = searchIntentLookup("directions to JFK", {});
    expect(r.classification.search_intent).toBe("LOCAL");
  });
  it("classifies 'store location downtown' as LOCAL", () => {
    const r = searchIntentLookup("store location downtown", {});
    expect(r.classification.search_intent).toBe("LOCAL");
  });
  it("classifies 'office address New York' as LOCAL", () => {
    const r = searchIntentLookup("office address New York", {});
    expect(r.classification.search_intent).toBe("LOCAL");
  });
  it("classifies 'store hours today' as LOCAL", () => {
    const r = searchIntentLookup("store hours today", {});
    expect(r.classification.search_intent).toBe("LOCAL");
  });
});

describe("searchIntentLookup — intent: NAVIGATIONAL (login/sign in/website/official keyword)", () => {
  it("classifies 'facebook login' as NAVIGATIONAL", () => {
    const r = searchIntentLookup("facebook login", {});
    expect(r.classification.search_intent).toBe("NAVIGATIONAL");
  });
  it("classifies 'gmail sign in' as NAVIGATIONAL", () => {
    const r = searchIntentLookup("gmail sign in", {});
    expect(r.classification.search_intent).toBe("NAVIGATIONAL");
  });
  it("classifies 'apple official website' as NAVIGATIONAL", () => {
    const r = searchIntentLookup("apple official website", {});
    expect(r.classification.search_intent).toBe("NAVIGATIONAL");
  });
  it("classifies 'python official' as NAVIGATIONAL", () => {
    const r = searchIntentLookup("python official", {});
    expect(r.classification.search_intent).toBe("NAVIGATIONAL");
  });
});

describe("searchIntentLookup — intent: COMMERCIAL_INVESTIGATION (vs/compare/best/review/alternative keyword)", () => {
  it("classifies 'iPhone vs Android' as COMMERCIAL_INVESTIGATION", () => {
    const r = searchIntentLookup("iPhone vs Android", {});
    expect(r.classification.search_intent).toBe("COMMERCIAL_INVESTIGATION");
  });
  it("classifies 'compare MacBook models' as COMMERCIAL_INVESTIGATION", () => {
    const r = searchIntentLookup("compare MacBook models", {});
    expect(r.classification.search_intent).toBe("COMMERCIAL_INVESTIGATION");
  });
  it("classifies 'best running shoes 2025' as COMMERCIAL_INVESTIGATION", () => {
    const r = searchIntentLookup("best running shoes 2025", {});
    expect(r.classification.search_intent).toBe("COMMERCIAL_INVESTIGATION");
  });
  it("classifies 'Notion review' as COMMERCIAL_INVESTIGATION", () => {
    const r = searchIntentLookup("Notion review", {});
    expect(r.classification.search_intent).toBe("COMMERCIAL_INVESTIGATION");
  });
  it("classifies 'Slack alternative' as COMMERCIAL_INVESTIGATION", () => {
    const r = searchIntentLookup("Slack alternative", {});
    expect(r.classification.search_intent).toBe("COMMERCIAL_INVESTIGATION");
  });
});

describe("searchIntentLookup — intent: UNKNOWN (no keyword matches)", () => {
  it("classifies a random noun phrase as UNKNOWN", () => {
    const r = searchIntentLookup("blue widgets", {});
    expect(r.classification.search_intent).toBe("UNKNOWN");
  });
  it("classifies a single word with no trigger keywords as UNKNOWN", () => {
    const r = searchIntentLookup("TypeScript", {});
    expect(r.classification.search_intent).toBe("UNKNOWN");
  });
  it("classifies an empty string as UNKNOWN", () => {
    const r = searchIntentLookup("", {});
    expect(r.classification.search_intent).toBe("UNKNOWN");
  });
  it("classifies a single space as UNKNOWN", () => {
    const r = searchIntentLookup(" ", {});
    expect(r.classification.search_intent).toBe("UNKNOWN");
  });
});

// ─── Priority ordering ────────────────────────────────────────────────────────
//
// The regex checks happen in order: INFORMATIONAL first, then TRANSACTIONAL, etc.
// A query matching multiple patterns resolves to the FIRST match.

describe("searchIntentLookup — intent classification priority: INFORMATIONAL beats TRANSACTIONAL", () => {
  it("'how to buy cheap' → INFORMATIONAL (prefix check fires before keyword check)", () => {
    const r = searchIntentLookup("how to buy cheap", {});
    expect(r.classification.search_intent).toBe("INFORMATIONAL");
  });
});

describe("searchIntentLookup — intent classification priority: TRANSACTIONAL beats LOCAL", () => {
  it("'buy pizza near me' → TRANSACTIONAL (buy fires before near me)", () => {
    const r = searchIntentLookup("buy pizza near me", {});
    expect(r.classification.search_intent).toBe("TRANSACTIONAL");
  });
});

// ─── Characterization layer ──────────────────────────────────────────────────

describe("characterization: search-intent-lookup — locks current behavior, may include bugs", () => {
  it("full output for a TRANSACTIONAL query with location and custom num_results", () => {
    expect(
      maskVolatile(searchIntentLookup("buy cheap laptops", { location: "US", num_results: 5 })),
    ).toMatchSnapshot();
  });
  it("full output for an UNKNOWN query with no opts", () => {
    expect(maskVolatile(searchIntentLookup("blue widgets", {}))).toMatchSnapshot();
  });
});
