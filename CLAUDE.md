@AGENTS.md

## Product direction — read before planning product or UI work

The product definition is `docs/PRD.md`. It is kept current: when a ruling changes something, rewrite the sentence, never append an amendment. Why things were decided is in `docs/decisions/`. DRVN is the marketplace for parts for modified cars; the community is added later, so nothing starts, shows or links to a post, a comment or a feed. Only a member can be followed, not a car. Never claim more fit than a listing's own fitment shows. Its "Not being built" and "Parked" lists are rulings: do not re-propose them. Earlier PRDs are history.

The design system is `DESIGN.md` (Tuner, decided 2026-12-15, `docs/decisions/tuner-design-system.md`). Read it before any UI work. Where `docs/site/` disagrees with it about design, `DESIGN.md` wins. The app is being moved onto it by `docs/plans/2026-12-tuner-build.md`; until a page has moved it shows the older look.

The agent and the car-and-parts graph (PRD, "The agent") were built to a plan that is in git history. The shapes every phase built to (who the agent acts for, capabilities, lock order, the floor and snapshot rules) are fixed in `docs/decisions/agent-foundations.md`. One agent per member; rules set prices, never the model; every task works without it. The agent is off at launch and has no tab or rail row; it is opened from Selling. The phone's bottom bar (N-7) is Home · Marketplace · List a part · Garage · Messages, as icons.

## Component system — non-negotiable workflow for any UI work

**If a component exists for something, use it; if nothing fits, add one to the system first, then use it** (`DESIGN.md`, "Using components"). Before writing **any** JSX:

1. **Look it up first.** `docs/component-map.md` starts with what you need ("I need to show a status") and, for every component, gives its job, what it is built from, which components and pages already use it, and what to use instead. It is generated from `src/components/registry.ts` and the real imports. If a pattern plausibly exists, find it — do not rebuild it.
2. **Compose, never re-type recipes.** Screens are built from `@/components/ui` (primitives) and `@/components/commerce` (DRVN domain patterns). Never hand-write markup for a recipe that has a component: `.btn`→`Button`/`ButtonLink` · `.field`/`.ctl`→`TextField`/`TextArea`/`Select`/`Checkbox`/`FormField` · `.pagehead`→`PageHead` · `.tile__head`→`TileHead` · `.undrawn`→`EmptyState` · `.alert`→`Alert` · `.order` rows→`ObjectRow` · `.msg`/`.thread`/`.composer`→`Message`/`MessageThread`/`MessageComposer` · `.steps`→`Stepper` · `.bline`→`DataRow` · KPI tiles→`MetricCard` · stars→`RatingStars` · pagination→`Pagination` · skeletons→`Skeleton*` · image upload→`uploadImages` in `src/lib/media-upload.ts`.
3. **New component = built from the system, then registered.** If a screen needs something no component covers: build it by composing existing primitives and existing stylesheet recipes (new CSS goes in the family file under `src/app/styles/` — `globals.css` only imports them, and import order is the cascade — as a named recipe, tokens only, no inline hex/radii, spacing on the 4/8 grid; extend a selector's first definition rather than redefining it, which `src/app/styles/styles-ratchet.test.ts` enforces). Type, colour, shape and movement per `DESIGN.md`. If the pattern is reusable (2+ contexts, or meaningful interaction/a11y behavior), it lives in `src/components/ui` (product-agnostic) or `src/components/commerce` (knows DRVN objects), is exported from that barrel, gets a `registry.ts` entry, then `npm run docs:components` and an example file in `src/components/examples` (`/docs/components` draws every component from those; `examples.test.tsx` fails without one). One-off page layout stays plain JSX in the route — do not create wrapper components with no contract.
4. **Feature logic stays in the route/feature.** Data fetching, server actions, state machines never move into `src/components`. Extract the visual contract, keep the orchestration local.
5. **The tests enforce all of this** (`npm test`): registry↔export sync, registry↔docs sync, the component map (out of date, or a shared component used by nothing), route-boundary imports (no importing another route's components — share via `src/components`), and a **recipe ratchet** (`src/components/recipe-ratchet.test.ts`): raw recipe markup in feature code may only decrease. If the ratchet fails, you should be composing from the component — only a reviewed, deliberate exception may edit `recipe-baseline.json` upward. `npm run lint` adds four rules (`eslint-rules/drvn-governance.mjs`): no link or redirect to a removed route (`/explore`, `/posts`), no hex colour in a `className` or inline style, no Tailwind gradient or shadow utility, and no server action, Supabase server client or Stripe import inside `src/components/ui` or `src/components/commerce`. The stylesheet tests also refuse a font weight that is not loaded, a `-webkit-` property after its unprefixed twin, a new hex outside `00-tokens-base.css`, a new dark-theme override outside it, and a token pair under 4.5:1 (`src/app/styles/token-contrast.test.ts`).

## Naming work for the Intelligence OS

The Intelligence OS closes launch items only on evidence it can read from this repo, so name work in its ids (`docs/ids.md` has the families and exact forms):

- **PR title** starts with the batch ids it works under (`OS-W12 OS-R-cron: …`).
- **`Resolves:`** one line in the PR description listing every id the PR closes (`Resolves: N420 OS-W12`), or `Resolves: none`. `tests/ci/pr-resolves.test.ts` fails a PR that names an id in its title without one.
- **Test name** carries the canonical id it proves (`describe("… (N421)")`, a guard's `raise exception '… (N416)'`).
- **Migration** gets a `supabase/MIGRATIONS.md` row whose "Applied to" cell is `not applied`, `shared-dev <date>`, `staging <date>` or `production <date>`.

## Skills

Not in the repo. The design, build and spec skills (`taste-skill`, `design-better`, `mobbin-claude-rodeo`, `build-loop-claude-code` and the rest) are installed on Neil's Mac in `~/.claude/skills`: a local session has them, a cloud session does not.

The `mobbin` MCP server is declared at project scope in `.mcp.json`.
