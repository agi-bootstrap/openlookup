# Test Findings

**4 confirmed findings (all fixed). 2 observations (product decisions pending).**

- Finding 1: `phone-spam` — `voice_allowed: true` for unparseable numbers (fixed)
- Finding 2: `website-contacts-scraper` — social URLs in `href` attributes silently dropped (fixed)
- Finding 3: `runHandler` — `credits_used` overcounts when no org is linked to key (fixed)
- Finding 4: `result-cache` — `Object.prototype` key names crash the LRU bucket lookup (fixed)
- Observation 1: `email-rich` — `allow_marketing` is not gated on `!free` (pending product decision)
- Observation 2: `StdioServerTransport` — malformed JSON lines are silently discarded (SDK behaviour, no fix)

Bugs and behavioral issues surfaced by the comprehensive test suite. Each finding records the
symptom, the exposing test, the root cause, the fix, and the commits.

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

## Finding 3 — `runHandler`: `credits_used` overcounts when no credits were deducted

- **Component:** `src/lib/handler.ts` — `runHandler()`, the `buildEnvelope`
  metadata block
- **Severity:** Medium (factually wrong billing field — a reconciliation
  consumer reading `credits_used` would overcount)
- **Status:** Fixed

### Symptom

For a request authenticated with an API key that has **no linked org**,
`runHandler` returned `metadata.credits_used: 1` even though zero credits were
deducted — the key has no ledger, so no deduction can occur. `credits_used` is a
past-tense field reporting what was *actually* charged; a downstream
billing-reconciliation consumer summing `credits_used` across responses would
overcount every no-org request by the nominal cost.

### Exposing test

`tests/lib/handler.test.ts` →
`runHandler — no org for key > succeeds even without an org: credits_remaining=0, no deduction attempted`

The test inserts a bare `api_keys` row with no `keys_orgs` linkage and asserts
`metadata.credits_used` is `0`. It was committed first in a failing (red) state
— it reported `1` against the unfixed handler — to confirm it genuinely
exercised the bug before the fix landed.

### Root cause

The handler computed `const cost = result.credits_cost ?? spec.defaultCost ?? 1`
and then passed `credits_used: cost` into `buildEnvelope` unconditionally. The
deduction itself was correctly guarded by `if (org && cost > 0)`, so a no-org
key skipped the deduction — but the reported `credits_used` was the nominal
`cost`, not the amount actually charged. Reported and charged values diverged
whenever the deduction block was skipped.

### Fix

Introduced a separate `creditsUsed` accumulator that starts at `0` and is set to
`cost` only inside the successful `if (org && cost > 0)` deduction block. The
envelope metadata now emits `creditsUsed` instead of `cost`. org-linked keys are
unchanged (deduction succeeds → `creditsUsed = cost`); `credits_cost: 0`
validators were already reported as `0` (the `cost > 0` guard skips the block);
only the no-org path changes, from `1` to the correct `0`. Verified by the
`/api/v1` route + integration suites, which stayed green.

### Commits

- Red (failing test): `9de8a46` — `test: credits_used must be 0 when no credits are deducted`
- Green (source fix): `676b908` — `fix(handler): report credits_used 0 when no credits were deducted`

---

## Finding 4 — `result-cache`: prototype property names shadow LRU cache buckets

- **Component:** `src/lib/result-cache.ts` — `const caches` declaration
- **Severity:** High (runtime crash: `caches["constructor"].get is not a function`)
- **Status:** Fixed

### Symptom

Calling `getCached("constructor", anyInput)` or `setCached("constructor", anyInput, entry)` crashes at runtime with:

```
TypeError: bucketFor(endpoint).get is not a function
```

Similarly for any other JavaScript `Object.prototype` property name:
`"__proto__"`, `"toString"`, `"valueOf"`, `"hasOwnProperty"`, etc.

In practice this only fires if a validator's `endpoint` name collides with a
prototype key (none of the current named endpoints do), but it is a latent crash
risk for future endpoints, third-party integrations, or tooling that iterates
`caches` expecting only own-property keys.

### Exposing test / counterexample

Originally surfaced by `tests/property/cache-credits.property.test.ts` — property
`"different endpoints do not share cache buckets"`, fast-check seed 424242.

Fast-check shrunk the failing case to:

```
Counterexample: [" ", "constructor", " "]
```

Meaning: ep1 = `" "`, ep2 = `"constructor"`, input = `" "`.

### Permanent regression guard

The property-test arbitrary `arbEndpointName` deliberately EXCLUDES prototype
property names (to keep the property's other assertions noise-free), so the
property suite no longer fails if the fix is reverted. The fix is therefore
pinned by an explicit example-based regression block:

`tests/lib/result-cache.test.ts` →
`"result-cache — Finding 4 regression: Object.prototype keys as endpoint"`.

It calls `setCached` / `getCached` with each dangerous endpoint name
(`constructor`, `__proto__`, `hasOwnProperty`, `prototype`, `toString`,
`valueOf`, `isPrototypeOf`, `propertyIsEnumerable`) and asserts (a) no throw,
(b) the entry round-trips, (c) no cross-bucket leak. Reverting `result-cache.ts`
to `const caches = {}` fails 23 assertions in this block — verified.

With `const caches = {}`:
- `caches["constructor"]` returns `Object.prototype.constructor` (a `Function`)
  before any bucket has been created, because the plain object inherits from
  `Object.prototype`.
- `bucketFor("constructor")` checks `if (!caches["constructor"])` — but a
  `Function` is truthy, so it skips bucket creation and returns the `Function`.
- `.get()` is then called on the `Function`, which throws.

### Root cause

```ts
// BEFORE (buggy):
const caches: Record<string, LruCache<string, CachedEntry>> = {};
```

Plain `{}` inherits from `Object.prototype`, exposing `"constructor"`,
`"toString"`, `"__proto__"`, etc. as pre-existing truthy values in the
`caches` lookup.

### Fix

```ts
// AFTER (fixed):
const caches: Record<string, LruCache<string, CachedEntry>> = Object.create(null);
```

`Object.create(null)` produces a prototype-free object. No inherited keys
exist, so only explicitly-set bucket entries are visible.

### Commits

- Discovery + source fix: `5d3d86f` — `test: property-based + fuzz suites (validators, envelope, cache/credits, HTTP boundary)`
- Regression pin: `b89524d` — `test: pin constructor-key regression + tighten property suite`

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

### Observation 2 — `StdioServerTransport`: malformed JSON lines are silently discarded

- **Component:** `@modelcontextprotocol/sdk` — `StdioServerTransport`; surfaced via `src/mcp/bin-stdio.ts`
- **Status:** Left as-is — SDK behaviour, not a bug in `bin-stdio.ts`

`StdioServerTransport` (the MCP stdio transport used by `bin-stdio.ts`) silently
discards lines that are not valid JSON. It emits no error response on stdout when
a malformed line is received; the server simply continues and processes subsequent
valid JSON-RPC messages normally.

This differs from `WebStandardStreamableHTTPServerTransport` (used by
`http-transport.ts`) which returns a proper `{ jsonrpc: "2.0", error: { code:
-32700, message: "Parse error: Invalid JSON" }, id: null }` body to the HTTP
caller.

The asymmetry is an MCP SDK internal design choice — not a bug in the
`openlookup` transport layer. Both transports protect the server from crashing
on bad input; they just differ in whether the parse error is surfaced to the
caller.

Pinned by `tests/mcp/bin-stdio.test.ts` →
`bin-stdio subprocess — malformed stdin input > silently discards a non-JSON line
and continues to serve valid requests`, which verifies that (a) no stdout output
is produced for the bad line, and (b) the server keeps running and correctly
handles the next valid request.

No fix applied.
