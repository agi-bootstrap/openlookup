# Find someone's mobile number from a profile or email

> Profile URL or work/personal email -> mobile number. Stub — no B2B people database is wired.

**Endpoint:** `POST /api/v1/mobile-finder`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 0 credits on no-match (success-based; 1 credit on real match when a feed is wired).
**Data sources:** (empty until a B2B people-database is wired)

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/mobile-finder \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"work_email":"jane@example.com"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/mobile-finder", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ work_email: "jane@example.com" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/mobile-finder",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"work_email": "jane@example.com"},
)
print(r.json())
```

## Request body

At least one of `profile_url`, `work_email`, `personal_email` is required.

| Field            | Type    | Required             | Description                                  |
|------------------|---------|----------------------|----------------------------------------------|
| `profile_url`    | string  | one-of               | Professional profile URL (LinkedIn, etc.).   |
| `work_email`     | string  | one-of               | Work email.                                  |
| `personal_email` | string  | one-of               | Personal email.                              |
| `bypass_cache`   | boolean | no                   | Skip the 7-day server cache.                 |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "query": { "work_email": "jane@example.com" },
      "match": { "found": false, "mobile_number": null, "confidence": 0, "match_type": "NO_MATCH", "note": "No B2B people-database wired" }
    },
    "classification": { "finder_status": "NO_MATCH" },
    "metadata": { "credits_used": 0, "data_sources": [] },
    "recommendations": { "primary_action": "ENRICH" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Response — error (HTTP 400)

```json
{
  "success": false,
  "error": { "message": "At least one of profile_url, work_email, personal_email is required", "code": "VALIDATION_FAILED", "type": "api_error" }
}
```

## Common mistakes

- Calling with an empty body. At least one of the three identifiers is required.
