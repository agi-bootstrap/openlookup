# Scrape a URL to Markdown

> Fetch a URL over HTTPS, strip scripts/styles, return normalized Markdown + meta + headings. No JS rendering.

**Endpoint:** `POST /api/v1/website-scraper`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit on success, 0 on fetch failure.
**Data sources:** `live_http_fetch`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/website-scraper \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://example.com"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/website-scraper", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ url: "https://example.com" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/website-scraper",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"url": "https://example.com"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                       |
|----------------|---------|----------|---------------------------------------------------|
| `url`          | string  | yes      | Absolute URL (`http://` or `https://`). Max 2048. |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache. Default `false`.     |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "url": "https://example.com",
      "final_url": "https://example.com/",
      "status_code": 200,
      "title": "Example Domain",
      "meta": { "description": null, "og_title": null, "canonical": null },
      "headings": [{ "level": 1, "text": "Example Domain" }],
      "content": "# Example Domain\n\nThis domain is for use in illustrative examples in documents...",
      "content_truncated": false,
      "word_count": 30
    },
    "classification": { "content_type": "text/html; charset=UTF-8", "scrape_status": "OK" },
    "metadata": { "credits_used": 1, "data_sources": ["live_http_fetch"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Limits

- 10-second fetch timeout.
- 2 MB HTML cap (truncates beyond).
- 50,000-char content cap (sets `content_truncated: true`).
- Follows up to 3 redirects.
- No JavaScript rendering.

## Common mistakes

- Scraping a single-page-app (React, Vue, Svelte, Next.js client-rendered) and expecting the rendered DOM. The scraper returns the initial HTML response only. For SPAs, wire a headless-browser provider.
- Expecting login-walled content. The scraper does not maintain cookies/sessions.
