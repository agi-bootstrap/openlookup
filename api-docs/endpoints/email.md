# Verify an email address

> Check syntax + DNS MX + disposable-domain list + role-based-local-part. Returns deliverability assessment and provider type.

**Endpoint:** `POST /api/v1/email`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit on success, 0 on cache hit.
**Data sources:** `email_syntax`, `dns_mx`, `disposable_domains`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/email \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@example.com"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/email", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ email: "alice@example.com" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/email",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"email": "alice@example.com"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                            |
|----------------|---------|----------|--------------------------------------------------------|
| `email`        | string  | yes      | Email address to validate.                              |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache. Default `false`.          |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "quality": { "syntax_valid": true, "professional_format": true },
      "deliverability": { "score": 100, "factors": { "mx_records": true, "smtp_valid": true } }
    },
    "classification": {
      "email_type": "INDIVIDUAL",
      "provider_type": "BUSINESS",
      "deliverability_status": "DELIVERABLE"
    },
    "metadata": { "credits_used": 1, "data_sources": ["email_syntax", "dns_mx", "disposable_domains"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW", "fraud_score": 0 }
  }
}
```

## Response — error (HTTP 400)

```json
{
  "success": false,
  "error": { "message": "Invalid email format", "code": "VALIDATION_FAILED", "type": "api_error" }
}
```

## Field reference

`classification.provider_type` is one of `FREE`, `BUSINESS`, `DISPOSABLE`, `UNKNOWN`.
`classification.email_type` is `INDIVIDUAL` or `ROLE_BASED` (e.g. `admin@`, `support@`).
`classification.deliverability_status` is `DELIVERABLE`, `RISKY`, or `UNDELIVERABLE`.

## Common mistakes

- Treating syntactically valid + MX-present as "guaranteed deliverable". OpenLookup does not perform SMTP probing — `smtp_valid` here reflects MX presence, not mailbox existence. Use a paid SMTP-probing provider for that confirmation.
- Hard-rejecting `provider_type: FREE` emails. Gmail/Outlook/iCloud users are legitimate customers; only block `DISPOSABLE`.
