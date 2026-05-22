# Reverse phone lookup (phone -> contact)

> Phone metadata + an empty contact block. Stub — no CNAM / people-search feed is wired. Cost 0.

**Endpoint:** `POST /api/v1/reverse-phone-lookup`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 0 credits (success-based).
**Data sources:** `libphonenumber`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/reverse-phone-lookup \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/reverse-phone-lookup", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ phone_number: "+14155552671" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/reverse-phone-lookup",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"phone_number": "+14155552671"},
)
print(r.json())
```

## Request body

Same as `/api/v1/phone`.

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "contact": { "name": null, "first_name": null, "last_name": null, "addresses": [], "emails": [] },
      "phone_metadata": { "valid_format": true, "line_type": "MOBILE", "country": "US", "e164": "+14155552671" },
      "match": { "found": false, "match_confidence": 0, "match_type": "NO_MATCH", "note": "No reverse-phone data source wired" }
    },
    "classification": { "lookup_status": "NO_DATA" },
    "metadata": { "credits_used": 0, "data_sources": ["libphonenumber"] },
    "recommendations": { "primary_action": "ENRICH" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Common mistakes

- Expecting a contact match for any input. Until a paid CNAM / people-search feed is wired, every call returns `match.found: false` with cost=0.
