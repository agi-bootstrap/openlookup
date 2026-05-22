# Check phone reachability (HLR-style, format-only)

> Format-only HLR-style reachability check. `verification_method` is always `format-only` — no carrier SS7/HLR API is wired.

**Endpoint:** `POST /api/v1/hlr-lookup`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit.
**Data sources:** `libphonenumber`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/hlr-lookup \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/hlr-lookup", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ phone_number: "+14155552671" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/hlr-lookup",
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
      "connectivity": { "msisdn": "+14155552671", "is_reachable": true, "reason": "Format valid; live HLR not consulted", "verification_method": "format-only" },
      "network": { "mcc": null, "mnc": null, "country": "US", "roaming": false },
      "carrier": { "name": null, "type": "MOBILE" }
    },
    "classification": { "connection_status": "ACTIVE", "mobile_subscriber": true, "international_format_valid": true },
    "metadata": { "credits_used": 1, "data_sources": ["libphonenumber"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Field reference

`is_reachable: true` means the number passes libphonenumber validation AND is a mobile line. It does NOT mean the phone is currently powered on / on a network — that requires a real HLR lookup via a carrier API.
`mcc` / `mnc` are always `null` until a real carrier feed is wired.

## Common mistakes

- Using this for delivery-rate optimization on bulk SMS without realizing `is_reachable` is format-only. A real HLR would tell you the device is currently registered on a network; this endpoint does not.
