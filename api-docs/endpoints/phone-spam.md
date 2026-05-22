# Score a phone number for spam risk

> Heuristic-only spam-risk score using digit-entropy + line-type signals. NOT a community-report lookup.

**Endpoint:** `POST /api/v1/phone-spam`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 1 credit.
**Data sources:** `libphonenumber`, `heuristic-only`.

## Quickstart

```bash
curl -X POST http://localhost:3000/api/v1/phone-spam \
  -H "Authorization: Bearer $LOOKUP_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"phone_number":"+18005551234"}'
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/phone-spam", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${process.env.LOOKUP_API_KEY}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ phone_number: "+18005551234" }),
});
console.log(await res.json());
```

```python
import os, requests
r = requests.post(
    "http://localhost:3000/api/v1/phone-spam",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
    json={"phone_number": "+18005551234"},
)
print(r.json())
```

## Request body

Same as `/api/v1/phone`: `phone_number` (required), `bypass_cache` (optional).

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "insights": {
      "spam_intelligence": { "spam_score": 20, "spam_likelihood": "MEDIUM", "indicators": ["TOLL_FREE"] },
      "pattern_analysis": { "digit_entropy": 2.6, "sequential_pattern": false }
    },
    "classification": { "spam_category": "SUSPICIOUS", "block_recommended": false },
    "metadata": { "credits_used": 1, "data_sources": ["libphonenumber", "heuristic-only"] },
    "recommendations": { "primary_action": "REVIEW" },
    "risk_assessment": { "risk_level": "MEDIUM", "fraud_score": 20 }
  }
}
```

## Field reference

`insights.spam_intelligence.indicators` may contain: `INVALID_FORMAT`, `TOLL_FREE`, `PREMIUM_RATE`, `SHARED_COST_OR_PERSONAL`, `VOIP`, `LOW_DIGIT_ENTROPY`, `SEQUENTIAL_DIGITS`.
`risk_level` mapping: score ≥70 → `CRITICAL`, ≥40 → `HIGH`, ≥20 → `MEDIUM`, else `LOW`.

## Common mistakes

- Treating this as a community-report lookup. `data_sources` includes `heuristic-only` for a reason — there is no spam-report database wired. For a real signal, wire a community feed (e.g. YouMail, Hiya) and add it to the validator.
