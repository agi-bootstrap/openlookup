# Append contact info to an IP (reverse-IP)

> IP geolocation + an empty contacts block. No reverse-IP data source is wired.

**Endpoint:** `POST /api/v1/reverse-ip-append`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 0 credits (success-based — charged only when contacts are found, which currently never happens).
**Data sources:** `ipaddr.js`, `maxmind_geolite2`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/reverse-ip-append \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"ip":"8.8.8.8"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/reverse-ip-append", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ ip: "8.8.8.8" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/reverse-ip-append",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"ip": "8.8.8.8"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                       |
|----------------|---------|----------|---------------------------------------------------|
| `ip`           | string  | yes      | IPv4 or IPv6 address.                              |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache. Default `false`.     |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "ip_intelligence": { "location": { "country_code": "US", "city": "Ashburn" } },
      "contacts": { "company": null, "emails": [], "phones": [], "social_profiles": [], "note": "No reverse-IP contact data source wired" }
    },
    "classification": { "append_status": "NO_CONTACTS_FOUND" },
    "metadata": { "credits_used": 0, "data_sources": ["ipaddr.js", "maxmind_geolite2"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Field reference

`classification.append_status` is currently always `NO_CONTACTS_FOUND` (no data feed). When a real reverse-IP provider (Clearbit Reveal, KickFire, etc.) is wired, this will become `MATCH`, `PARTIAL_MATCH`, or `NO_MATCH`.

## Common mistakes

- Treating an empty `contacts.emails` array as "no one is at this IP". The note field tells you the honest answer: no feed is wired.
