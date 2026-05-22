import type { ValidatorOutput } from "../lib/handler";

interface SearchOpts {
  location?: string;
  num_results?: number;
}

/**
 * SERP scraper.
 *
 * Real implementations call Google's Custom Search API or a paid SERP API
 * (SerpAPI, DataForSEO). We don't have either — and Google's HTML SERP has
 * strong anti-scrape protections. We honestly report `provider: "none_wired"`
 * with an empty results list, and charge 0 credits.
 *
 * Schema-wise the response still includes the standard organic-results array
 * + knowledge-graph block + PAA + related searches, all empty, so callers
 * coding against OpenLookup's shape see a structurally-compatible response.
 */
export function searchIntentLookup(query: string, opts: SearchOpts): ValidatorOutput {
  return {
    insights: {
      query,
      location: opts.location ?? null,
      requested_num: opts.num_results ?? 10,
      provider: "none_wired",
      organic_results: [],
      knowledge_graph: null,
      people_also_ask: [],
      related_searches: [],
      ads: [],
      total_results_estimate: null,
      note: "No SERP provider wired (paid SERP API required)",
    },
    classification: {
      serp_status: "NO_DATA",
      search_intent: classifyIntent(query),
    },
    recommendations: {
      primary_action: "ENRICH",
      secondary_actions: [],
      user_message: "No SERP data available — wire a SERP provider for live results.",
      business_rules: {},
    },
    risk_assessment: {
      risk_level: "LOW",
      fraud_score: 0,
      risk_factors: [],
      confidence_level: 100,
    },
    data_sources: [],
    credits_cost: 0,
  };
}

function classifyIntent(q: string): string {
  const lower = q.toLowerCase();
  if (/^(how to|what is|why|when|where)\b/.test(lower)) return "INFORMATIONAL";
  if (/\b(buy|price|cheap|deal|discount|shop)\b/.test(lower)) return "TRANSACTIONAL";
  if (/\b(near me|directions|location|address|hours)\b/.test(lower)) return "LOCAL";
  if (/\b(login|sign in|website|official)\b/.test(lower)) return "NAVIGATIONAL";
  if (/\b(vs|compare|best|review|alternative)\b/.test(lower)) return "COMMERCIAL_INVESTIGATION";
  return "UNKNOWN";
}
