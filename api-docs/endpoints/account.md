# Look up account + credit balance

> Return the organization name, plan, included credits, and remaining credits for the calling API key.

**Endpoint:** `GET /api/v1/account`
**Auth:** `Authorization: Bearer $LOOKUP_API_KEY`
**Cost:** 0 credits.
**Data sources:** `credits_ledger`.

## Quickstart

```bash
curl http://localhost:3000/api/v1/account \
  -H "Authorization: Bearer $LOOKUP_API_KEY"
```

```javascript
const res = await fetch("http://localhost:3000/api/v1/account", {
  headers: { Authorization: `Bearer ${process.env.LOOKUP_API_KEY}` },
});
console.log(await res.json());
```

```python
import os, requests
r = requests.get(
    "http://localhost:3000/api/v1/account",
    headers={"Authorization": f"Bearer {os.environ['LOOKUP_API_KEY']}"},
)
print(r.json())
```

## Response — success (HTTP 200)

```json
{
  "success": true,
  "data": {
    "organization": { "id": "org_abc123", "name": null, "plan": "growth" },
    "subscription": {
      "status": "active",
      "credits_included": 85000,
      "credits_remaining": 84999,
      "cycle_anchor": "2026-05-21T18:00:00.000Z",
      "plan_credit_limit": 85000
    },
    "api_keys": { "active_count": 1 }
  }
}
```

## Field reference

`organization.plan` is one of `trial`, `starter`, `growth`, `professional`, `enterprise`.
Plan defaults: `trial=100`, `starter=20,000`, `growth=85,000`, `professional=250,000`, `enterprise=1,000,000`.
`subscription.status` is `trialing` (no linked org) or `active` (linked org). The values `past_due` and `cancelled` are reserved for future billing-cycle states and are not currently emitted by the API.

## Common mistakes

- Calling this on every request to read credits remaining. Read `data.metadata.credits_remaining` from any other endpoint instead — it's already in the response.
