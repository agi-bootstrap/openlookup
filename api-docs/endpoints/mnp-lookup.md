# Check phone number portability (MNP)

> Mobile number portability metadata. `porting_status` is always UNKNOWN — no carrier porting database is wired.

**Endpoint:** `POST /api/v1/mnp-lookup`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit.
**Data sources:** `libphonenumber`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/mnp-lookup \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/mnp-lookup", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ phone_number: "+14155552671" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/mnp-lookup",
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
      "portability": { "is_ported": null, "porting_status": "UNKNOWN", "original_carrier": null, "current_carrier": null },
      "number_info": { "country": "US", "line_type": "MOBILE", "e164": "+14155552671" }
    },
    "classification": { "portability_status": "UNKNOWN", "port_history": "UNAVAILABLE" },
    "metadata": { "credits_used": 1, "data_sources": ["libphonenumber"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Field reference

Every field under `insights.portability` is `null` / `UNKNOWN` until a carrier feed is wired. The endpoint still returns country + line_type + E.164 form so callers get something useful.

## Common mistakes

- Treating `portability_status: UNKNOWN` as `NOT_PORTED`. The honest answer is "we did not check".
