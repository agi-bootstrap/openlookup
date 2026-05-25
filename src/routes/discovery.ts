import { Hono } from "hono";
import type { Context } from "hono";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

/**
 * Discovery surface for AI agents.
 *
 *   GET /llms.txt              — Jeremy Howard spec (curated index)
 *   GET /llms-full.txt         — full corpus for ingestion
 *   GET /api/v1                — self-describing manifest (machine-readable)
 *   GET /api/v1/openapi.json   — OpenAPI 3.1 spec
 *   GET /openapi.json          — alias of the above (conventional path)
 *   GET /.well-known/mcp.json  — MCP server descriptor
 *   GET /.well-known/api-catalog — RFC 9727 API catalog
 *
 * None of these endpoints require auth. They describe the API; they do not
 * call it. Rate-limiting is applied at the IP layer in server.ts but no API
 * key is checked, by design — discovery should work for any agent that lands
 * on the host.
 */

// Resolve repo root so the static files load no matter where the binary runs from.
const REPO_ROOT = path.resolve(import.meta.dir, "../..");

function readRepoFile(rel: string): string | null {
  const abs = path.join(REPO_ROOT, rel);
  if (!existsSync(abs)) return null;
  return readFileSync(abs, "utf8");
}

const llmsTxt = readRepoFile("llms.txt") ?? "# OpenLookup\n\nllms.txt missing.\n";
const llmsFullTxt = readRepoFile("llms-full.txt") ?? llmsTxt;

// Single source of truth for the per-endpoint .md allowlist. Exported so
// tests can import it instead of redeclaring the same 20 names — eliminates
// drift between the route's allowlist and the test's coverage list.
export const ENDPOINT_DOC_NAMES = new Set([
  "phone", "email", "ip", "phone-spam", "phone-scrub",
  "hlr-lookup", "mnp-lookup", "nt-lookup",
  "reverse-ip-append", "reverse-phone-lookup", "reverse-email-append",
  "phone-append", "email-append", "mobile-finder", "email-enrichment",
  "website-scraper", "website-contacts-scraper", "domain-seo-intelligence",
  "search-intent-lookup", "account",
]);

// Eager-load all per-endpoint docs at module init so the serving path is a
// pure Map lookup. ~50 KB total, well within fine.
const endpointDocs = new Map<string, string>();
for (const name of ENDPOINT_DOC_NAMES) {
  const body = readRepoFile(`api-docs/endpoints/${name}.md`);
  if (body) endpointDocs.set(name, body);
}

const openapiRaw = readRepoFile("openapi.json");
const openapiJson: unknown = openapiRaw ? JSON.parse(openapiRaw) : { error: "openapi.json missing" };

// Standalone repo-rooted .md docs (not per-endpoint). Allowlisted to prevent
// path traversal — the value is the relative path on disk, the key is the
// last URL segment we serve at /docs/<key>.
const ROOT_DOCS: Record<string, string> = {
  "PRODUCTION.md": "PRODUCTION.md",
};
const rootDocs = new Map<string, string>();
for (const [key, rel] of Object.entries(ROOT_DOCS)) {
  const body = readRepoFile(rel);
  if (body) rootDocs.set(key, body);
}

export const discoveryRoute = new Hono();

discoveryRoute.get("/llms.txt", (c) => {
  c.header("Cache-Control", "public, max-age=3600");
  c.header("Content-Type", "text/markdown; charset=utf-8");
  return c.body(llmsTxt);
});

discoveryRoute.get("/llms-full.txt", (c) => {
  c.header("Cache-Control", "public, max-age=3600");
  c.header("Content-Type", "text/markdown; charset=utf-8");
  return c.body(llmsFullTxt);
});

/**
 * Self-describing manifest for /api/v1.
 *
 * Returned as JSON so an agent can `GET /api/v1` and immediately understand:
 *   - which endpoints exist
 *   - what method + body shape each takes
 *   - which docs URL has the per-endpoint detail
 *   - where the OpenAPI + llms.txt live
 *
 * Mirrors Stripe's pattern of pointing every machine consumer at .md docs
 * rather than HTML.
 */
const MANIFEST = {
  name: "OpenLookup API",
  version: "1.0",
  base_url: "/api/v1",
  source: "https://github.com/agi-bootstrap/openlookup",
  description:
    "The open-source MCP for phone and telecom validation. HLR, MNP, carrier, line-type — plus email, IP, and 16 other validation endpoints. Self-hostable, MIT-licensed, no credit lock-in.",
  authentication: { type: "bearer", header: "Authorization", format: "Bearer lk_<48-hex>" },
  rate_limits: {
    per_ip_per_minute: 100,
    per_key_per_minute: 1000,
    failed_auth_per_ip_per_minute: 50,
  },
  envelopes: {
    success: "{ success: true, data: { request, insights, classification, metadata, recommendations, risk_assessment } }",
    error: "{ success: false, error: { message, code, type } }",
  },
  global_request_options: {
    bypass_cache:
      "Set bypass_cache:true in any POST body to skip the 7-day server-side cache and force a fresh lookup",
  },
  status_codes: {
    "200": "OK",
    "400": "VALIDATION_FAILED / MISSING_FIELD / INVALID_INPUT",
    "401": "UNAUTHORIZED — invalid or missing API key",
    "402": "INSUFFICIENT_CREDITS — org out of credits",
    "429": "RATE_LIMITED",
    "500": "INTERNAL_ERROR",
  },
  related: {
    llms_txt: "/llms.txt",
    llms_full_txt: "/llms-full.txt",
    openapi: "/api/v1/openapi.json",
    mcp_descriptor: "/.well-known/mcp.json",
    api_catalog: "/.well-known/api-catalog",
  },
  endpoints: [
    { method: "POST", path: "/phone", summary: "Validate a phone number", body: { phone_number: "string (E.164 or national)" }, default_cost: 1 },
    { method: "POST", path: "/email", summary: "Validate an email address", body: { email: "string" }, default_cost: 1 },
    { method: "POST", path: "/ip", summary: "Geolocate + classify an IP address", body: { ip: "string (IPv4 or IPv6)" }, default_cost: 1 },
    { method: "POST", path: "/phone-spam", summary: "Spam-risk score for a phone number", body: { phone_number: "string" }, default_cost: 1, data_quality: "heuristic-only" },
    { method: "POST", path: "/phone-scrub", summary: "Format + spam scrub combined", body: { phone_number: "string" }, default_cost: 1 },
    { method: "POST", path: "/hlr-lookup", summary: "Format-only HLR reachability", body: { phone_number: "string" }, default_cost: 1 },
    { method: "POST", path: "/mnp-lookup", summary: "Number portability metadata", body: { phone_number: "string" }, default_cost: 1 },
    { method: "POST", path: "/nt-lookup", summary: "Number-type classification", body: { phone_number: "string" }, default_cost: 1 },
    { method: "POST", path: "/reverse-ip-append", summary: "IP -> contact placeholder", body: { ip: "string" }, default_cost: 0, billing: "success-based" },
    { method: "POST", path: "/reverse-phone-lookup", summary: "Phone -> contact (stub)", body: { phone_number: "string" }, default_cost: 0, billing: "success-based" },
    { method: "POST", path: "/reverse-email-append", summary: "Email -> derived name", body: { email: "string" }, default_cost: 1, billing: "success-based" },
    { method: "POST", path: "/phone-append", summary: "Name + address -> phone (stub)", body: { first_name: "string", last_name: "string", address: "string?", city: "string?", state: "string?", zip: "string?" }, default_cost: 0, billing: "success-based" },
    { method: "POST", path: "/email-append", summary: "Name + address -> email (stub)", body: { first_name: "string", last_name: "string", address: "string?", city: "string?", state: "string?", zip: "string?" }, default_cost: 0, billing: "success-based" },
    { method: "POST", path: "/mobile-finder", summary: "Profile or email -> mobile number (stub)", body: { profile_url: "string?", work_email: "string?", personal_email: "string?" }, default_cost: 0, billing: "success-based" },
    { method: "POST", path: "/email-enrichment", summary: "Predict a work email from name + domain", body: { first_name: "string", last_name: "string", company_domain: "string" }, default_cost: 1, billing: "success-based" },
    { method: "POST", path: "/website-scraper", summary: "URL -> normalized Markdown + meta", body: { url: "string" }, default_cost: 1 },
    { method: "POST", path: "/website-contacts-scraper", summary: "Domain -> emails + phones + socials", body: { domain: "string" }, default_cost: 1, billing: "success-based" },
    { method: "POST", path: "/domain-seo-intelligence", summary: "Domain DNS + HTTP infra probe", body: { domain: "string" }, default_cost: 1 },
    { method: "POST", path: "/search-intent-lookup", summary: "Query -> search intent classification", body: { query: "string", location: "string?", num_results: "number?" }, default_cost: 0, billing: "success-based" },
    { method: "GET", path: "/account", summary: "Organization + plan + credit balance", default_cost: 0 },
  ],
} as const;

discoveryRoute.get("/api/v1", (c) => {
  c.header("Cache-Control", "public, max-age=3600");
  return c.json(MANIFEST);
});

discoveryRoute.get("/openapi.json", (c) => {
  c.header("Cache-Control", "public, max-age=3600");
  return c.json(openapiJson);
});

discoveryRoute.get("/api/v1/openapi.json", (c) => {
  c.header("Cache-Control", "public, max-age=3600");
  return c.json(openapiJson);
});

function serveEndpointDoc(c: Context, raw: string): Response {
  // Trim a single trailing .md if present so both /name and /name.md work.
  const name = raw.endsWith(".md") ? raw.slice(0, -3) : raw;
  // Strict allowlist match — also defends against path traversal at the
  // Hono routing layer (param decoding) since `..%2F..` would not match
  // the allowlist. The allowlist is load-bearing; do NOT swap to a
  // filesystem-backed lookup without re-evaluating slash handling
  // (the regex param can match slashes inside the name).
  if (!ENDPOINT_DOC_NAMES.has(name)) {
    return c.json(
      { success: false, error: { message: "Endpoint not found", code: "NOT_FOUND", type: "api_error" } },
      404,
    );
  }
  const body = endpointDocs.get(name);
  if (!body) {
    return c.json(
      { success: false, error: { message: "Endpoint doc missing on disk", code: "INTERNAL_ERROR", type: "server_error" } },
      500,
    );
  }
  c.header("Content-Type", "text/markdown; charset=utf-8");
  c.header("Cache-Control", "public, max-age=3600");
  return c.body(body);
}

discoveryRoute.get("/docs/endpoints/:name", (c) => serveEndpointDoc(c, c.req.param("name")));

// Standalone repo-rooted .md docs (PRODUCTION.md). Same allowlist-first
// pattern as the per-endpoint route — no filesystem read on the request
// path, so path traversal is structurally impossible.
discoveryRoute.get("/docs/:name{.+\\.md}", (c) => {
  const name = c.req.param("name");
  const body = rootDocs.get(name);
  if (!body) {
    return c.json(
      { success: false, error: { message: "Doc not found", code: "NOT_FOUND", type: "api_error" } },
      404,
    );
  }
  c.header("Content-Type", "text/markdown; charset=utf-8");
  c.header("Cache-Control", "public, max-age=3600");
  return c.body(body);
});

// Stripe convention: also serve as /api/v1/<endpoint>.md so URLs in llms.txt
// can point to the API-base-path form.
discoveryRoute.get("/api/v1/:name{.+\\.md}", (c) => serveEndpointDoc(c, c.req.param("name")));

discoveryRoute.get("/.well-known/mcp.json", (c) => {
  c.header("Cache-Control", "public, max-age=3600");
  return c.json({
    name: "openlookup",
    version: "1.0",
    description:
      "MCP server exposing phone/email/IP validation + 17 other endpoints as native tools.",
    transports: ["stdio", "streamable-http"],
    stdio: {
      command: "bun",
      args: ["src/mcp/bin-stdio.ts"],
      env_required: ["LOOKUP_API_KEY"],
    },
    streamable_http: {
      url: "/mcp",
      auth: { type: "bearer", header: "Authorization" },
    },
    tools: [
      { name: "validate_phone", description: "Validate + classify a phone number (E.164, line type, country)" },
      { name: "validate_email", description: "Validate email deliverability (syntax + MX) and flag disposable / role / free addresses" },
      { name: "validate_ip", description: "Geolocate + classify an IP address" },
      { name: "check_phone_spam", description: "Score a phone number for spam risk" },
      { name: "enrich_email", description: "Predict a work email from name + company domain" },
      { name: "scrape_website", description: "Fetch a URL and return normalized Markdown + meta" },
      { name: "extract_contacts", description: "Extract emails / phones / socials from a domain's contact pages" },
      { name: "lookup_account", description: "Return current organization + plan + credit balance" },
    ],
    docs: "/llms.txt",
  });
});

discoveryRoute.get("/.well-known/api-catalog", (c) => {
  // RFC 9727 emerging convention.
  c.header("Cache-Control", "public, max-age=3600");
  return c.json({
    apis: [
      {
        name: "OpenLookup v1",
        version: "1.0",
        type: "rest",
        openapi: "/api/v1/openapi.json",
        manifest: "/api/v1",
        llms_txt: "/llms.txt",
        mcp: "/.well-known/mcp.json",
      },
    ],
  });
});
