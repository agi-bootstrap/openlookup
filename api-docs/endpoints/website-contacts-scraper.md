# Extract contacts from a domain

> Fetch `/`, `/contact`, `/about` and regex-extract emails, phones, and social URLs.

**Endpoint:** `POST /api/v1/website-contacts-scraper`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit on match, 0 on no-match (success-based).
**Data sources:** `live_http_fetch`, `regex_extraction`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/website-contacts-scraper \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"domain":"example.com"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/website-contacts-scraper", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ domain: "example.com" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/website-contacts-scraper",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"domain": "example.com"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                |
|----------------|---------|----------|--------------------------------------------|
| `domain`       | string  | yes      | Bare domain name. No scheme, no path.      |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache.               |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "domain": "example.com",
      "pages_fetched": 3,
      "pages_successful": 1,
      "contacts": {
        "emails": ["contact@example.com"],
        "phones": ["+1-555-555-5555"],
        "social_profiles": [{ "platform": "twitter", "url": "https://twitter.com/example" }]
      }
    },
    "classification": { "scrape_status": "OK", "contact_density": "LOW" },
    "metadata": { "credits_used": 1, "data_sources": ["live_http_fetch", "regex_extraction"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Common mistakes

- Including the scheme in `domain` (e.g. `https://example.com`). Submit the bare domain.
- Expecting LinkedIn personal profiles in `social_profiles`. The regex picks up company pages and personal pages indiscriminately; filter downstream.
