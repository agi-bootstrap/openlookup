# OpenLookup Marketing Site — design-system/MASTER.md

Source of truth for `/frontend-design`. Derived from the user-approved plan
`docs/superpowers/plans/2026-05-21-openlookup-marketing-site.md` (decisions
D1–D9, resolved via `/plan-design-review`). Do not relitigate these tokens.

## Direction

Dark-technical (D7). Near-black surface, off-white text, one luminous accent,
monospace for data and code, hairline borders. Railway / Vercel-dark register.
No glow, no gradients. Honest, trimmed, developer-facing.

## Color tokens (CSS variables)

| Token | Value | Use |
|-------|-------|-----|
| `--bg` | `#0B0C0E` | Page background — near-flat near-black |
| `--surface` | `#141518` | Cards, demo widget, code block |
| `--surface-2` | `#1C1E22` | Nested surfaces, table header row |
| `--border` | `#2A2C31` | Hairline borders, dividers |
| `--text` | `#E8E9EB` | Primary text |
| `--text-muted` | `#9A9CA3` | Secondary / supporting copy |
| `--text-faint` | `#797C84` | Labels, captions, footer |
| `--accent` | `#3FD98A` | Primary CTA, links, demo pass state, focus ring |
| `--accent-ink` | `#06210F` | Text on the accent button |
| `--danger` | `#F0656B` | Demo error state, invalid-input hint |

One accent only. `--danger` is functional, not decorative. `--text-faint` is
bumped from the plan's `#6B6D75` to `#797C84` to clear 4.5:1 on `--bg`
(a Pass 6 accessibility follow-up).

## Typography

Two cuts of one family — a refinement from `/frontend-design` anti-slop review.
The rule splits "system voice" from "human voice":

- **Geist Mono** — wordmark, section headings (H2/H3), eyebrow labels, all
  code/JSON/data/metrics, the live demo. The terminal/system voice.
- **Geist Sans** — the hero headline, body prose, nav, buttons. The human
  voice; keeps the hero maximally readable for the 5-10s comprehension test.
- Never `system-ui`. Two typefaces total.

| Role | Size / line-height / weight | Mobile |
|------|------------------------------|--------|
| Display | 60 / 1.05 / 600 | 34 (tablet 44) |
| H2 | 32 / 1.15 / 600 | 26 |
| H3 | 20 / 1.3 / 600 | 18 |
| Body | 17 / 1.6 / 400 | 16 |
| Small | 14 / 1.5 / 400 | 14 |
| Mono data | 14 / 1.5 / 400 | 13 |

Body never below 16px.

## Spacing, radius, elevation

- Spacing (4px base): 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 / 96 / 128.
- Radius: 6px inputs + buttons, 10px cards + panels, 9999px pills / badges.
- Elevation: one step — hairline `--border` + faint shadow. No glow.

## Motion

Three intentional motions, all gated on `prefers-reduced-motion`:
entrance fade-rise, scroll-linked header border, demo result reveal.

## Anti-slop guardrails

No purple/blue gradient backgrounds, no three-column icon-in-circle grid, no
centered-everything layout, no decorative blobs or wavy dividers, no emoji, no
fabricated testimonials or borrowed logo walls, real typography (never
`system-ui`).
