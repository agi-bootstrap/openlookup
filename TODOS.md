# TODOS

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

## Design an OG / social share image

- **What:** Create a 1200×630 social-card image and wire `og:image` +
  `twitter:image` into `web/index.html`.
- **Why:** `/design-review` FINDING-001 shipped the text OG / Twitter tags, but
  without an image, link unfurls on Slack / X / LinkedIn render bare.
- **Pros:** Shared links look intentional and on-brand.
- **Cons:** Needs a designed asset — hand-build it.
- **Context:** Surfaced by `/design-review`, 2026-05-21. Was marketing-site
  task T13 — partially done (meta tags shipped, image pending).
