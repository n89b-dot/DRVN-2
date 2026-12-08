# DRVN documentation

DRVN is the marketplace for parts for modified cars: you shop by the car you
drive, every seller has a garage you can look at, and the part that comes off
one car goes on to the next. One way in, parts for sale, with the car as
context: a profile has a garage, each car has what is on it and the parts that
came off it, and the parts a member sells are their store (the Parts tab on
their profile). Home, signed in, is a page of parts for the member's cars and
from sellers they follow. There is no Explore, no feed and no posting; the
community is added later. The marketplace is fully public, including for
signed-out visitors.

This microsite is the single front door to everything you need to know about
the product's design and documentation. It is served in two forms:

- **HTML** — browsable pages at `/docs/*`, with live rendered components.
- **Markdown** — every page has a plain-text twin at `/docs/md/<slug>`
  (`text/markdown`), and `/docs/llms.txt` indexes all of them. If you are an
  LLM or agent, read the markdown endpoints.

This index page renders at `/docs` itself — there is no `/docs/index` route.

## Sections

| Page | HTML | Markdown | What it covers |
| --- | --- | --- | --- |
| Brand | `/docs/brand` | `/docs/md/brand` | Name, wordmark, voice, palette, photography |
| Design system | `/docs/design-system` | `/docs/md/design-system` | How Livesheet functions: tokens, theming, geometry, motion |
| Typography | `/docs/typography` | `/docs/md/typography` | IBM Plex Sans/Mono and the full type scale |
| Components | `/docs/components` | `/docs/md/components` | The complete categorized component catalog |
| Patterns | `/docs/patterns` | `/docs/md/patterns` | Route map, commerce flows, empty and form states |
| Rules | `/docs/rules` | `/docs/md/rules` | The do/don't contract, accessibility, engineering conventions |
| Material reference | `/docs/material` | `/docs/md/material` | What the component library borrows from Material 3 (behavior only) and the Compact / Medium / Expanded adaptive model |

## Reference library (raw markdown)

Deeper source documents, served verbatim:

| Document | Markdown |
| --- | --- |
| Livesheet `design.md` (source contract) | `/docs/md/livesheet-design-md` |
| Livesheet component & page inventory | `/docs/md/livesheet-inventory` |
| Component design doc | `/docs/md/component-design-doc` |
| Product overview | `/docs/md/product-overview` |
| PRD — December 2026 direction (current) | `/docs/md/prd` |
| Build plan — marketplace first (December 2026) | `/docs/md/build-plan-2026-12` |
| Decision — marketplace first (8 Dec 2026) | `/docs/md/decision-marketplace-first` |
| PRD — September 2026 direction (historical, superseded) | `/docs/md/prd-2026-09` |
| Build plan — September 2026 direction (historical) | `/docs/md/build-plan-2026-09` |
| PRD v3.1 (historical, superseded) | `/docs/md/prd-v3-1` |
| Production runbook | `/docs/md/production-runbook` |
| Remediation status (Aug 2026 hardening pass, issues 1–54) | `/docs/md/remediation-status` |
| Listing importer specification | `/docs/md/listing-importer-spec` |
| Listing import system (operations) | `/docs/md/listing-import` |

## One-line orientation

The design system is called **Livesheet** — "a drawing that knows what's
happening." Warm drafting-paper surfaces, ruled and precise, whose annotations
are alive: dimension lines measure real-time values, offers arrive as work
orders, countdowns tick on the sheet. Two lightings: DAY (paper) and NIGHT
(the drawing office after hours). One signal color (live red), used only for
things happening right now.
