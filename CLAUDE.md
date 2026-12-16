@AGENTS.md

## Product direction — read before planning product or UI work

The current product definition is `docs/DRVN-PRD-2026-12.md` (approved 2026-12-08), and the ruling is recorded in `docs/decisions/marketplace-first.md`. The eight-step plan that delivered it merged in December 2026 (#278 to #289) and is in git history. DRVN launches as the marketplace for parts for modified cars; the community is added later. There is no Explore, no feed and no posting: nothing starts, shows or links to a post, a comment or a reaction, and their code and data have been deleted (when removing anything else, the app stops using a thing before the database stops offering it). Home is a page of parts for the member's cars and from sellers they follow; a member's store is the Parts tab on their profile; only a member can be followed, not a car. Never claim more fit than a listing's own fitment shows. `docs/DRVN-PRD-2026-09.md` is superseded. The PRD's non-goals and its "Removed and parked" list are rulings — do not re-propose them. Typeface (IBM Plex), accent and light theme do not change.

The agent and the car-and-parts graph (PRD §4.9 Intelligence, added 2026-10-17) were built to a plan kept as a living Claude Doc where Neil rules; the repo copy is in git history. The shapes every phase built to (who the agent acts for, capabilities, lock order, the floor and snapshot rules) are fixed in `docs/decisions/agent-foundations.md`. One agent per member; rules set prices, never the model; every task works without it. The agent is off at launch and has no tab or rail row; it is opened from Selling. The mobile bottom bar (N-4, December) is Home · Marketplace · List a part · Garage · Messages.

## Component system — non-negotiable workflow for any UI work

DRVN's UI is a governed component platform (Livesheet). Before writing **any** JSX:

1. **Look it up first.** `src/components/registry.ts` lists every reusable component with layer, import path, and when/when-NOT-to-use. The taxonomy ("which card/row/message/chip/form piece do I use?") is §12 of `docs/site/components.md`. If a pattern plausibly exists, find it — do not rebuild it.
2. **Compose, never re-type recipes.** Screens are built from `@/components/ui` (primitives) and `@/components/commerce` (DRVN domain patterns). Never hand-write markup for a recipe that has a component: `.btn`→`Button`/`ButtonLink` · `.field`/`.ctl`→`TextField`/`TextArea`/`Select`/`Checkbox`/`FormField` · `.pagehead`→`PageHead` · `.tile__head`→`TileHead` · `.undrawn`→`EmptyState` · `.alert`→`Alert` · `.order` rows→`ObjectRow` · `.msg`/`.thread`/`.composer`→`Message`/`MessageThread`/`MessageComposer` · `.steps`→`Stepper` · `.bline`→`DataRow` · KPI tiles→`MetricCard` · stars→`RatingStars` · pagination→`Pagination` · skeletons→`Skeleton*` · image upload→`uploadImages` in `src/lib/media-upload.ts`.
3. **New component = built from the system, then registered.** If a screen needs something no component covers: build it by composing existing primitives and existing stylesheet recipes (new CSS goes in the family file under `src/app/styles/` — `globals.css` only imports them, and import order is the cascade — as a named recipe, tokens only, no inline hex/radii; extend a selector's first definition rather than redefining it, which `src/app/styles/styles-ratchet.test.ts` enforces). Type rules: mono only for ≤12px labels/data; buttons, tabs and prices per `docs/site/typography.md`. If the pattern is reusable (2+ contexts, or meaningful interaction/a11y behavior), it lives in `src/components/ui` (product-agnostic) or `src/components/commerce` (knows DRVN objects), is exported from that barrel, gets a `registry.ts` entry, then `npm run docs:components` and a specimen in `src/app/(docs)/docs/components/page.tsx` if visual. One-off page layout stays plain JSX in the route — do not create wrapper components with no contract.
4. **Feature logic stays in the route/feature.** Data fetching, server actions, state machines never move into `src/components`. Extract the visual contract, keep the orchestration local.
5. **The tests enforce all of this** (`npm test`): registry↔export sync, registry↔docs sync, route-boundary imports (no importing another route's components — share via `src/components`), and a **recipe ratchet** (`src/components/recipe-ratchet.test.ts`): raw recipe markup in feature code may only decrease. If the ratchet fails, you should be composing from the component — only a reviewed, deliberate exception may edit `recipe-baseline.json` upward. `npm run lint` adds four rules (`eslint-rules/drvn-governance.mjs`): no link or redirect to a removed route (`/explore`, `/posts`), no hex colour in a `className` or inline style, no Tailwind gradient or shadow utility, and no server action, Supabase server client or Stripe import inside `src/components/ui` or `src/components/commerce`. The stylesheet tests also refuse a font weight that is not loaded, a `-webkit-` property after its unprefixed twin, a new hex outside `00-tokens-base.css`, a new dark-theme override outside it, and a token pair under 4.5:1 (`src/app/styles/token-contrast.test.ts`).

## Naming work for the Intelligence OS

The Intelligence OS closes launch items only on evidence it can read from this repo, so name work in its ids (`docs/ids.md` has the families and exact forms):

- **PR title** starts with the batch ids it works under (`OS-W12 OS-R-cron: …`).
- **`Resolves:`** one line in the PR description listing every id the PR closes (`Resolves: N420 OS-W12`), or `Resolves: none`. `tests/ci/pr-resolves.test.ts` fails a PR that names an id in its title without one.
- **Test name** carries the canonical id it proves (`describe("… (N421)")`, a guard's `raise exception '… (N416)'`).
- **Migration** gets a `supabase/MIGRATIONS.md` row whose "Applied to" cell is `not applied`, `shared-dev <date>`, `staging <date>` or `production <date>`.

## Skills

Not in the repo. The design, build and spec skills (`taste-skill`, `design-better`, `mobbin-claude-rodeo`, `build-loop-claude-code` and the rest) are installed on Neil's Mac in `~/.claude/skills`: a local session has them, a cloud session does not.

The `mobbin` MCP server is declared at project scope in `.mcp.json`.
