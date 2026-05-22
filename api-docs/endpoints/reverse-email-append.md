# Derive contact from email (reverse-email)

> Derive first_name + last_name from `first.last` patterns in the email's local-part. Cost 1 on derivation, 0 on no-match.

**Endpoint:** `POST /api/v1/reverse-email-append`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit on match, 0 on no-match (success-based).
**Data sources:** `email_local_part_parse`, `dns_mx`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/reverse-email-append \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"email":"john.doe@example.com"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/reverse-email-append", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email: "john.doe@example.com" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/reverse-email-append",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"email": "john.doe@example.com"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                          |
|----------------|---------|----------|------------------------------------------------------|
| `email`        | string  | yes      | Email address to derive contact info from.            |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache. Default `false`.        |

## Response — success (HTTP 200, match)

```json
{
  "success": true,
  "data": {
    "insights": {
      "contact": { "name": "John Doe", "first_name": "John", "last_name": "Doe", "emails": [{ "address": "john.doe@example.com", "type": "PRIMARY" }] },
      "derivation": { "method": "EMAIL_LOCAL_PART_PARSE", "confidence": 50 }
    },
    "classification": { "append_status": "PARTIAL_MATCH" },
    "metadata": { "credits_used": 1 },
    "recommendations": { "primary_action": "ENRICH" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Field reference

Only matches `firstname.lastname@domain` patterns where both parts are ≥2 chars. Confidence is 50 (low) because the derivation is heuristic only.

## Common mistakes

- Treating the derived name as authoritative. Many people use creative local-parts; verify with a stronger signal before storing as canonical.
