# Scrub a phone for DNC / TCPA compliance

> Combined format + spam scrub. Reports TCPA-eligibility. `dnc_status` is always UNKNOWN — no FCC DNC feed is wired.

**Endpoint:** `POST /api/v1/phone-scrub`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit.
**Data sources:** `libphonenumber`, `heuristic-spam`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/phone-scrub \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+14155552671"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/phone-scrub", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`, "Content-Type": "application/json" },
  body: JSON.stringify({ phone_number: "+14155552671" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/phone-scrub",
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
      "scrub_result": { "valid_format": true, "line_type": "MOBILE", "country": "US", "dnc_listed": null, "dnc_status": "UNKNOWN", "tcpa_safe_to_call": true },
      "compliance": { "tcpa_eligible": true, "notes": ["DNC registry not consulted", "Litigator list not consulted"] }
    },
    "classification": { "scrub_status": "SCRUBBED", "action": "CALLABLE" },
    "metadata": { "credits_used": 1, "data_sources": ["libphonenumber", "heuristic-spam"] },
    "recommendations": { "primary_action": "APPROVE" },
    "risk_assessment": { "risk_level": "LOW" }
  }
}
```

## Field reference

`scrub_result.dnc_status` is always `UNKNOWN` until a real FCC / CTIA DNC feed is wired into the validator — this is intentional, see `insights.compliance.notes`.
`classification.action` is `CALLABLE` when `tcpa_safe_to_call: true`, otherwise `DO_NOT_CALL`.

## Common mistakes

- Treating `dnc_listed: null` as "not on the DNC list". The honest answer is "we did not check". For production TCPA compliance, you MUST wire a real DNC source — relying on this endpoint as currently shipped is a TCPA-violation risk.
