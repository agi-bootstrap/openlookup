# Probe a domain's DNS + HTTP infrastructure

> DNS records + HTTPS probe (status, server header, CDN hint, page title). SEO authority metrics (DA, backlinks, traffic) are always `null` — no paid integration.

**Endpoint:** `POST /api/v1/domain-seo-intelligence`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit.
**Data sources:** `dns`, `live_http_fetch`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/domain-seo-intelligence \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"domain":"example.com"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/domain-seo-intelligence", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ domain: "example.com" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/domain-seo-intelligence",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"domain": "example.com"},
)
print(r.json())
```

## Request body

Same as `/api/v1/website-contacts-scraper`.

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "domain": "example.com",
      "reachability": { "http_status": 200, "reachable": true },
      "dns": { "ns": ["ns.example.com"], "a": ["93.184.216.34"], "mx": [], "txt_count": 1, "has_spf": false },
      "infrastructure": { "server": "ECS (sec/97A6)", "cdn": null },
      "page_meta": { "title": "Example Domain" },
      "seo_authority": {
        "domain_authority": null,
        "backlinks_total": null,
        "monthly_organic_traffic": null,
        "trust_flow": null,
        "note": "Authority metrics require paid integration (Moz/Ahrefs/Majestic)"
      }
    },
    "classification": { "domain_status": "REACHABLE", "dns_health": "OK", "mail_capable": false },
    "metadata": { "credits_used": 1, "data_sources": ["dns", "live_http_fetch"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Common mistakes

- Expecting `domain_authority` or `backlinks_total`. Both require Moz / Ahrefs / Majestic — no provider is wired.
