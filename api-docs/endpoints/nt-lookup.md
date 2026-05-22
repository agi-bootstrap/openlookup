# Classify a phone number's line type (NT)

> Number-type classification (mobile / landline / VoIP / toll-free / premium-rate). Backed entirely by libphonenumber.

**Endpoint:** `POST /api/v1/nt-lookup`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit.
**Data sources:** `libphonenumber`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/nt-lookup \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/nt-lookup", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ phone_number: "+14155552671" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/nt-lookup",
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
      "number_type": { "type": "MOBILE", "is_mobile": true, "is_landline": false, "is_voip": false, "is_toll_free": false, "is_premium": false },
      "validation": { "valid_format": true, "possible": true, "country": "US", "e164": "+14155552671" }
    },
    "classification": { "line_type": "MOBILE", "number_format": "E.164_VALID" },
    "metadata": { "credits_used": 1, "data_sources": ["libphonenumber"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Field reference

`insights.number_type.type` is one of `MOBILE`, `LANDLINE`, `MOBILE_OR_LANDLINE`, `TOLL_FREE`, `VOIP`, `PREMIUM_RATE`, `SHARED_COST`, `PAGER`, `PERSONAL_NUMBER`, `UAN`, `VOICEMAIL`, `UNKNOWN`.

## Common mistakes

- Conflating `MOBILE_OR_LANDLINE` with `MOBILE`. In some countries (e.g. China, India) libphonenumber cannot disambiguate based on the prefix alone. Treat `MOBILE_OR_LANDLINE` as "ambiguous" if SMS-eligibility matters.
