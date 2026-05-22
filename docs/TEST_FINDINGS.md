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
