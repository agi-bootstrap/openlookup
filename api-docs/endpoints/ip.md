# Look up an IP address

> Geolocate an IPv4 or IPv6 address. Identify private / loopback / link-local ranges. Return country, city, and risk scoring.

**Endpoint:** `POST /api/v1/ip`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit on success, 0 on cache hit.
**Data sources:** `ipaddr.js`, `maxmind_geolite2` (when DB available).

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/ip \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"ip":"8.8.8.8"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/ip", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ ip: "8.8.8.8" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/ip",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"ip": "8.8.8.8"},
)
print(r.json())
```

## Request body

| Field          | Type    | Required | Description                                       |
|----------------|---------|----------|---------------------------------------------------|
| `ip`           | string  | yes      | IPv4 (`8.8.8.8`) or IPv6 (`2001:4860:4860::8888`). |
| `bypass_cache` | boolean | no       | Skip the 7-day server cache. Default `false`.     |

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "location": { "country_code": "US", "country": "United States", "city": "Ashburn", "latitude": 39.03, "longitude": -77.5 },
      "security": { "spam_source": false, "attack_source": false, "reputation_score": 80 }
    },
    "classification": { "service_type": "RESIDENTIAL_OR_BUSINESS", "connection_type": "BROADBAND" },
    "metadata": { "credits_used": 1, "data_sources": ["ipaddr.js", "maxmind_geolite2"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW", "fraud_score": 20 }
  }
}
```

## Response — error (HTTP 400)

```json
{
  "success": false,
  "error": { "message": "Invalid IP address format", "code": "VALIDATION_FAILED", "type": "api_error" }
}
```

## Field reference

`classification.service_type` is `PRIVATE_NETWORK` (RFC 1918 / loopback / link-local), `RESIDENTIAL_OR_BUSINESS` (public IPs), or `UNKNOWN` (invalid input). The values `DATACENTER` and `MOBILE` are reserved for future connection-type-detection work and are not currently emitted.
Private/loopback/link-local IPs (RFC 1918, AWS IMDS 169.254.x.x, ::1, fc00::/7) return `service_type: PRIVATE_NETWORK` with `country_code: "XX"`.
When MaxMind GeoLite2 is not installed, `country_code` defaults to `"ZZ"` and confidence drops to 50.

## Common mistakes

- Blocking on `service_type: PRIVATE_NETWORK`. Corporate / VPN users legitimately appear from RFC-1918 ranges; review-don't-block is the safer default.
- Assuming `country_code: "ZZ"` means the IP is in Zimbabwe. `ZZ` is the sentinel for "GeoLite2 not available". Install GeoLite2 or wire a paid IP-intel provider for production.
