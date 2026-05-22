# OpenLookup

> Open-source REST API for phone, email, IP, and 16 other validation + intelligence endpoints. Self-hostable, no paywall, every response transparent about its data sources.

[`llms.txt`](llms.txt) · [`OpenAPI 3.1`](openapi.json) · [MCP server](src/mcp)

## Quickstart

```bash
bun install
bun run seed:key                    # prints lk_<48-hex> + links a growth-plan org (85k credits)
bun src/server.ts                   # serves http://localhost:3000
```

Then:

```bash
export LOOKUP_API_KEY="lk_..."     # paste the key from seed:key

curl -X POST http://localhost:3000/api/v1/phone \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/email",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"email": "alice@example.com"},
)
print(r.json())
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/ip", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ ip: "8.8.8.8" }),
});
console.log(await res.json());
```

## Validate a phone number

```bash
curl -X POST http://localhost:3000/api/v1/phone \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

Returns line type (`MOBILE` / `LANDLINE` / `VOIP` / `TOLL_FREE` / `PREMIUM_RATE`), country, E.164 form, and risk scoring. Format-invalid inputs return HTTP 400.

## Verify an email

```bash
curl -X POST http://localhost:3000/api/v1/email \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com"}'
```

Checks syntax + DNS MX + disposable-domain list + role-based-local-part. Flags `FREE` / `BUSINESS` / `DISPOSABLE`.

## Look up an IP

```bash
curl -X POST http://localhost:3000/api/v1/ip \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"ip":"8.8.8.8"}'
```

Backed by MaxMind GeoLite2 when available; degrades to `country_code: "ZZ"` if missing.

## All 20 endpoints

`POST /api/v1/phone` · `POST /api/v1/email` · `POST /api/v1/ip` · `POST /api/v1/phone-spam` · `POST /api/v1/phone-scrub` · `POST /api/v1/hlr-lookup` · `POST /api/v1/mnp-lookup` · `POST /api/v1/nt-lookup` · `POST /api/v1/reverse-ip-append` · `POST /api/v1/reverse-phone-lookup` · `POST /api/v1/reverse-email-append` · `POST /api/v1/phone-append` · `POST /api/v1/email-append` · `POST /api/v1/mobile-finder` · `POST /api/v1/email-enrichment` · `POST /api/v1/website-scraper` · `POST /api/v1/website-contacts-scraper` · `POST /api/v1/domain-seo-intelligence` · `POST /api/v1/search-intent-lookup` · `GET /api/v1/account`

Full reference: [`llms-full.txt`](llms-full.txt). Self-describing manifest: `GET /api/v1`. OpenAPI: `GET /openapi.json` or `/api/v1/openapi.json`.

## MCP server (for Claude Desktop / Cursor / Claude Code / OpenClaw)

Agents call validation as a native tool — no need to learn the REST shape.

**Stdio** (local Claude Desktop, Cursor, etc.) — add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "openlookup": {
      "command": "bun",
      "args": ["src/mcp/bin-stdio.ts"],
      "cwd": "/absolute/path/to/this/repo",
      "env": { "LOOKUP_API_KEY": "lk_..." }
    }
  }
}
```

**Streamable HTTP** (remote agents, OpenAI Responses API) — `POST http://localhost:3000/mcp` with `Authorization: Bearer lk_...`.

8 intent-named tools: `validate_phone`, `validate_email`, `validate_ip`, `check_phone_spam`, `enrich_email`, `scrape_website`, `extract_contacts`, `lookup_account`. Descriptor at `GET /.well-known/mcp.json`.

## Response envelope

Every successful response:

```json
{
  "success": true,
  "data": {
    "request":         { "id": "<uuid>", "type": "phone", "timestamp": "...", "processing_time_ms": 3 },
    "insights":        { /* endpoint-specific signals */ },
    "classification":  { /* endpoint-specific buckets */ },
    "metadata":        { "cache_hit": false, "credits_used": 1, "credits_remaining": 84999, "data_sources": ["libphonenumber"] },
    "recommendations": { "primary_action": "APPROVE", "user_message": "...", "business_rules": {} },
    "risk_assessment": { "risk_level": "LOW", "fraud_score": 10, "confidence_level": 80 }
  }
}
```

Set `"bypass_cache": true` in any POST body to skip the 7-day server cache.

## Discovery surface

For agents that land on the host with no prior knowledge:

| Path | Purpose |
|---|---|
| `GET /llms.txt` | Jeremy Howard spec — curated index + "Instructions for LLM agents" |
| `GET /llms-full.txt` | Full corpus, every endpoint documented inline |
| `GET /api/v1` | Self-describing JSON manifest (machine-readable endpoint catalog) |
| `GET /openapi.json` | OpenAPI 3.1 spec |
| `GET /api/v1/openapi.json` | Same spec, served under the API base path |
| `GET /.well-known/mcp.json` | MCP server descriptor (transports, tools, auth) |
| `GET /.well-known/api-catalog` | RFC 9727 API catalog |

All discovery routes are unauthenticated.

## Web shell

A SaaS dashboard (signup/login, API-key management, lookups history) lives in
`web/` — a Vite + React app the Bun server serves from `web/dist`. In dev, run
both servers:

```bash
bun run web:install   # one time
bun run dev:all       # backend on :3000, Vite on :5173 with /web + /api proxied
```

In production, `bun run start` runs `prestart` (Vite build → `web/dist/`) and
then the Bun server, which serves the SPA alongside the API.

## MaxMind GeoLite2 (optional, for accurate IP geo)

The IP validator works without GeoLite2 — it just reports `country_code: "ZZ"`. To get real geo, download `GeoLite2-City.mmdb` from MaxMind and place at `data/GeoLite2-City.mmdb`. License caveat: GeoLite2 cannot be used in a fraud-detection product sold to third parties.

## Production checklist

Before deploying, walk through [`PRODUCTION.md`](PRODUCTION.md). Highlights:

- TLS termination required — front the bun process with Caddy / nginx
- Bind to localhost by default; configure `ALLOWED_ORIGINS` for browser CORS
- `chmod 600` the `.env` file
- Rotate API keys quarterly
- Provide a MaxMind GeoLite2-City.mmdb in production (hard fail otherwise)
- Run under a supervisor (systemd / k8s / docker) that sends SIGTERM for graceful drain

## Tests

```bash
bun run test:all          # deterministic offline backend suite — ~1653 pass, 7 skip
bun run test:coverage     # same suite + coverage report (backend)
bun run test:mutation     # StrykerJS mutation testing (~80% mutation score)
bun run test:llm          # opt-in LLM-as-judge semantic suite (needs ANTHROPIC_API_KEY)
bun run web:test          # frontend Vitest suite — 147 pass
bun run e2e               # Playwright end-to-end (signup → key → API → history)
```

**Test layers:**

| Layer | Tool | Count | Notes |
|---|---|---|---|
| Unit | Bun test | ~1400 | validators, middleware, routes, lib |
| Integration | Bun test | ~83 | cross-endpoint, cache flows, MCP HTTP |
| Property / fuzz | fast-check | ~143 | fixed seed 424242, 200 runs |
| LLM semantic | Anthropic SDK | ~30 | opt-in; requires `ANTHROPIC_API_KEY` |
| Web (React) | Vitest + jsdom | 147 | components, pages, API client |
| E2E | Playwright | smoke | signup → key → API → history |

**Running the opt-in LLM suite:**

```bash
ANTHROPIC_API_KEY=sk-ant-... bun run test:llm
```

Evaluates validator output quality, documentation accuracy, and calibration using
`claude-sonnet-4-6` as judge. Skipped automatically when `ANTHROPIC_API_KEY`
is absent.

## License

MIT.
