# Building Tuner into the app

**Started 15 December 2026.** Neil asked for this to be built through to the end without stopping for his approval between phases. What the design is: [`DESIGN.md`](../../DESIGN.md). What each page holds: [`PRD.md`](../PRD.md). Why: [`decisions/tuner-design-system.md`](../decisions/tuner-design-system.md). When the last phase merges, this file is deleted and lives in git history.

Main is changed directly. There is no switch and no second design system in the code. The app looks mixed from phase 2 until phase 7 is done, which Neil has accepted.

## Where it starts from

Measured on `main` at `3ac1dfec`. Counts come from a text search, so read them as close, not exact.

- Values are in `src/app/styles/00-tokens-base.css`, recipes in the 13 stylesheets beside it, components in `src/components` with the list in `registry.ts` (112 shared, 14 feature), and 72 pages.
- Pieces typed by hand on pages: section label 238 times in 75 files, text link about 158 in 74, plate 129 in 44, status chip about 114 in 44, row details about 180 in 38.
- `/docs/components` draws 50 of the 112 shared components. 18 are only named and 44 are missing. 41 of its 79 examples are typed copies of markup, not the component.
- Used by nothing: `SectionLabel`, `LinkedTitle`, `TabNav`, `ActiveFilterChip`, `HorizontalGallery`, `BeforeAfter`.
- About 35 test files find things on the page by style name.

## Phases

Each row is one pull request. Pages behave the same before and after unless the row says otherwise.

### 1. Gaps: the app looks the same, and nothing is typed by hand

| PR | What it does | Done when |
|---|---|---|
| 1.1 Labels and links | Every hand-typed section label and text link uses a component | No page types either; both are in the checks |
| 1.2 Plates, chips and rows | The same for plates, status chips and row details. Unused components are used or deleted, near-duplicates merged | As above |
| 1.3 Controls and shells | Bare `button`, `input`, `select` and `textarea` on pages become components. Shells for the arrangements pages share: page frame, list beside detail, form page | The recipe ratchet is at zero, and lint refuses a bare control on a page |
| 1.3b Field pieces | Fields draw their own look. Hints and errors are shared pieces tied to their control; field groups and rows, filter rows, filter chips and counts, the photo grid and its buttons, and the quiet red button are components | `ctl`, `sq`, `field` and its parts, `filters` and its options, `fbtn`, `n`, `thumbs`, `thumb` and its parts, `relbtn--danger` are counted at zero. The style names the later pages take to zero are counted at their present number |
| 1.3c Looks across many pages | The small note line, the list of rows, the deck of blocks and its options, label-and-value facts, the summary sheet with its total lines, PageHead options (the underlined word, the task head, the line under the title), the large EmptyState, and big figures as an option of the piece that draws them | `spec-note`, `rowlist`, `deck` and its options, `kv`, `sheet` and its parts, `live-word`, the `pagehead` and `sub` options, `undrawn--hero` and `num-giant` are counted at zero |
| 1.4 Every component has an example | One example file per shared component, drawn with the real component. `/docs/components` draws all of them from those files | A test fails when a shared component has no example |
| 1.5 The component map | `docs/component-map.md`, generated from the registry and the imports: what each component is built from, where it is used, what to use instead | A test fails when it is out of date, and when a shared component is used by nothing |
| 1.6 Text sizes | Every text size is a shared value | A check refuses a size typed as a number |
| 1.7 Tests by role | Tests find things by role and name. Where that is impossible, by a `data-testid` | No test finds anything by a style name that Tuner will remove |

### 2. Values

| PR | What it does |
|---|---|
| 2.1 Values | Inter Tight, both themes, corners, the text scale, state colours and the 4 and 8 spacing steps from `DESIGN.md`. The drawn grid goes. The contrast check learns "24px and up may be 3 to 1" |
| 2.2 Movement | The press, slide, settle and roll movements as shared values in `src/lib/motion` and CSS, reduced-motion as cuts, and the page cross-fade |

### 3. Pieces

| PR | What it does |
|---|---|
| 3.1 Buttons, chips, tabs | Pills, the black chosen state, the piece that slides |
| 3.2 Fields, menus, dialogs, sheets, toasts | Including checkboxes, switches, uploads and errors |
| 3.3 Rows, lists, messages, states | Object rows, data rows, messages, alerts, badges, empty states, skeletons, pagination |
| 3.4 Statement, Panel, Ruler, Readout, shapes | The new pieces, and the six category shapes |
| 3.5 The part card | PRD M-14, the Home and Marketplace forms, and the fit line (PRD FT-1 to FT-4) |

### 4. Frame

| PR | What it does |
|---|---|
| 4.1 Frame | Side menu, top bar, the phone's bar of icons (PRD N-1 to N-7), public header and footer, sign-in frame, page shells |

### 5. Home

| PR | What it does |
|---|---|
| 5.1 Photo shape | Width and height are recorded when a photo is uploaded, with a migration. Photos already there show at 4:3 |
| 5.2 The wall | PRD H-6 to H-21. Takes Home's own arrangement to zero: `deck--main` and its parts, `homesecs`, `pagehead--home` |

### 6. Pages Tuner has drawn

| PR | Pages | Keep from the app | Style names it takes to zero |
|---|---|---|---|
| 6.1 | Marketplace (3), part | Every filter, saved searches, the vehicle picker. Questions, buyer protection, Message seller, offers, agent buttons | `cattile` and its parts, `marketplace-grid`, `marketplace-breadcrumb`, `finder`, `finder__main`, `pagehead--item` |
| 6.2 | Garage, car, profile, public profile | Adding a car, the tabs inside a car. Save, like, share and sharing settings. Followers and following, reviews, the store note | `plate-undrawn`, `order--under`, `order__img`, `deck--aside` and its parts |
| 6.3 | Selling, list a part, import | The payouts warning, every field, photo rules, autosave | — |
| 6.4 | Offers (2), messages (2), agent | Accept, counter and pass rules, countdowns, agent offers, order and offer events in a conversation, a thread's header (Profile, Report and Block as one set: today two small capital links sit beside a large word) | `chatbox__*`, `convhead__name`, `msgsplit` and its parts |
| 6.5 | Front door | Headline, "What do you drive?" and search on the first screen (PRD F-1) | `pagehead--landing` |

The mockup is wrong in four places, and the PRD wins: no "Alert me to new parts" button (M-10), no Follow on a car (P-10), no large part counts in the Garage (G-7), and the front door's first screen (F-1).

### 7. Pages with no drawing

They are drawn first, in the same mockup set, then built.

| PR | Pages | Style names it takes to zero |
|---|---|---|
| 7.1 | Cart, checkout, order placed, orders, order detail, pay for an order, pickup | `nextaction`, `nextaction__what` |
| 7.2 | Payouts, my listings, edit a listing, edit a car, saved, notifications, settings, sign-in pages (8), onboarding | `ledger` and its parts, `ledgeroffers` and its parts |
| 7.3 | Admin (17), legal (5), in-app docs (10), emails, share images, loading, error and not-found pages | `jobrow`, `person--stub`, `status-plain`, `prose`. The in-app docs pages sit outside the style check and still type `deck deck--two` and other looks by hand: this row moves them onto the pieces and ends the exemption |

### 8. Clean up

| PR | What it does |
|---|---|
| 8.1 | Unused styles, the old design documents and the old look's tests go. Page snapshots are retaken, and their comparison allowance (2% of pixels today, which let small text changes pass unseen) is tightened now the pages have stopped changing. The macOS page pictures (`e2e/*-snapshots/*-chromium-darwin.png`) are deleted: they date from 1 October, still show the old red look, and nothing on GitHub compares them. `DESIGN.md`, the component map and `/docs/components` are the only description of the design. This file is deleted |

## Every pull request

1. **One job.** Anything else found on the way is written in the pull request, not fixed in it, unless it blocks the job.
2. **Components first** (`DESIGN.md`, "Using components").
3. **Looked at in a browser** before it opens, at 390 and 1440 wide, in light and dark. From phase 3 on, beside its Tuner drawing. Phase 1 pages must look the same as before.
4. **Tried with** a long car name ("2019 Alfa Romeo Giulia Quadrifoglio"), a car with no photo, nothing to show, and many.
5. **What a page does is not touched**: permissions, money, data reads and server actions stay as they are unless the row says otherwise.
6. **A test that fails for a good reason is changed with the reason written down.** A ratchet's baseline only goes down.
7. **Merged only when every check is green** on its newest commit. A migration follows `supabase/MIGRATIONS.md`.
8. The description ends with a `Resolves:` line and says what was not checked.
