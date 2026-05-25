// Shared content + constants for the OpenLookup marketing site.
// Copy is honest and sourced (plan decision D1) — no fabricated metrics,
// testimonials, or borrowed logos. Numbers trace to README + repo benchmarks.

export const GITHUB_URL = "https://github.com/agi-bootstrap/openlookup";
export const DOCS_URL = "/llms-full.txt"; // existing agent-discovery corpus
export const OPENAPI_URL = "/openapi.json";
export const MCP_DESCRIPTOR_URL = "/.well-known/mcp.json";
export const LLMS_URL = "/llms.txt";

export const NAV_LINKS = [
  { label: "Docs", href: DOCS_URL },
  { label: "API", href: OPENAPI_URL },
  { label: "Pricing", href: "#pricing" },
  { label: "GitHub", href: GITHUB_URL },
] as const;

// Demo widget — three safe-to-expose validators, each pre-filled with a real
// example so a first-time visitor never sees a blank field (plan Pass 2).
export const DEMO_TABS = [
  { id: "phone", label: "phone", example: "+14155552671", placeholder: "+1 415 555 2671" },
  { id: "email", label: "email", example: "alice@example.com", placeholder: "you@company.com" },
  { id: "ip", label: "ip", example: "8.8.8.8", placeholder: "8.8.8.8" },
] as const;
export type DemoTabId = (typeof DEMO_TABS)[number]["id"];

// Honest proof — facts, not logos (plan Pass 4).
export const PROOF_FACTS = [
  { value: "20", label: "REST endpoints" },
  { value: "MIT", label: "licensed, open code" },
  { value: "<10ms", label: "median response" },
  { value: "1 binary", label: "to self-host" },
] as const;

// Feature suite — the validation capabilities (plan section 5).
export const FEATURES = [
  {
    name: "Phone validation",
    endpoint: "POST /api/v1/phone",
    desc: "Line type, country, E.164 form and risk scoring via libphonenumber. Format-invalid input returns 400.",
  },
  {
    name: "Email verification",
    endpoint: "POST /api/v1/email",
    desc: "Syntax, DNS MX, disposable-domain list and role-account checks. Flags free / business / disposable.",
  },
  {
    name: "IP intelligence",
    endpoint: "POST /api/v1/ip",
    desc: "Geo and network classification, backed by MaxMind GeoLite2 when present; honest fallback when not.",
  },
  {
    name: "Spam & risk",
    endpoint: "POST /api/v1/phone-spam",
    desc: "Heuristic spam and fraud scoring, with phone-scrub for list cleaning.",
  },
  {
    name: "Enrichment",
    endpoint: "POST /api/v1/email-enrichment",
    desc: "Email-pattern prediction and reverse append. Billed only on a real hit.",
  },
  {
    name: "Scraping",
    endpoint: "POST /api/v1/website-scraper",
    desc: "Live site fetch, contact extraction and domain SEO signals from public pages.",
  },
] as const;

// Honest comparison (plan section 6). Latency from local benchmarks.
export const COMPARISON = [
  { dimension: "Source code", ours: "Open, MIT-licensed", theirs: "Closed" },
  { dimension: "Hosting", ours: "Self-host: one binary + SQLite", theirs: "Vendor cloud only" },
  { dimension: "Data sources", ours: "Declared in every response", theirs: "Undisclosed" },
  { dimension: "Unknown data", ours: "Returns null, honestly", theirs: "Often filled silently" },
  { dimension: "Price", ours: "Free — no paywall", theirs: "Per-call billing" },
  { dimension: "Median latency", ours: "Under 10 ms", theirs: "280–340 ms" },
] as const;

// The honest-limits block (plan decision D6).
export const PAID_FEED_GAPS = [
  "Real-time HLR / carrier reachability",
  "Skip-tracing (phone & email append)",
  "DNC / TCPA registry status",
] as const;

// Agent-native surface (plan section 7).
export const MCP_TOOLS = [
  "validate_phone",
  "validate_email",
  "validate_ip",
  "check_phone_spam",
  "enrich_email",
  "scrape_website",
  "extract_contacts",
  "lookup_account",
] as const;

// Quickstart (plan section 4) — honest localhost example from the README.
export const QUICKSTART_CURL = `curl -X POST http://localhost:3000/api/v1/phone \\
  -H "Authorization: Bearer $LOOKUP_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"phone_number":"+14155552671"}'`;

export const QUICKSTART_RESPONSE = `{
  "success": true,
  "data": {
    "insights":        { "line_type": "MOBILE", "country_code": "US" },
    "metadata":        { "data_sources": ["libphonenumber"], "credits_used": 1 },
    "risk_assessment": { "risk_level": "LOW", "fraud_score": 10 }
  }
}`;

// Get-started (plan section 8) — it's free, here's the run command.
export const INSTALL_STEPS = [
  "git clone https://github.com/agi-bootstrap/openlookup",
  "bun install",
  "bun run seed:key      # prints your API key",
  "bun src/server.ts     # → http://localhost:3000",
] as const;
