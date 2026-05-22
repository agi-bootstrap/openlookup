# Append an email to a contact record (skip-trace)

> Name + address -> email. Stub: returns no-match with cost=0 until a skip-trace data broker is wired.

**Endpoint:** `POST /api/v1/email-append`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 0 credits (success-based; would be 1 on a successful match).
**Data sources:** (empty until a data broker is wired)

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/email-append \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"first_name":"Jane","last_name":"Doe","zip":"94102"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/email-append", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ first_name: "Jane", last_name: "Doe", zip: "94102" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/email-append",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"first_name": "Jane", "last_name": "Doe", "zip": "94102"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                                              |
|----------------|---------|----------|--------------------------------------------------------------------------|
| `first_name`   | string  | yes      | Person's first name.                                                     |
| `last_name`    | string  | yes      | Person's last name.                                                      |
| `address`      | string  | no       | Street address.                                                          |
| `city`         | string  | no       | City.                                                                    |
| `state`        | string  | no       | State / region.                                                          |
| `zip`          | string  | no       | Postal code.                                                             |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache. Default `false`.                            |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "query": { "first_name": "Jane", "last_name": "Doe", "zip": "94102" },
      "match": { "found": false, "emails": [], "confidence": 0, "match_type": "NO_MATCH", "note": "No skip-trace data source wired" }
    },
    "classification": { "append_status": "NO_MATCH" },
    "metadata": { "credits_used": 0, "data_sources": [] },
    "recommendations": { "primary_action": "ENRICH" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Common mistakes

- Expecting any match. This is a stub.
