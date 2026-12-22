# AGENTS.md: eshki.com.tr

Public repo. Global rules and model routing live in Emre's private `emre-org` repo; nothing private goes here
(no emails, phone numbers, keys, customer data, internal project names).

## Layout
- `app/`: scroll-scrub website (rules in `app/AGENTS.md`, design in `app/design-brief.md`).
- `php/api/`: small PHP API on the Plesk host. `package.sh` builds the deploy zip.

## Routing
- Visual design and polish: ASTRA leads; Claude (DRIVER) integrates, tests and builds.
- Brand assets and film clips: Higgsfield (quote credits first). Never Picsart.

## Work
- Design skills: UI UX Pro Max, frontend-design, design-council critique, design-steward review loop.
- Before "done": `bun run build`, lint, tests in `app/tests`, Playwright at 390 px and 1440 px, WCAG 2.2 AA,
  Lighthouse performance check (video clips stay lazy, posters first).
- Copy: Turkish first, natural brand voice (ux-writing); legal texts only from `app/src/site/legal.json`.

## Gates (ask Emre first)
- Uploading the package to the live Plesk host, DNS/domain changes, new paid services.
- Any form that collects personal data (KVKK text must be approved).
