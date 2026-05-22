# Classify a search query's intent

> Heuristic intent classifier (INFORMATIONAL / TRANSACTIONAL / LOCAL / NAVIGATIONAL / COMMERCIAL_INVESTIGATION). SERP arrays empty — no SERP provider wired.

**Endpoint:** `POST /api/v1/search-intent-lookup`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 0 credits (success-based; no real results = no charge).
**Data sources:** (empty until SerpAPI / DataForSEO is wired)

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/search-intent-lookup \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"query":"best phone validation API"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/search-intent-lookup", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query: "best phone validation API" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/search-intent-lookup",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"query": "best phone validation API"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                       |
|----------------|---------|----------|---------------------------------------------------|
| `query`        | string  | yes      | Search query.                                      |
| `location`     | string  | no       | Geographic hint.                                   |
| `num_results`  | integer | no       | Target number of results (1-50).                   |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache.                       |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "query": "best phone validation API",
      "organic_results": [],
      "knowledge_graph": null,
      "people_also_ask": [],
      "related_searches": [],
      "note": "No SERP provider wired"
    },
    "classification": { "serp_status": "NO_DATA", "search_intent": "COMMERCIAL_INVESTIGATION" },
    "metadata": { "credits_used": 0, "data_sources": [] },
    "recommendations": { "primary_action": "ENRICH" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Field reference

`classification.search_intent` is one of `INFORMATIONAL`, `TRANSACTIONAL`, `LOCAL`, `NAVIGATIONAL`, `COMMERCIAL_INVESTIGATION`, `UNKNOWN`. Classification rules:

- starts with `how to`, `what is`, `why`, `when`, `where` -> `INFORMATIONAL`
- contains `buy`, `price`, `cheap`, `deal`, `discount`, `shop` -> `TRANSACTIONAL`
- contains `near me`, `directions`, `location`, `address`, `hours` -> `LOCAL`
- contains `login`, `sign in`, `website`, `official` -> `NAVIGATIONAL`
- contains `vs`, `compare`, `best`, `review`, `alternative` -> `COMMERCIAL_INVESTIGATION`

## Common mistakes

- Expecting populated `organic_results`. Wire SerpAPI / DataForSEO into the validator first.
