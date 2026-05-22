# Test Findings

Bugs and behavioral issues surfaced by the comprehensive test suite. Each entry
records the symptom, the exposing test, the root cause, the fix, and the commits.
New findings are appended below.

---

## Finding 1 — `phone-spam`: voice allowed for unparseable numbers

- **Component:** `src/validators/phone-spam.ts` — `detectSpamHeuristics()`
- **Severity:** Medium (incorrect business rule emitted to API callers)
- **Status:** Fixed

### Symptom

`detectSpamHeuristics("not-a-number")` (an unparseable input) returned
`recommendations.business_rules.voice_allowed: true`. An invalid number has no
dialable format, so callers acting on this rule could attempt a voice call to a
number that cannot be reached.

### Exposing test

`tests/validators/phone-spam.test.ts` →
`detectSpamHeuristics — invalid format > denies voice for an unparseable number`

The test asserts `voice_allowed` is `false` for `"not-a-number"`. It was
committed first in a failing (red) state to confirm it genuinely exercised the
bug before the fix landed.

### Root cause

`voice_allowed` was derived solely from the spam score:

```ts
voice_allowed: score < 70,
```

An invalid number scores `60` (the `INVALID_FORMAT` heuristic, `+60`). Since
`60 < 70`, the rule evaluated to `true`. The score-only condition never
consulted whether the number was a valid, parseable phone number — unlike the
`hlr` and `nt` validators, which gate `voice_allowed` on the `valid` flag.

### Fix

AND the score condition with the `valid` flag so an invalid number always
denies voice:

```ts
voice_allowed: valid && score < 70,
```

`sms_allowed` was already effectively safe for invalid input (an invalid number
scores 60, and `sms_allowed: score < 50` is therefore `false`), so only
`voice_allowed` needed the change.

### Commits

- Red (failing test): `99f3c85` — `test: voice_allowed must be false for unparseable numbers`
- Green (source fix): `63e9b83` — `fix(phone-spam): deny voice for unparseable numbers`

---

## Finding 2 — `website-contacts-scraper`: social URLs in `href` attributes silently dropped

- **Component:** `src/validators/website-contacts-scraper.ts` — `websiteContactsScraper()`
- **Severity:** High (the validator's core "social profiles" output was empty
  for the normal real-world page shape)
- **Status:** Fixed

### Symptom

A page that links its social profiles the standard way —
`<a href="https://twitter.com/acmecorp">Follow us on Twitter</a>` — returned
`insights.contacts.social_profiles: []`. Because no social profiles were found,
`matched` could be `false`, which in turn flipped `recommendations.primary_action`
to `RETRY` and `credits_cost` to `0` instead of `APPROVE` / `1`. Social-link
extraction only worked if the URL happened to appear as visible page text — an
uncommon case. For a validator whose advertised purpose is extracting contacts
(emails / phones / **social profiles**), the social half was effectively broken.

### Exposing test

`tests/validators/website-contacts-scraper.test.ts` →
`websiteContactsScraper — social URLs in <a href> attributes are extracted`

The describe block fetches HTML where the Twitter / LinkedIn / GitHub URLs
appear **only** inside `href` attributes (link text is plain words) and asserts
each URL is extracted into `contacts.social_profiles`, plus the
`APPROVE` / `credits_cost: 1` knock-on effects. It was committed first in a
failing (red) state — all 5 assertions failed — to confirm it genuinely
exercised the bug before the fix landed.

### Root cause

`websiteContactsScraper` ran the `SOCIAL_PATTERNS` regexes against the `content`
field returned by `websiteScraper()`. That field is tag-stripped Markdown
produced by `htmlToMarkdown()`, whose `stripTags()` step deletes every HTML tag
— including `<a href="…">` — so the `href` URLs never reached the regexes. The
regexes match full `https://twitter.com/…` URLs, which exist in the raw HTML
but not in the stripped text.

A second, latent issue lived in the same loop: the page-failure guard tested
`insights.scrape_status`, but `websiteScraper` puts `scrape_status` in
`classification`, not `insights` — so that operand was always `undefined`
(dead code). It was harmless only because `|| insights.error` independently
caught every failure.

### Fix

Scoped to social-URL extraction: added a best-effort `fetchRawHtml()` helper
(its own `AbortController` timeout; returns `""` on any failure) and ran the
social-URL regexes against the raw HTML, falling back to the Markdown `content`
when the raw fetch fails. Email and phone extraction are unchanged — they still
read the Markdown `content`. The dead `insights.scrape_status` operand was
corrected to `classification.scrape_status` in the same commit; this changes no
behavior (verified by the all-fetch-fail and HTTP-403 tests, which stayed
green).

### Commits

- Red (failing test): `7ee774f` — `test: social URLs in href attributes must be extracted`
- Green (source fix): `5bb710f` — `fix(website-contacts-scraper): extract social URLs from href attributes`

---

## Observations (ambiguous — needs product decision)

Behaviors that look inconsistent but are NOT confirmed bugs. They are pinned by
characterization / spec tests at their current values and recorded here so a
product owner can decide whether they are intentional. No source change made.

### Observation 1 — `email-rich`: `allow_marketing` is not gated on `!free`

- **Component:** `src/validators/email-rich.ts` — `validateEmailRich()`,
  `recommendations.business_rules.allow_marketing`
- **Status:** Left as-is — pending a product decision

`allow_marketing` is computed as `validForUse && !roleBased`. Several sibling
fields in the same function — `intelligence.b2b_indicator`,
`intelligence.lead_score`, `quality.professional_format`, and
`classification.engagement_potential` — additionally gate on `!free`, excluding
free/consumer providers (gmail.com, yahoo.com, …). `allow_marketing` does not.

As a result, a valid free-provider address (e.g. `user@gmail.com`) returns
`allow_marketing: true` while returning `b2b_indicator: false` and
`lead_score: 0`. The inconsistency is real, but it is plausibly intentional:
marketing to free/consumer email is a normal, expected practice, whereas B2B
lead-scoring signals legitimately should exclude consumer mailboxes. This is
unlike Finding 1, where the behavior was unambiguously wrong.

Pinned by `tests/validators/email-rich.test.ts` →
`validateEmailRich — free provider (gmail.com), MX present > allow_marketing is
true for valid free-provider address (DOCUMENTED OBSERVATION)`, which asserts
the current `true` value and carries a comment flagging the ambiguity.

No fix applied. If the product intent is that marketing should also exclude free
providers, change the source to `validForUse && !roleBased && !free` and update
that test.

---

### Observation 2 — `runHandler`: `credits_used` reports cost even when no deduction occurred (no-org key)

- **Component:** `src/lib/handler.ts` — `runHandler()`, `buildEnvelope` call at line ~187
- **Status:** Left as-is — intentional back-compat design

When a key has no org linked (`getOrgForKey` returns `null`), the handler skips
the credit deduction block (`if (org && cost > 0)`) but still passes `credits_used:
cost` (default 1) into `buildEnvelope`. The response therefore reports
`credits_used: 1` and `credits_remaining: 0` even though no credits were actually
deducted from any ledger.

The handler comment at line 152-153 documents this as intentional back-compat:
"skip if no org — gives back-compat with legacy paths that don't have credit
gating; the new /api/v1 routes will always have org". The mismatch between
reported and actually-charged values is real, but it only affects legacy
no-org keys that the production `api/v1` routes are documented to not produce.

Pinned by `tests/lib/handler.test.ts` →
`runHandler — no org for key > succeeds even without an org: credits_remaining=0, no deduction attempted`,
which verifies `credits_remaining: 0` and that the response is HTTP 200 without
asserting the `credits_used` field (whose value is acknowledged to be misleading
for the no-org case).

No fix applied. If the product intent is that no-org requests should also report
`credits_used: 0`, change `credits_used: cost` to `credits_used: org ? cost : 0`
in `handler.ts` and update the characterization test.
