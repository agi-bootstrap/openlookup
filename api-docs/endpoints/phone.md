# Validate a phone number

> Parse a phone number with libphonenumber-js. Return validity, country, line type (mobile / landline / VoIP / toll-free / premium-rate), E.164 form, and risk scoring.

**Endpoint:** `POST /api/v1/phone`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit on success, 0 on cache hit.
**Data sources:** `libphonenumber`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/phone \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/phone", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ phone_number: "+14155552671" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/phone",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"phone_number": "+14155552671"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                                              |
|----------------|---------|----------|--------------------------------------------------------------------------|
| `phone_number` | string  | yes      | Phone number in E.164 (`+14155552671`) or local format (`415-555-2671`). |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache and force a fresh lookup. Default `false`.   |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "request": {
      "id": "00000000-0000-0000-0000-000000000000",
      "type": "phone",
      "input": { "phone_number": "+14155552671" },
      "timestamp": "2026-05-21T18:00:00.000Z",
      "processing_time_ms": 3
    },
    "insights": {
      "routing": { "lrn": "4155552671", "is_ported": false },
      "location": { "country": "US", "timezone": null },
      "raw_api_fields": { "country": "US", "e164": "+14155552671" }
    },
    "classification": {
      "line_type": "MOBILE",
      "carrier_type": "MOBILE_CARRIER",
      "number_status": "ACTIVE"
    },
    "metadata": {
      "cache_hit": false,
      "api_version": "1.0",
      "schema_version": "1.0",
      "credits_used": 1,
      "credits_remaining": 84999,
      "data_sources": ["libphonenumber"]
    },
    "recommendations": {
      "primary_action": "APPROVE",
      "user_message": "Phone number is valid.",
      "business_rules": { "sms_allowed": true, "voice_allowed": true }
    },
    "risk_assessment": {
      "risk_level": "LOW",
      "fraud_score": 10,
      "risk_factors": [],
      "confidence_level": 80
    }
  }
}
```

## Response — error (HTTP 400)

```json
{
  "success": false,
  "error": {
    "message": "Phone number format is invalid",
    "code": "VALIDATION_FAILED",
    "type": "api_error"
  }
}
```

## Field reference

`classification.line_type` is one of `MOBILE`, `LANDLINE`, `TOLL_FREE`, `VOIP`, `PREMIUM_RATE`, `SHARED_COST`, `PAGER`, `PERSONAL_NUMBER`, `UAN`, `VOICEMAIL`, `UNKNOWN`.

`insights.location.country` is an ISO 3166-1 alpha-2 country code.

`metadata.data_sources` lists every signal source consulted. When this contains `heuristic-only`, the result is best-effort, not authoritative — surface that to your end user.

## Common mistakes

- Sending the field name `phone` instead of `phone_number`. The wire contract uses `phone_number`.
- Treating an HTTP 200 with `risk_level: HIGH` as a hard reject. Read `recommendations.primary_action` for the resolved decision (`APPROVE` / `REVIEW` / `BLOCK`).
- Retrying an HTTP 400 with the same input. 400 means format-invalid; retry will return 400 again.
