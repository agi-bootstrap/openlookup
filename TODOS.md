# TODOS

## Formalize a DESIGN.md for OpenLookup

- **What:** Extract the Design system section of
  `docs/superpowers/plans/2026-05-21-openlookup-marketing-site.md` into a
  standalone `DESIGN.md`.
- **Why:** With no canonical design-system file, future design work and
  `/design-review` have nothing to calibrate against, and tokens drift.
- **Pros:** A single source of truth for color, type, spacing, and components;
  `/design-review` gets a baseline to check against.
- **Cons:** Most accurate only once tokens survive contact with real code;
  doing it too early risks a rewrite.
- **Context:** The marketing-site plan already specifies every color token,
  type ramp, spacing/radius scale, and component — this is mostly extraction.
  `design extract` can bootstrap it from an approved mockup if one is made.
- **Depends on / blocked by:** Best done after marketing-site task T1 (design
  tokens) lands, so the file reflects shipped values.
- **Source:** `/plan-design-review`, 2026-05-21 (decision D10).

## Migrate the web/ dashboard to the shared token system

- **What:** Restyle the logged-in dashboard (`web/src/pages/*`,
  `web/src/components/*`) to the marketing site's design tokens.
- **Why:** The dashboard currently has no brand — empty `theme.extend`, default
  Tailwind grays, `system-ui`. Once the marketing site ships real tokens, the
  app will look like a separate, unfinished product.
- **Pros:** One coherent product across marketing and app; the dashboard stops
  looking like a default Tailwind starter.
- **Cons:** Touches every dashboard page and component; real work that deserves
  its own pass.
- **Context:** The shared token layer lands in marketing-site task T1
  (`tailwind.config` `theme.extend`). This TODO is the consuming half.
- **Depends on / blocked by:** T1 (design tokens) of the marketing-site plan.
- **Source:** `/plan-design-review`, 2026-05-21 (decision D11).
