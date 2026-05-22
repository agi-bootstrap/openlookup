# Predict a work email from name + company domain

> Try common patterns (first.last, firstlast, f.last) and verify the domain has MX records. Returns a primary prediction + alternates.

**Endpoint:** `POST /api/v1/email-enrichment`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit on prediction, 0 if domain has no MX (success-based).
**Data sources:** `dns_mx`, `email_pattern_predictor`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/email-enrichment \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"first_name":"Jane","last_name":"Doe","company_domain":"example.com"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/email-enrichment", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ first_name: "Jane", last_name: "Doe", company_domain: "example.com" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/email-enrichment",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"first_name": "Jane", "last_name": "Doe", "company_domain": "example.com"},
)
print(r.json())
```

## Request body

| Field            | Type    | Required | Description                                                  |
|------------------|---------|----------|--------------------------------------------------------------|
| `first_name`     | string  | yes      | Person's first name.                                         |
| `last_name`      | string  | yes      | Person's last name.                                          |
| `company_domain` | string  | yes      | Bare company domain (e.g. `acme.com`).                       |
| `bypass_cache`   | boolean | no       | Skip the 7-day server cache.                                 |

## Response — success (HTTP 200, prediction)

```json
{
  "success": true,
  "data": {
    "insights": {
      "match": {
        "found": true,
        "email": "jane.doe@example.com",
        "confidence": 40,
        "match_type": "PATTERN_PREDICTED",
        "alternates": ["janedoe@example.com", "jdoe@example.com", "janed@example.com", "jane_doe@example.com"],
        "note": "Predicted from common email-pattern; mailbox existence not verified"
      },
      "domain_info": { "domain": "example.com", "mx_records_present": true }
    },
    "classification": { "enrichment_status": "PREDICTED", "confidence_tier": "MEDIUM" },
    "metadata": { "credits_used": 1, "data_sources": ["dns_mx", "email_pattern_predictor"] },
    "recommendations": { "primary_action": "ENRICH" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Common mistakes

- Treating the prediction as a verified mailbox. The note explicitly says it isn't. Pipe through `/api/v1/email` to confirm deliverability.
