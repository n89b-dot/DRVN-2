# Component catalog

The complete Livesheet component inventory, categorized. Class names are the
production CSS in `src/app/styles/` (imported in order by `globals.css`); React contracts live in
`src/components/ui/` (primitives + card patterns) and `src/components/commerce/`
(domain patterns), indexed by the machine-readable registry
`src/components/registry.ts`. The live rendered version of this catalog is at
`/docs/components`; §12 is the "which component do I use?" taxonomy.

Format: **class — shape — key rules.**

## 01 Chrome & navigation

| Component | Shape | Key rules |
| --- | --- | --- |
| `.bar` | Sticky top bar; `.bar__inner` aligned to the content column > `.bar__logo` + `nav.bar__nav` of `.bar__link` + `.bar__search` (560px) + icon links with `.barbadge` counts | 86% paper + blur(14px) — declare `-webkit-backdrop-filter` BEFORE `backdrop-filter` (the build keeps only the last of the pair, and Chrome ignores the prefixed one); the bar is identical on every page, search included — the one search, which finds parts, then sellers, then cars |
| `.indexbtn` + `.indexwrap`/`.indexsheet`/`.indexrow` | "Index" trigger opening a full-page sheet: search, then one row per destination | A menu, not a document: 48px single-line rows (icon + 17px label; `--child` 15px/40px), descriptions hidden; the current row chips "Here"; the whole menu fits in about 1.5 phone screens |
| `.rail` / `.railrow` | Signed-in desktop side rail with numbered rows | Same numbering language as the index |
| `.jumprow` / `.jumplink` | "ON THIS SHEET" microlabel + underlined mono ref-links | In-page references, not navigation between panels — panels switch with `SheetTabs` (`.tabstrip`); filter segments are `.fbtn` chips in a `FilterGroup` |
| `.foot` | 1px rule-mid top; mono microlabels both ends | Every page ends with it |
| `.skip-link` | Focus-visible skip to content | Accessibility furniture |

## 02 Page structure

| Component | Shape | Key rules |
| --- | --- | --- |
| `.wrap` | Max-width 1200 content column with responsive x padding | |
| `.pagehead` | microlabel line → `h1` (one `.live-word`) → `.sub` | live-word once per page, h1 only |
| `.deck` | Grid, gap 14; `--kpi` 4-col, `--two` 1.35fr/1fr, `--three` 3-col | Children `min-width: 0`; never nest decks |
| `.tile` | The plate: tile bg, r16, p18; `.tile__head`, `.tile__img` (r10) | No borders/shadows; never tile-in-tile; `.tile--deep` secondary tone; `.tile--hover`/`a.tile` lift -2px |
| `.band` | Ink-inverted stat plate, r16, 3-col num-giants | Public home stats |
| `.hero-media` | r16 media frame, 16/8.5 aspect | 4/3 below 980px |
| `.callout` + `.callout__leader` | Absolute mono tag + JS-drawn 1px live leader line to an anchor point on the hero | ≤720px: static chip row, leaders hidden |

## 03 Annotation (the signature layer)

| Component | Shape | Key rules |
| --- | --- | --- |
| `.microlabel` | Mono 12 uppercase 0.14em dim | 2–6 words; variants `--ink`, `--live` |
| `.livedim` | pl18 + 1px spine + 7px ticks; microlabel + `.val` (mono 13 tabular) | `--live`: red value + pulsing dot; `--blank`: dashed spine — THE signature component |
| `.dimline-h` | 1px horizontal rule with end ticks | Draws in (scaleX) over 650ms when `.is-in` |
| `.num-giant` | Sans 600 clamp(40–64) tabular | KPI numeral above a livedim; `--blank` for `—` |
| `.kv` | Sans 16 tabular key-value inline | Figures and names at reading size (mono 16px read like code); `b` inks the value |

## 04 Actions

| Component | Shape | Key rules |
| --- | --- | --- |
| `.btn` | Mono 12 uppercase, 13×20 pad, r10, ink bg | Press scale(.97). `--live` is THE action — one red fill per surface — and the only variant with the `[` `]` bracket pseudos. `--ghost` (`--ghost-fill`: recessed paper-deep by day, raised at night) and `--destructive` are Plex Sans 14/500 in sentence case, as written. No spinner — async buttons use `Button loading` + `pendingLabel` ("Saving…", aria-busy) |
| `.chip` | Mono 12 uppercase, 4×10, r6 | `--live`, `--ok`, `--warn`, `--ink`, `--spent`, `--danger`, `--info`, `--x` (removable filter chip); status, never navigation |
| `.capsule` | Ink band r10, 10×16, mono; `.dot` pulse + `.cd` countdown | `--paper` (+1px baseline shadow-rule), `--quiet` |
| `.relbtn` | Quiet row action — Sans 13/500, dim, dotted underline, no brackets | Row-level release/remove actions (`Button variant="quiet"`), sheet dismiss words |
| `.fbtn` / `.filters` | Mono 12 uppercase chips in a hairline outline (transparent ground), r10, 40px min height | `.is-on` ink (night: a tile plate with an accent edge); `.n` is a quiet tabular count after the label; `[aria-pressed=true]` live (fitment switch). Consumed via `FilterGroup` (axis grammar: `stack` primary / `sub` quieter / `scroll` gutter-rides ≤760px / `fit` — a short fixed set that shares one phone row, never scrolls) with `FilterLink` (aria-current) and `FilterButton` (aria-pressed) |
| `.search` | Tile-framed label + borderless input, Plex Sans 15 (16 on phones) | One focus ring, on the pill (`:focus-within`); no WebKit clear glyph. Consumed via `SearchField` (accessible name required), `SuggestingSearchField` and `Finder` (query row + refinement row, GET form — every search is an address) |
| `.saverow` | Commit row: aux left, status + commit right | Consumed via `ActionFooter`; ≤520px stacks aux / status / full-width 40px commit |
| `.buybar` | Fixed bottom action bar, safe-area padded | Consumed via `MobileActionBar`; body clearance reserved by the stylesheet; retires at 901px (`--phone`, the part page) / 981px (plain) / 1024px (`--wide`, cart + checkout) |

## 05 Data display

| Component | Shape | Key rules |
| --- | --- | --- |
| `.bline` | Baseline grid 190px/1fr/auto: label / value / note / chip | `--ctl` puts a control in the value col; `--own` adds `.relbtn`; stacks ≤720px |
| `.spec` | 2-col ruled table, mono label left, mono value right | Spec tables (tracking, payout math) |
| `.rowlist` | Strips row bg/radius; rows get 1px rule-soft top | The ruled-row principle for every list in a tile |
| `.order` | Row: `.order__img` 56×44 + one text column (name over meta) + `.order__actions` | Text flex-basis 10rem so a 320px rail keeps the photo beside the title; phones use a 56px thumb column; `.is-done` ok-tint; `.is-gone` slides out 420ms |
| `.ledger` | Ruled data table for the seller's listings register | The one genuinely tabular surface. Below 860px each `tr.ledger__row` becomes a compact card (4-column grid: title + actions, car + status, then Views · Watch · Asking · Top offer side by side) |
| `.feed` | `li`: mono time (74px col) + text + `.amt` right | `--live` amounts for money in motion |
| `.week` | 7-col strip; `.week__day` paper-deep r10 | `--hot` live bg + tag |
| `.pipe` / `.pip` | 9px pips + 14px dimline connectors + mono labels | `.is-on` live; empty pipeline renders at reduced opacity; `.pip` only exists as a `.pipe .pip` descendant — there is no standalone `.pip` class |
| `.guide` | 6px track r3 + ok-tint band + 2px live "you" marker + mono scale | Price guidance |
| `.review` | Ruled entry: head + mono live stars right + paragraph | |
| `.monogram` | 64px (40 sm) ink plate r10, mono initials | Avatar fallback |
| `.stamp` | Rotated live frame ("SOLD") | `--spent` desaturated |

## 06 Forms

| Component | Shape | Key rules |
| --- | --- | --- |
| `.field` / `.ctl` | Grid gap 8: microlabel + control (Plex Sans 16, paper-deep, r10) + hint/err/ok/status | `.ctl` keeps `border: 1px solid transparent` so invalid/ok borders paint without layout shift; on a raised surface (tile, sheet, filter panel) it is outlined on `--tile-2` instead. `.field--row` is a 2-col grid (18px row / 16px column gap; 1 col ≤640px), its fields aligned to the top. Consumed via `FormField` / `TextField` / `TextArea` / `Select` — label, hint, error, success, live `status` and `aria-describedby`/`aria-invalid` wired automatically |
| `.ctl__prefix` | Framed prefix ("$") input | |
| `input.sq` | 16px square checkbox, accent live | |
| `.drop` / `.thumbs` / `.thumb` | Dashed r16 dropzone (live tint on hover/dragover); 84px thumb grid with `__x`, `__tag`, `--ghost` | |
| `.field__labelrow` / `.field__count` | Label row with right-aligned live counter ("12 of 160"), mono 12 dim tabular | Only on fields with a real server-enforced limit; counter is aria-hidden |
| `.steps` / `.step` | Counter rows 01/02/… grid 34/1fr/auto, ruled | `.is-now` live number; `.is-done` dim |
| `.savebar` | Sticky bottom tile r16 + baseline shadow-rule | Fixed full-width ≤720px; appears on dirty settings |
| `.authwrap` | 420px centered auth column | |

## 07 Commerce

| Component | Shape | Key rules |
| --- | --- | --- |
| `.sheetwrap` / `.sheet` | Fixed scrim + bottom sheet min(480px); 2-step (`data-step1/2`) | Buy sheet, release sheet |
| `.plate-undrawn` | Card cover fallback: dashed construction rule + cross-hair | A photoless listing is "a plate nobody has drawn yet", not an error |

## 08 Communication & feedback

| Component | Shape | Key rules |
| --- | --- | --- |
| `.alert` | r10 tinted ground + icon color, grid auto/1fr | `--live`, `--ok`; never a side-bar stroke |
| `.msg` / `.thread` / `.composer` | 2px left spine; `--me` live spine, `--sys` dashed; mono who/meta | Public discussion only (listing Q&A): annotations in the margin |
| `.convthread` / `.msgrun` / `.bubble` / `.tevent` | Runs of one side's messages under one meta line; `.bubble` r16 soft block — theirs tile + rule-soft, yours ink; consecutive blocks tighten the joined corner to r6; `.tevent` dashed r10 centred event | Person-to-person conversations (/messages). No tails, no pills, no gradients; events never look typed |
| `.chatbox` | Sticky bottom plate: auto-growing `.chatbox__input` (r10), 40px photo button, one Send (live when there is something to send) | Enter sends on fine pointers, Return adds a line on touch |
| `.convrow` / `.dealchip` / `.dealcard` / `.offercard` / `.msgsplit` | Person row (40px avatar, name, when, last line, deal chips); deal chip r6 (`--move` live tint = your turn, `--ok`); deal card with 48px photo; offer card (`--move` live border; `--block` full-width plate on the offer page); list beside conversation ≥981px | One row per person, never per deal |
| `.mail` | 1px rule-mid frame: bar/body/foot | The ONLY framed component — it depicts an external artifact |
| `.toast` | Fixed bottom ink plate, r10, mono uppercase | Renders `<output aria-live="polite">` (implicit status role), 3200ms default dwell |

## 09 States

| Component | Shape | Key rules |
| --- | --- | --- |
| `.undrawn` | Dashed r16 ghost plate + `__mark` + h3 + p | Empty = same geometry as real content; `--hero` variant |
| `.ghostrow` / `.gbar` / `.gbox` | Grid 56/1fr/76 ruled skeleton, bars r3 | `.is-loading` gradient sweep 1.5s; no spinners |
| `.num-giant--blank` | `—` numeral | Blank KPI |
| `.clamp2` / `.trunc` | Truncation utilities | Edge-case text |

## 10 React component registry

The reusable React layer, generated from the machine-readable registry.

Non-component helpers worth knowing (not in the table): `nav-routes.ts`
(`BAR_ROUTES`, `PRIMARY_NAV`, family matchers), `buttonClass`, `fieldDescribedBy`,
`ratingLine` (the canonical "4.8 ★ · 12 reviews" string), `mosaicSize`,
`resolveTab`, `withParams` (src/lib/url-params.ts), `vehicleLabel`/`provenanceLine`
(src/lib/vehicles/label.ts), and `uploadImages` (src/lib/media-upload.ts — the one
image upload loop: validation, storage placement, GC staging).

<!-- BEGIN GENERATED: component-registry (npm run docs:components) -->

Source of truth: `src/components/registry.ts` (validated by `src/components/registry.test.ts`).

### Primitives (133)

| Component | Layer | Import from | What it is | Use it for |
| --- | --- | --- | --- | --- |
| `ActionFooter` | Primitive | `@/components/ui` | The save row — aux slot, status chip/error, actions. — `.saverow` | Form commit rows. |
| `ActiveFilterChip` | Primitive | `@/components/ui` | Removable applied-filter chip: a black pill (an applied filter is a chosen thing) with the filter's words and a × that clears it. — `.chip--x` | The row of filters applied to a search (Marketplace). |
| `Alert` | Primitive | `@/components/ui` | Notice plate — icon column, bold head, body; `after` holds anything that follows the body (a list, a link, a second note). — `.alert` | Inline notices; `live` when the reader must act, `warn` for held money and due work, `ok` for confirmation. *Not for:* Action results inside forms — that's ResultNote. |
| `AppShell` | Primitive | `@/components/ui` | The one frame every page sits in (PRD N-1 to N-7, DESIGN.md "Layout"): the side menu signed in (232px, or 72 folded to its seven icons with an empty top, Selling a plain link; folded by itself from 901 to 1180px; the black pill travels to the page you are on; Selling folds; the member and List a part at its foot), the top bar, the content column, and the phone's bar of icons at 900px and down. Signed out there is no side menu and the top bar is the public header. | Product route-group layouts. *Not for:* Docs and marketing surfaces, which own their chrome. |
| `AttentionText` | Primitive | `@/components/ui` | Words inside running text that are waiting on the member ("2 received open"). Keeps the sentence's own type and only marks the words. — `.microlabel--live` | A count or state in a page's summary line that needs the member. *Not for:* A label on its own line: that is `SectionLabel variant="attention"`. |
| `Avatar` | Primitive | `@/components/ui` | A person: their photo, or the first letter of their name when they have none (one rule everywhere, `initialOf`), always in a circle. Sizes xs 24 · s 32 · sm 40 · md 48 · ml 56 · lg 64 · xl 88. Decorative unless `alt` is given, since a name usually stands beside it. — `.monogram` | Every member's face. A part's photo goes through Media as a rounded square. |
| `Badge` | Primitive | `@/components/ui` | The one badge system: `variant="kind"` is a neutral outline (+ icon); `variant="state"` is a tint whose tone is colour only for real state (neutral for plain facts like Used / Grade B, muted for a note that is not news, emphasis for a role worth singling out). `href` makes it a link to what it marks; `as` makes it a line or a list item of its own. — `.chip.chip--kind / .chip--state / .chip--ok / .chip--live / .chip--warn / .chip--info / .chip--danger / .chip--spent` | A card's condition or grade, a listing's sold/live state, a saved or failed notice, anything that labels what a thing is or what state it is in. *Not for:* Order/offer lifecycle — StatusChip. Filters — FilterLink/ActiveFilterChip. |
| `Block` | Primitive | `@/components/ui` | The raised box that holds one section of a page. `quiet` sinks it for secondary content; `href` makes the whole box a link that lifts on hover; `reveal` / `stagger` bring it in with the page's entrance motion. — `.tile / .tile--deep / .tile--hover` | Any boxed section: a form section, a summary beside a list, a settings group, a figure on a dashboard. *Not for:* A thing someone browses or buys — use the card family (PartCard, CarCard). A row in a list — ObjectRow. |
| `BottomNav` | Primitive | `@/components/ui` | The phone's bar of icons (N-7), fixed to the bottom edge at 900px and down, clear of the safe area. Icons only, each named for a screen reader; a dot under the one you are on. One item may be `primary`: the one black pill (List a part, with a plus; Sell when signed out). An item can carry the red unread dot (Messages). Stands down while the keyboard is up and wherever another bottom surface (buybar, savebar, chatbox) owns the edge; `hidden` takes it off focused screens. — `.bnav` | Via AppShell only, fed from BOTTOM_NAV / BOTTOM_NAV_PUBLIC in nav-routes.ts. *Not for:* Page-level actions (MobileActionBar) and in-page section switching (SheetTabs). |
| `BottomSheet` | Primitive | `@/components/ui` | Compact bottom sheet; keeps children mounted; dissolves inline ≥ its breakpoint. On phones it adds a quiet dismiss word (`closeLabel`, default Done) under the content; pass `closeLabel={null}` when the content already ends in its own Done/Cancel so the two never stack. — `.bsheet` | Compact-width pickers and refinements. |
| `Breadcrumb` | Primitive | `@/components/ui` | Where a page sits, as a short line of links above it ("Marketplace / Performance"): the earlier links grey, the last black. With `back`, one link drawn as a way back ("← Back to results"). `quiet` keeps every link grey, above a title that already says where you are. — `.crumbs` | Above a detail page that belongs to a place (a part in its category), and the way back to the results a page was opened from. *Not for:* A page's title (Statement, PageHead) or tabs between sibling views (SheetTabs). |
| `Button` | Primitive | `@/components/ui` | The canonical action — `.btn` variants plus a defined loading state. Every variant is a 44px pill in the control type, sentence case as written, and gives under a press. `live` is the black pill, the next thing to press; `default` is grey; `ghost` is outlined; `destructive` is a grey pill whose words say what ends (red is never a button); `quiet` has no fill until hovered. Inside the panel the pills turn over with it. — `.btn / .relbtn` | Every button. One `live` action — one black pill — to a view; the rest are grey. Where a component takes a class for its own trigger (ConfirmDialog `triggerClassName`), pass `buttonClass(variant)`. |
| `ButtonLink` | Primitive | `@/components/ui` | The action contract as a real link. — `.btn` | CTAs that navigate — keeps middle-click/new-tab semantics. |
| `CategoryShape` | Primitive | `@/components/ui` | The solid shape of one of the six categories: a cross, an eight-sided nut, a square, a flat-topped round, five bars, a disc. The only solid icons in DRVN. | Beside a category's name, keyed by its catalogue slug ("engine"). It takes the colour of the words beside it, so a chosen category's shape is black. *Not for:* Any other icon (every other icon is a line), or a shape with no name beside it where the name fits. |
| `ChatComposer` | Primitive | `@/components/ui` | Conversation reply box — auto-growing field, optional photo button, one Send, pinned to the viewport bottom. — `.chatbox` | Replying in a person-to-person conversation. The feature holds the draft, uploads and send action; slots above/below carry topic, pending photos and the result. *Not for:* Q&A boxes — MessageComposer. |
| `Checkbox` | Primitive | `@/components/ui` | Live-accent square checkbox with its label as one touch target. With `error` it takes a field's place: the error shows under it and is tied to it. — `.sq` | Boolean options; a statement that must be ticked to go on (`error`). |
| `ChosenPiece` **[internal]** | Primitive | `@/components/ui` | The black piece under the chosen chip or tab. It finds the one chosen sibling by its state and slides there on the shared spring when the choice moves, across wrapped lines and inside a sideways scroll; with none or several chosen it stands down and each chosen sibling draws its own black. A cut with reduced movement. — `.chosen-piece` | Drawn by FilterGroup, SheetTabs and SellingNav as the first child of their row. `remember` names a row each page draws afresh, so the piece slides on from the page before. *Not for:* Placing it on a page, or in a row of toggles where several can be chosen at once (it stands down there anyway). |
| `ColumnWall` | Primitive | `@/components/ui` | A list laid in columns with no gaps under its shorter tiles: each tile goes into the shortest column, in the order given. Placement only adds, so tiles added later move nothing already placed; they rise into place and their photos fade up when loaded. | A long ranked list of tiles of different heights that grows as the member scrolls (Home's wall of parts). Give `items` keyed by what each tile is. *Not for:* A short list or one whose tiles are all one height (use a grid, as PartGrid), a list read across in rows, or tiles that are not one kind of thing. |
| `ComboField` | Primitive | `@/components/ui` | Searchable single-select (ARIA combobox) in the field contract: ranked options, keyword matching (aliases), optional footer escape hatch. — `.field / .ctl / .combo` | Choosing one option from a ranked list too long for Select — vehicle makes/models. *Not for:* Short fixed lists (Select) and free-text with suggestions (TextField + datalist). |
| `ConfirmDialog` | Primitive | `@/components/ui` | Destructive confirmation with optional type-to-confirm gate. | Deletes and irreversible actions. |
| `Countdown` | Primitive | `@/components/livesheet` | H:MM:SS countdown from an absolute expiry; server-authoritative. | Offer/order expiry windows. |
| `CountedField` | Primitive | `@/components/ui` | Controlled input/textarea with a live character counter. — `.field__count` | Length-limited titles and bios. |
| `CurrentFilter` | Primitive | `@/components/ui` | A filter in force that has no chip of its own in the row, drawn as a selected chip that cannot be pressed. — `.fbtn.is-on` | A status reached from a link elsewhere, shown at the end of the filter row so the list explains itself. *Not for:* A filter that can be chosen in the row — FilterLink. |
| `CursorPagination` | Primitive | `@/components/ui` | Ghost "← Newest" / "Older →" links for a list read from a position; renders nothing when the list fits one page. | Lists that can grow without bound and page from where the last page ended (src/lib/page-cursor.ts): each Saved section. *Not for:* A list with page numbers and a total — that is Pagination. |
| `DangerPanel` | Primitive | `@/components/ui` | The panel set apart for one action that cannot be undone: warning label, what it removes, then the action. — `.undrawn` | Deleting a car, closing an account — the one irreversible action on a page, behind a confirm step. *Not for:* Ordinary destructive buttons in a list — Button variant="destructive" or a confirm dialog. |
| `DataRow` | Primitive | `@/components/ui` | Ruled baseline row (`.bline`) — read-only value row or labelled control row, with an optional trailing action (`end`). — `.bline` | Settings-style label/value and label/control lines, and build-sheet lines whose trailing slot carries a state chip or a 'Sell it' action. *Not for:* Full form fields with hints/errors — that's the `.field` family. |
| `Deck` | Primitive | `@/components/ui` | Blocks laid out together on a page with the page's gap between them and a runway under the last. `layout`: stack (default), split (a wide column and a narrower one, one column on a phone), figures (four MetricCards across), figures-five. — `.deck` | Every run of Blocks on a page, and the form a page's sections live in (`as="form"`). *Not for:* A grid inside one block — that is the block's own layout. |
| `Dialog` | Primitive | `@/components/ui` | The sheet dialog — focus management, escape/backdrop dismissal, and a quiet Close in the panel's top-right corner (`.dialogbox__close`), never on the scrim below it. | Modal editing/confirmation surfaces. *Not for:* Laying out the panel by hand — put DialogPanel inside it, and DialogActions at its foot. |
| `DialogActions` | Primitive | `@/components/ui` | The buttons at the foot of a dialog: side by side, stacked full width on a phone. — `.sheet__actions` | The confirm and cancel row of a DialogPanel. *Not for:* A form's save row on a page — that is ActionFooter. |
| `DialogPanel` | Primitive | `@/components/ui` | The panel inside a Dialog: the one dialog width, the raised plate and its padding. — `.sheet` | Inside every Dialog that holds a heading, a body and buttons. *Not for:* A BottomSheet — it draws its own panel. |
| `Disclosure` | Primitive | `@/components/ui` | Text that opens more below it: a native details element whose summary reads as a text link. | An optional, secondary form or detail ("Shipping it yourself instead?", an admin payload). *Not for:* Primary content, or a choice between views: use tabs. |
| `DropZone` | Primitive | `@/components/ui` | Click/drag file target with busy state and keyboard support. — `.drop` | Every upload entry point (pair with lib/media-upload's uploadImages). |
| `EmptyState` | Primitive | `@/components/ui` | The undrawn grey block — the page's icon on a raised circle (no `icon`, no mark), title, body, optional action; `reveal` brings it in with the page. `hero` draws it taller when it is the page's whole content. — `.undrawn` | Every empty collection or missing object. |
| `FactGrid` | Primitive | `@/components/ui` | A few facts about one thing as small raised tiles, a grey label over the value: Category, Ships from, Brand, Part number. Two across on a phone, three from 768px. A fact with no value is left out; with none it draws nothing. — `.factgrid` | The short facts on a detail page (a part's category, where it ships from, its brand and miles). *Not for:* A ruled settings list (DataRow), money lines (SummaryLine), a large figure (MetricCard, Readout), or a count of parts. |
| `FactText` | Primitive | `@/components/ui` | A fact at reading size — a price, a car's name, a count — in Sans with figures that line up; the part in `<b>` is the value, in ink. `size="giant"` is the one big figure a page leads with (a part's asking price). — `.kv / .num-giant` | A line of facts in a block or a row. *Not for:* Labelled rows of values (DataRow, KeyValueTable) and a figure in a card (MetricCard). |
| `FieldError` | Primitive | `@/components/ui` | The red line that says what is wrong. It announces itself (role="alert") unless a role is passed; draws nothing when empty. — `.field__err` | An error under a control or a form that the labelled fields do not draw for you. *Not for:* A field's own error — pass `error`. A line that is always there and changes between a note and an error — FormStatus. |
| `FieldGroup` | Primitive | `@/components/ui` | A set of choices under one name: a fieldset with its legend, the choices, then an error and a hint, all tied to the group. — `.field (fieldset)` | Radios or checkboxes that answer one question (Unit, Style, the condition checklist). *Not for:* One control — TextField, Select, Checkbox. |
| `FieldHint` | Primitive | `@/components/ui` | The small line under a control that says what to enter. A paragraph by default; `as` makes it a span, div or legend. — `.field__hint` | A hint that sits apart from a labelled field (in a section, under a choice group). The labelled fields draw their own from `hint`. *Not for:* A hint for a TextField, Select, TextArea, FieldGroup or Checkbox — pass `hint`. |
| `FieldRow` | Primitive | `@/components/ui` | Fields side by side: two to a row, one to a row on a phone. — `.field--row` | Short fields that belong together (city and postcode, first and last name). *Not for:* Fields that each need the full width. |
| `FieldSuccess` | Primitive | `@/components/ui` | The green line that confirms something worked (a saved value, a found code). — `.field__ok` | A confirmation under a control or a form. *Not for:* A field's own confirmation — FormField `ok`. |
| `FilterButton` | Primitive | `@/components/ui` | Filter as a button. `pressed` for a toggle; `selected` for a chip that opens something (a sheet of categories) and shows whether its filter is set. — `.fbtn` | Client-side filters, and the chip that opens a filter sheet. |
| `FilterCount` | Primitive | `@/components/ui` | The count on a filter chip or tab, in the chip's own colour. `live` keeps the meaning only: a count is never red. — `.n` | A count the chip's own `count` cannot draw: an unknown count ("?"), a number with its own label, a zero that must show. *Not for:* A plain number on a FilterLink or FilterButton — pass `count`. |
| `FilterGroup` | Primitive | `@/components/ui` | Labelled filter cluster: grey pills, the chosen one black, and when one is chosen the black piece slides to the new choice (ChosenPiece). `stack` is the first of two tiers and `sub` the second; `scroll` rows scroll sideways on phones and drop the leading label below 640px; `fit` is for a short, fixed set of segments that must all be visible on a phone — equal columns, icon over word, never a sideways scroll. `tiles` lays FilterLink tiles three across, with a plain chip ("All parts") across the whole row above them; `sticky` stays under the top bar while the page scrolls, on its own background to the page gutter, with no line under it; `lead` is room at its start for one control of the page's own (Home's "whose parts" button), kept in view when the row scrolls sideways; `question` opens a row that asks ("Shopping for a vehicle?") at body size, where `label` names. `as="nav"` when the chips move between sections. — `.filters` | Filter bars. |
| `FilterLabel` | Primitive | `@/components/ui` | The name at the start of a row of filters. — `.filters__label` | A row that is not a FilterGroup: the applied filters, the category list, the filter sheet. *Not for:* A FilterGroup — pass `label`. |
| `FilterLink` | Primitive | `@/components/ui` | GET filter as a link. `tile` is a category tile: the category's shape (CategoryShape) over its name in a raised rounded square, black when chosen, for a FilterGroup `tiles`. — `.fbtn` | Stateless filters; the six category tiles (Marketplace, its category sheet). |
| `Finder` | Primitive | `@/components/ui` | The search instrument: the SearchField owning its row, optional Clear, refinements beneath. — `.finder` | Any GET search with refinements (Saved, Messages). No Search button — Enter submits. |
| `FinderClear` | Primitive | `@/components/ui` | Finder's clear control. | Inside Finder. |
| `FinderLabel` | Primitive | `@/components/ui` | Finder's mono label. | Inside Finder. |
| `Foot` | Primitive | `@/components/ui` | The ruled page foot. — `.foot` | Bottom of full pages. |
| `FormField` | Primitive | `@/components/ui` | Labelled field wrapper — label, hint, error (role=alert), ok, and `status`: a stable polite live region for checks that run against the value ("Checking…", "✓ Available"); aria wiring for all of them. — `.field` | Custom controls the family doesn't cover (wire aria via fieldDescribedBy). |
| `FormPage` | Primitive | `@/components/ui` | The column a page made of one form sits in: listing a part, editing a listing, importing one. | A page whose whole job is one form. *Not for:* A form inside a larger page — put it in a Block. |
| `FormSection` | Primitive | `@/components/ui` | Numbered form section tile — mono step numeral, heading, hint. | Long editing workflows (Sell, editors). |
| `FormStatus` | Primitive | `@/components/ui` | A line under a form that is always on the page, so screen readers hear each change: hidden while empty, a note or an error when it has words. — `.field__err / .spec-note` | The result of a form that can fail more than once (a payment, a reset link) where the error comes and goes. *Not for:* A one-off error — FieldError. |
| `Gallery` | Primitive | `@/components/ui` | A part's photos: one photo at the stage radius, framed 4:3, or square when the cover photo's stored size says it is square or upright (`photoShape`, as on the part card), with a "1 / 12" counter in its corner, and under it the thumbnails as a sideways strip on a Ruler (64px squares, the shown one outlined in ink). The photo opens the full-screen lightbox. — `.gallery` | The part page's photos. *Not for:* A car's photos on its build page (VehicleGallery), or words over a photo. |
| `GalleryLightbox` | Primitive | `@/components/ui` | Full-screen lightbox with keyboard navigation. | Expanding gallery/vehicle media. |
| `HiddenField` | Primitive | `@/components/ui` | A value a form sends that nobody sees or edits (an id, a key). | Every hidden input. |
| `Icon` | Primitive | `@/components/ui` | The stroke icon set. | Any inline icon; never ad-hoc SVGs. |
| `KeyValueTable` | Primitive | `@/components/ui` | Ruled key/value spec table. — `.spec` | Spec sheets (wheels & tires, dimensions). |
| `KindBadge` | Primitive | `@/components/ui` | Badge variant="kind" for the two kinds a card can be: Build and For sale. — `.chip.chip--kind + .chip__ico` | Every card that says what it is: mosaic cells for a build or a part. *Not for:* Colouring a kind — kind is never a state. |
| `LinkCue` | Primitive | `@/components/ui` | Words on a card that is itself one link ("View build →"). Reads as a text link, but is a span so the card keeps a single link. — `.jumplink` | Inside a card whose whole surface is a Link. *Not for:* Anywhere the words are the link themselves: use `TextLink`. |
| `LiveDim` | Primitive | `@/components/livesheet` | The drafting leader line with a measured value; live and blank variants. — `.livedim` | Measured facts on tiles and sheets. |
| `LivesheetBar` | Primitive | `@/components/ui` | The top bar (64px; 56 on a phone). One search to a page, labelled “Search parts”: a field from 901px (on the Marketplace it is that page's search, and the page's own field is not drawn), and on a phone a button that opens the field over the bar, not drawn where the page has its own search. Cart for everyone, bell and saved for members, counts in black, the theme switch. Signed out it is the public header, a rounded bar of its own colour floating over the page's top: wordmark, search, then Marketplace, Sell, the icons, Sign in and a grey Join DRVN on the right. On a phone the round menu button opens the phone menu, a drawer from the left that pushes the page aside and dims it, and closes with a press on the page, Escape, a sideways drag to the left or a new page (a cut with reduced motion): the member (or Join DRVN and Sell my parts), every section in two tones, the theme, Log out (a form POST to /logout) and List a part. — `.bar` | Via AppShell / group layouts only. |
| `Media` | Primitive | `@/components/ui` | Optimized image plate with role-based `sizes` presets and the undrawn no-photo fallback. | Every product image. Pick a `role` (hero/card/row/thumb/avatar…). *Not for:* Raw <img> tags anywhere. |
| `Menu` | Primitive | `@/components/ui` | A button that opens a short list where one tap chooses and closes. The opener is whatever the caller draws (a photo, an icon, a chevron), named by `label`. `form="choice"` rows are menuitemradio, the chosen one black; `form="actions"` rows are menuitem. Each row is a link or an action, with an optional picture; long words wrap. Arrows, Home and End move; Enter and Space choose; Escape closes and returns to the opener; Tab closes. Placed under its opener inside the screen, and scrolls inside itself when the list is taller than the room below. Opens and closes through the same hook as FilterPopover. — `.menu` | Home's whose parts once the band has scrolled away; a member's Profile, Report and Block in Messages. *Not for:* A filter with fields and Apply (FilterPopover), or a choice that should stay on screen (FilterGroup). |
| `Message` | Primitive | `@/components/ui` | One annotation-style message — sender line, body, meta; `me` right-tones the rule. — `.msg` | Listing Q&A, where a message is a public note with a sender line. Features decide what `me` means. *Not for:* Private conversations between two people — use MessageRun + MessageBubble. |
| `MessageBubble` | Primitive | `@/components/ui` | One message block inside a MessageRun — text, up to four photos, or both. — `.bubble / .bubble--photos` | Every message in a MessageRun. Photos are resolved URLs (signed, for private buckets); each opens full size. |
| `MessageComposer` | Primitive | `@/components/ui` | The one-line send row — hidden fields, `.ctl` input, submit; block variant for the Q&A ask box. — `.composer__row / .composer` | Q&A ask/reply rows. The owning feature supplies action + pending; `submitDisabled` holds the send back until the row is ready. *Not for:* Replying in a conversation — use ChatComposer (multi-line, photos, pinned). |
| `MessageRun` | Primitive | `@/components/ui` | Consecutive messages from one side of a conversation under a single meta line (who · time · about tag); `me` aligns right. — `.msgrun` | Person-to-person conversations (/messages, the offer page preview). The feature groups messages into runs. *Not for:* Public Q&A — use Message. |
| `MessageThread` | Primitive | `@/components/ui` | Discussion container (`.thread`) — annotation-style rows. `live` (with a `label`) makes it a polite, named `role=log`, so rows that arrive are announced; keep a live thread mounted while empty so the first one is too. — `.thread` | Public discussion: listing Q&A, a short message preview on an order/offer page; `live` for a thread that grows while you watch (the agent chat). *Not for:* A person-to-person conversation — that is MessageRun/MessageBubble/ThreadEvent inside `.convthread` (/messages). |
| `MetadataTags` | Primitive | `@/components/ui` | Wrapping row of plain chips. — `.chip` | Tag lists. |
| `MetricCard` | Primitive | `@/components/ui` | KPI tile — microlabel, giant numeral, measured LiveDim line, floor-pinned footer link. With nothing to count pass the real zero ("0", "$0") and `blank`: a dim figure reads as a settled answer, where a dash read as loading. — `.tile + .num-giant` | Figure decks (Deck layout="figures"); calculations stay with the feature. `href` makes the card a door to what it counts, with an arrow in its corner; `valueTitle` gives the exact figure when the value is rounded. |
| `MobileActionBar` | Primitive | `@/components/ui` | Pinned bottom action bar (buybar) for compact widths: the total on the left, the page's main buttons on the right, raised with the floating shadow. `phone` takes it away with the phone's frame (from 901px); `tucked` slides it away and out of reach while the page's own buttons are on screen; `testId` names it for tests ("buy-bar" on the part page). The page keeps room above it of the bar's own measured height plus 16px. — `.buybar` | Primary commerce actions on the part page, the cart and checkout. One bottom surface per route. |
| `MotionPolicy` | Primitive | `@/components/ui` | App-level Motion for React policy: with reduce motion on, every Motion animation is a cut. The movement values live in `src/lib/motion`. | Mounted once in the root layout. Never nest a second one. *Not for:* Per-feature MotionConfig overrides — the global policy is the contract. |
| `Note` | Primitive | `@/components/ui` | A short note set under what it explains, over a soft rule that runs the full width: how a fee is worked out, what happens next, a section's small print. `plain` drops the rule inside a block. Words in `<b>` stand out in ink. — `.spec-note` | The closing note of a block or a dialog. *Not for:* A field's hint (FieldHint, or the field's `hint`) and a warning (Alert). |
| `ObjectRow` | Primitive | `@/components/ui` | The `.order` dense row — leading media plate, then one text column (name over dim meta), trailing actions — inside `.rowlist`. With `meta` set, title and meta stack as a single column at every width; never nest meta spans inside `title` (they inherit its weight). — `.order / .rowlist` | Any object in a dense collection (saved items, cart lines, inbox rows, task rows). *Not for:* Marketplace browsing — that's the mosaic card family. Sortable tables — that's `.ledger`. |
| `PageFade` | Primitive | `@/components/ui` | The short fade when the page changes: the page that leaves fades out over the one that has arrived. Drawn by the browser's view transitions; the frame stays still. | Only in `template.tsx` files (the root one and each page group's), around `{children}`. They all have one. *Not for:* Wrapping part of a page, or a layout (a layout stays mounted, so it never fades). Movement inside a page uses `src/lib/motion`. |
| `PageFrame` | Primitive | `@/components/ui` | The centred column a page's content sits in, with the page's side margins. `width` picks how wide the reading column runs. — `.wrap / .wrap--*` | The outermost box of a page's content, inside the app frame. *Not for:* A form that is the whole page — FormPage. Two columns side by side — SplitView inside a PageFrame. |
| `PageHead` | Primitive | `@/components/ui` | Page header: mono eyebrow, display h1, dim sub line, revealed on entry. `mark` is the word or two that end the title, drawn in the accent and underlined as the head comes in. `task` is the smaller head of a page where the member is mid-job; its sub line drops on a phone unless `keepSub`. Leave `title` out when the head lays out its own heading. — `.pagehead` | The head of every page instead of hand-assembling `.pagehead` markup. |
| `PageSub` | Primitive | `@/components/ui` | The dim line under a page's title, for a head that lays itself out (a title beside actions, a line that holds a picture). `keep` holds it on a phone under a task head. — `.pagehead .sub` | A sub line inside PageHead's children when the head is not eyebrow, title and sub in order. *Not for:* A plain head — pass PageHead's `sub` (and `keepSub`). |
| `Pagination` | Primitive | `@/components/ui` | Ghost prev/next with mono page marker; renders nothing on a lone first page. `status` says something else in the middle, such as the range shown ("Showing 1–24"). | Every paginated list. (Admin's jumplink Pager is a deliberate console variant.) |
| `Panel` | Primitive | `@/components/ui` | Black, with fine vertical lines; in dark it turns over and is the one white block on the page. Whatever is inside (a Statement, buttons, a label, a Ruler, a Readout) takes its colours in both themes. | What a page leads with or ends on: the one thing it most wants you to do or know ("Sell the parts you took off"). *Not for:* More than one Panel to a page. Not for an ordinary group of things (use `Block`), an error or a notice (use `Alert`), or a list. |
| `PasswordField` | Primitive | `@/components/ui` | TextField's password sibling with a labelled reveal/conceal eye toggle; type flips client-side only. — `.field / .ctl` | Every password input — never a bare TextField type=password. |
| `PhotoAction` | Primitive | `@/components/ui` | The small round icon button on a photo being edited: move it, make it the cover, describe it, remove it. A 24px badge with a larger touch area. Alone it sits in the photo's top-right corner; `inBar` puts it in a PhotoActionBar. `photoActionClass(inBar)` gives the class for a component that takes a trigger class. — `.thumb__x` | Every control laid over an editable photo tile. *Not for:* A control beside a photo, not on it — Button. |
| `PhotoActionBar` | Primitive | `@/components/ui` | A row of PhotoActions over a photo, shown on hover and focus and always on a touch screen. `top` runs across the top edge, `second` sits below it on the right, `group` keeps a few together inside a bar. — `.thumb__ctl` | The control rows on an editable photo tile (the tile needs the `group` class). *Not for:* One action alone in the corner — PhotoAction without a bar. |
| `PhotoGrid` | Primitive | `@/components/ui` | Photos as a grid of small 4:3 tiles. `editing` gives each tile room for its PhotoActions (two across on a phone); `coverFirst` draws the first photo at twice the size. `photoGridClass` gives the class to a component that draws the grid (SortableGrid). — `.thumbs` | Evidence photos on an order or a case; the photos of a car or a part being edited. *Not for:* A part's own gallery — the listing gallery. One large photo — Media. |
| `PhotoImage` | Primitive | `@/components/ui` | A member photo drawn with next/image (or a plain <img> with `plain`) whose failure state is the no-photo plate: an unsigned member-photo URL or a link that fails to load shows the plate, not a broken image (N940). `usePhotoFallback` is the same rule as a hook; Media uses it. | Where a member photo can't sit in Media's frame: galleries, zoom views, before/after, showcase pins, editor previews at natural size. *Not for:* Anything Media covers (cards, heroes, rows, thumbs); brand assets and non-member images. |
| `PhotoTag` | Primitive | `@/components/ui` | The small mono word on a photo's corner: "Cover", "Uploading…". — `.thumb__tag` | A state of one photo in a PhotoGrid. |
| `PhotoTile` | Primitive | `@/components/ui` | One photo in a PhotoGrid. With `href` it opens the full photo in a new tab; `as="span"` sits inline; `editing` lets it show its PhotoActionBars. `photoTileClass` gives the class to SortableItem. — `.thumb` | Each photo in a PhotoGrid, and a photo about to be attached. |
| `PlainInput` | Primitive | `@/components/ui` | The native input without a label. It draws the field look itself (a box for checkboxes and radios); file, hidden, range and colour inputs get none. `unstyled` turns the look off for one that is drawn some other way. — `.ctl / .sq` | An input inside a layout the labelled fields cannot take: a row of three short inputs, a checkbox drawn inside its own label, a file picker behind a button. *Not for:* A field with a label above it — TextField, Checkbox, Radio. Never pass the field look's class by hand. |
| `PlainSelect` | Primitive | `@/components/ui` | The native select without a label; it draws the field look itself. `unstyled` turns it off for one drawn some other way (the conversation picker). — `.ctl` | A select inside a row or toolbar the labelled Select cannot sit in. *Not for:* A labelled select — Select. |
| `PlainTextArea` | Primitive | `@/components/ui` | The native text area without a label; it draws the field look itself. `unstyled` turns it off. — `.ctl` | A text area inside a layout the labelled TextArea cannot take. *Not for:* A labelled text area — TextArea. |
| `Pressable` | Primitive | `@/components/ui` | A real button with no look of its own, for a control drawn by its own recipe: a star in a rating, a swatch, an icon in a card's action row. `type="button"` unless told otherwise; `pressFeedback` adds the press movement. | Anything pressed that does not read as a button or a link. *Not for:* An action that reads as a button — Button. One that reads as a link — TextLink. |
| `Radio` | Primitive | `@/components/ui` | Radio in the square-mark language. — `.sq` | Exclusive options. |
| `RatingStars` | Primitive | `@/components/ui` | Read-only five-star display with sr-only value. — `.review__stars` | Displaying a rating. (The interactive picker is the review form's `.star-pick`.) |
| `Readout` | Primitive | `@/components/ui` | A very large figure whose digits roll, units (or cents) first, when it changes. A price is given in cents, as stored, and drawn exactly as `formatPrice` writes it: "$130", "$129.99". Padding zeros and the marks before it ("$", "-") are in the second tone. A figure it cannot draw exactly draws nothing. | A figure that is always there and never grows: a price, an offer, "2 days", "30 days". The words it belongs to sit beside it. *Not for:* A number of parts, ever (a count is a word in a sentence), a figure that can grow without limit, or several on one view. |
| `ResultNote` | Primitive | `@/components/ui` | Action outcome line — ok chip or error text, role=alert. Motion-driven enter/exit presence. | useActionState results next to a form. |
| `RowList` | Primitive | `@/components/ui` | Rows ruled one under the other inside a block: its rows lose their own plate and gain a rule between them. — `.rowlist` | A list of ObjectRows (orders, offers, jobs) in a Block. *Not for:* Rows that stand alone on the page. |
| `RowMeta` | Primitive | `@/components/ui` | The detail line under a row's name: dim, small. `tone="attention"` marks a detail that needs acting on; `tone="ok"` one that is settled. — `.order__meta` | Dates, prices, counts and other facts under a row's title. *Not for:* A state the member should notice at a glance — Badge. |
| `RowTitle` | Primitive | `@/components/ui` | The name line of a row: the thing's title, in the row's strong weight. With `href` it is a link that lights on hover. — `.order__name` | The title of a row in a list or table that is laid out by hand rather than with ObjectRow. *Not for:* A whole row — ObjectRow sets title and detail together. |
| `Ruler` | Primitive | `@/components/ui` | A row of ticks with the red needle, under a row of choices, marking the chosen one. The needle swings to a new choice on the shared spring; the ticks beside it stand taller. | Wrapped around a row of choices whose chosen one carries `aria-pressed`, `aria-selected`, `aria-checked` or `aria-current` (chips, tabs, your cars). *Not for:* More than one needle in view, a row with no chosen state, or a progress bar or a count. Red is a mark, never a surface: nothing else on the row is red. |
| `Rv` | Primitive | `@/components/livesheet` | Livesheet spring reveal, staggered per index, reduced-motion safe. Motion for React drives the animation (shared `reveal` recipe from `src/lib/motion`). | Entry reveal on page heads, tiles, cards. Pass `immediate` around a page's leading media (hero, first card) so it renders settled — a hidden hero delays the largest paint. |
| `ScrollActiveIntoView` **[internal]** | Primitive | `@/components/ui` | Scrolls the active nav item into view on mount. | Inside scrolling nav strips. |
| `SearchField` | Primitive | `@/components/ui` | The one search field: icon + native search input on a raised tile. `clear` draws its own cross while there is text: `text` empties the field, `search` also sends the form where the field shows the search in use. — `.search` | Every search input on the platform — never hand-roll `.search` markup. Enter submits. |
| `SectionLabel` | Primitive | `@/components/ui` | The short line that names what follows it: a section, a value, a group of fields. `variant` is what it is for: `label` (default), `heading` (leads a section; section size inside TileHead or `.bsec`), `attention` (waiting on the member). `as` keeps the element's meaning: span (default), p, div, legend, label, figcaption, dt. — `.microlabel, .microlabel--ink, .microlabel--live` | Every label on a page. A fieldset's legend is `as="legend"`; a label tied to a control is `as="label" htmlFor`. *Not for:* Typing `.microlabel` on a page. A whole tile heading row is `TileHead`; a field's own label is `FormField` / `TextField`. |
| `Select` | Primitive | `@/components/ui` | Native select in the field contract (platform picker on compact). — `.ctl` | Enumerated choices. |
| `ShareButton` | Primitive | `@/components/ui` | Labelled share control: the system share sheet where one exists, the clipboard elsewhere, with a "Link copied" confirmation. | Sharing a whole page where there is room for a word — a profile header (P-2), a build page. *Not for:* The icon in a card's engagement strip — CardEngagement owns that. |
| `SheetTabs` | Primitive | `@/components/ui` | URL-backed sheet tabs over the `.tabstrip` recipe: one grey segmented pill whose black piece slides to the chosen tab; on a phone it stays inside the page's edge and scrolls sideways when its tabs are wider. Arrow keys, Home and End move the choice. Optional `onChange(key)` for callers that react to the switch (e.g. hiding a rail). | Profile/car sheet sections. |
| `SidePanel` | Primitive | `@/components/ui` | A non-modal right-hand panel beside the page on desktop: the sheet plate on its side, no scrim and no focus trap, so the page stays usable. One open at a time by key (SidePanelProvider in AppShell, remembered in the `ls-panel` cookie); Esc closes it from inside and focus returns to the opener. Children mount on first open and stay mounted. — `.sidepanel` | A companion you use alongside the page: the agent (AppShell `aside`, opened by Selling's Your agent button, an object's Ask your agent, or useSidePanel().open). *Not for:* Anything that must be answered before going on (Dialog, ConfirmDialog) and compact screens (BottomSheet, or the full page; check useSidePanel().available). |
| `SidePanelProvider` | Primitive | `@/components/ui` | Holds which SidePanel is open (by key), what its opener passed, and which panels are on the page. AppShell renders it; useSidePanel() reads it (open, close, toggle, available). | Already in AppShell; render it yourself only around a shell-less surface that has a SidePanel. *Not for:* Page state of any other kind. |
| `SkeletonCardGrid` | Primitive | `@/components/ui` | The part cards' placeholder in PartGrid's arrangement (two across on a phone, as many as fit wider): raised blocks with a 4:3 photo and three lines. `head` adds the page's title lines and wrapper. | A Suspense around a page's part cards; with `head`, a card-grid route's loading.tsx. |
| `SkeletonLedger` | Primitive | `@/components/ui` | Console placeholder — pagehead + ledger ghost rows, no wrap. | Admin console loading. |
| `SkeletonPage` | Primitive | `@/components/ui` | Generic page placeholder — pagehead + rows. | loading.tsx when no closer geometry exists; pass a label naming the surface. |
| `SkeletonPdp` | Primitive | `@/components/ui` | Two-column PDP placeholder (media + purchase rail). | loading.tsx for listing detail. |
| `SkeletonRows` | Primitive | `@/components/ui` | N ghost ledger rows. — `.ghostrow` | Inside larger skeletons / list regions. |
| `SortableGrid` | Primitive | `@/components/ui` | Drag-and-drop ordering for photo strips/tile grids (dnd-kit: pointer, touch, keyboard sensors). — `.sortable--lifted` | Wrap reorderable thumbs; pair with SortableItem per cell. Keep explicit ↑/↓ controls alongside. *Not for:* Single-item or fixed-order sets. |
| `SortableItem` | Primitive | `@/components/ui` | One draggable cell inside a SortableGrid. | Only inside SortableGrid. |
| `SplitView` | Primitive | `@/components/ui` | Two columns that stack on a phone: a list of sections beside the section open (`index`), or the main content with a summary beside it (`aside`). | Settings (sections beside the open one), cart and checkout (lines beside the total). *Not for:* A grid of cards — the card family's own grids. |
| `Statement` | Primitive | `@/components/ui` | The two-tone sentence at the top of a page: grey, with the words that carry it (in `<strong>`) black. With none picked out it is all black. A car's name is ordinary text in it and wraps. | The largest thing on a page, once, at its top: what the page is, said as a sentence ("Parts for your **2022 BMW M4 Competition**"). Also the sentence in a `Panel`. *Not for:* Section headings (use `PageHead`, `TileHead` or `SectionLabel`), more than one on a page, or a count of parts as its point. Never typed in capitals. |
| `Stepper` | Primitive | `@/components/ui` | Auto-numbered workflow progress rail; live numeral on the current step. — `.steps` | Multi-step workflows (checkout). Workflow state stays with the feature. |
| `SuggestingSearchField` | Primitive | `@/components/ui` | The `.search` plate with grouped autocomplete (ARIA combobox over a `.combo` popover): parts, then sellers, then cars — two per group on phones — and a pinned “Search for …” row. Progressive enhancement on a GET search form: debounced fetch from a suggest endpoint, stale requests aborted, Enter without a selection submits. One focus ring, on the pill. Its own cross clears the text while there is some; `clear="search"` also sends the form, where the field shows the search in use. — `.search / .combo` | A search field whose short queries should surface direct destinations — the bar's search, on every page. *Not for:* Plain filter search where results are the page anyway (SearchField), and picking one option from a bounded list (ComboField). |
| `SummaryLine` | Primitive | `@/components/ui` | One line of money or terms: what it is on the left, the amount on the right in figures that line up. `total` is the line the others add up to, over a stronger rule. — `.sheet__row / .sheet__total` | Cart, checkout, order and payout summaries. *Not for:* Facts that are not a sum (DataRow). |
| `TextArea` | Primitive | `@/components/ui` | Textarea in the field contract. — `.ctl` | Multi-line input. |
| `TextField` | Primitive | `@/components/ui` | Text input in the field contract; mono prefix support ($, PN). — `.field / .ctl` | Every text input. |
| `TextLink` | Primitive | `@/components/ui` | A quiet action written as words. `href` renders Next's Link; `href` + `external` opens another site in a new tab (`nofollow` for addresses a member typed); no `href` renders a button that reads as a link. `tone` is where it sits: `default`, `quiet` (a minor action beside a row), `inline` (inside a sentence), `fine` (small and grey: a way to report, under everything else). `current` marks the chosen one in a row of links. — `.jumplink` | View all, Edit, Retry, an outside link, a link in a sentence, a row of sort or filter links. *Not for:* Typing `.jumplink` on a page, or a link styled by hand. A call to action is `Button` / `ButtonLink`. |
| `ThreadDivider` | Primitive | `@/components/ui` | Centered mono divider (day buckets). | Grouped threads. |
| `ThreadEvent` | Primitive | `@/components/ui` | A lifecycle fact inside a conversation — centred, dashed, never styled like something a person typed. — `.tevent` | Offers made/countered/accepted, shipping, dispute and return notes (`messages.kind = 'event'`). *Not for:* Anything a person wrote — that's a MessageBubble. |
| `TileHead` | Primitive | `@/components/ui` | Tile rule line — ink microlabel left, optional chip/jumplink right. `names="item"` when the head names one thing (a part in an order) rather than a section. — `.tile__head` | The head of any `.tile` section. *Not for:* Heads with bespoke inner structure — keep those raw. |
| `TitleMark` | Primitive | `@/components/ui` | The marked end of a title — accent colour with a line drawn under it as the head comes in. — `.live-word` | A heading that is not a PageHead's title but carries the same mark (the sign-in cards, a head whose title sits in a row with an action). *Not for:* A PageHead title — pass `mark`. |
| `Toast` | Primitive | `@/components/ui` | Bottom-center transient confirmation, portalled to <body>. — `.toast` | Post-action confirmations that need no reply. |
| `UnconfirmedOutcome` | Primitive | `@/components/ui` | A mutation whose Server Action response was lost — says what couldn't be confirmed and offers a reload to read the real state. | In place of a money or destructive action (label purchase, deletion, hand-off) once useRecoverableAction reports a lost response, so the action isn't offered again blindly. *Not for:* Ordinary validation or refusal errors — that's ResultNote. Safe-to-retry actions can keep their button and show the error. |
| `ValidationSummary` | Primitive | `@/components/ui` | Assertive submit-blocking error list with per-field jump links. | Above long forms on failed submit; fields keep their inline errors. |
| `WebsitePill` | Primitive | `@/components/ui` | Quiet mono external-link pill. | Profile websites. |
| `Wordmark` | Primitive | `@/components/ui` | The name, DRVN, alone (F-2), with a small round red dot after it: the one way the name is drawn. — `.wordmark` | Wherever the name appears as a mark: the side menu, the top bar, the phone menu, the sign-in page, the docs bar. Put it inside the link home; the link carries the accessible name. *Not for:* A line beside it (F-2 rules one out), a red full stop typed after the name, or the name in running text. |

### Product patterns (25)

| Component | Layer | Import from | What it is | Use it for |
| --- | --- | --- | --- | --- |
| `AccountRowList` | Product pattern | `@/components/commerce` | People as compact identity rows — avatar, name, one line of who they are, optional trailing action. — `.rowlist / .order` | Anywhere a list of members is shown: Home's Sellers to follow. *Not for:* A single member's header — that's ProfileHeader. |
| `AgentHeader` | Product pattern | `@/components/commerce` | The agent's header: "Agent" with a Beta label and one status line ("Handling offers on 3 listings · 2 need you"). Composes PageHead and Badge. — `.pagehead` | /agent, and the desktop side panel when chat arrives (A3c). *Not for:* Any other page head — use PageHead. |
| `AgentResultCard` | Product pattern | `@/components/commerce` | A result card in the agent's thread: an eyebrow (what it is), the object as an ObjectRow, and the real page it opens. Never holds a form. With `action` it's a confirm card: the exact change, then Confirm and Edit; `details` shows what the change saves that the title doesn't (DataRow lines, e.g. a link's host and full address). — `.tile / .order` | Agent replies on /agent (and the desktop side panel): listings the agent looked up, and confirm cards such as 'Update my build'; negotiation and offer set-up cards as they arrive. *Not for:* Part grids (PartCard) and offers in a conversation (OfferCard). |
| `AuthIntentDialog` | Product pattern | `@/components/ui` | Signed-out interception — explains the action in its own words (save, like, follow, offer, sell; `subject` says whether it is about a part or a build) and routes to sign in or join with the intent carried through. | Any engagement control a guest can press. |
| `CarBand` | Product pattern | `@/components/commerce` | Your cars as a line of large words with their photos, on a Ruler (DESIGN.md, "Band"): All parts, each car by its full name, then Following. The chosen one is ink with its photo in colour; the rest are grey. A car with no photo has the grey block with the garage mark. — `.carband` | Home's first step, whose parts the wall shows (PRD H-15). The caller keeps the choice (`all`, `car:<slug>`, `following`) and reads the wall. *Not for:* Filters or categories (FilterGroup), tabs between pages, or anywhere but Home. Never a count of parts. |
| `ConditionSummary` | Product pattern | `@/components/commerce` | Structured part-condition grid (grade + checklist). | PDP and sell preview condition blocks. |
| `ConversationRow` | Product pattern | `@/components/commerce` | One person in the inbox — avatar, name, when, last line, unread dot, and the deals between you as DealChips. — `.convrow` | The /messages people list (one row per person, never per deal). *Not for:* Order or offer ledgers — ObjectRow / ListingRow. |
| `DealCard` | Product pattern | `@/components/commerce` | A deal in a conversation header — part photo, "Selling · Paid", title link, price, one action. — `.dealcard / .dealstrip` | The deal strip above a conversation (active deals first, up to three). |
| `DealChip` | Product pattern | `@/components/commerce` | A deal between two people in one line — side (Buying/Selling), part, where it stands. — `.dealchip` | Inbox rows. Tone `move` = it's your turn (red), `ok` = going well, `quiet` = nothing for you to do. *Not for:* A bare order/offer status — StatusChip. |
| `FinderRefineSheet` | Product pattern | `@/components/ui` | Finder filters in a sheet at every width; optional onDismiss discards drafts and labels the close action Cancel. `actions` renders one footer row inside the sheet (quiet Reset left, Apply right) — pass it instead of stacking full-width buttons, and the sheet adds no extra Cancel. `trigger={false}` leaves the Filters button to the page (a row of its own, such as the Marketplace's sticky row), which opens the sheet through `open` and `onOpenChange`. | Finder filtering — a sliders-icon trigger ("Filters" label ≥640px, icon-only on compact) with a live count, opening the refinement sheet (bottom sheet on compact, centered dialog wider). |
| `FitLine` | Product pattern | `@/components/commerce` | The one line that says why a part is shown for a car (PRD FT-1, FT-2), in `fitLine`'s words. "Fits your …" (the seller's own listing covers the car) is black with a tick; the others are grey. With no line it draws nothing. — `.fitline` | Wherever fit is said about one part: the part card, the part page's line under the car it came off. Also a card's why-line ("You follow …") as `{ text }`. *Not for:* Writing fit words by hand, or claiming fit from anything but `fitLine` (FT-3, FT-4). What the seller listed in full belongs in the part page's fit block, not here. |
| `ListingRow` | Product pattern | `@/components/commerce` | A seller's listing as a dense ledger row — cover, title, price, and a state chip only when not live (Sold, Reserved, Paused). — `.order` | Seller-scoped lists (profile shopfront, car sheet parts). *Not for:* Marketplace browsing — that's PartCard. |
| `Mosaic` | Product pattern | `@/components/ui` | The card wall grid (`.mosaic`) for cars and members. 1×1 cards, plus 2×1 wides on the two-column phone wall; there is no 2×2 shape (it filled a phone viewport with one card). Parts for sale go in a PartGrid. — `.mosaic` | Container for MosaicCell families on browse surfaces. |
| `MosaicCell` | Product pattern | `@/components/ui` | The single card primitive — kind badge (`KindBadge`) + time, a photo plate, then a caption head (title, value, price row) and a foot anchored to the caption's floor (byline with a real avatar when `byline.avatarUrl` is set, then the car line); engagement strip pinned below. On uniform walls every plate is one 4:3 frame and cells size to content (rows stretch to align); `chip` renders a state `Badge`. The price never truncates — the detail wraps under it. — `.mcell` | Underlying anatomy for every card; compose, don't fork. Head order: title → `value` (a build's vehicle under its name, mono ink) → `price` (ink, Sans 600, tabular — never green) with `detail` (condition chip + grade) beside it when `detailBesidePrice` is set, else under it. Foot: `byline` (monogram + name, ink) → `sub` (the car: a part's source car) → `meta` (a car's own dim line). Two spacing steps: tight binds a line to the one above, group opens a new one (4/8px on phone cells, 8/16px from a 232px content box; the phone wall's 2×1 wide cell keeps the phone scale). |
| `OfferCard` | Product pattern | `@/components/commerce` | A live offer as a card — eyebrow, amount, note, and a slot for the decision buttons. — `.offercard` | Visual shell for OfferDecision, in a conversation and on the offer page. |
| `OfferRound` | Product pattern | `@/components/commerce` | One move in an offer's history: who acted (You, Your agent, Buyer, Buyer's agent), the amount and time, a muted "· via agent" on agent turns, and the viewer's own agent's reason. Stacked on phones, a row from 640px. — `.oround / .viaagent` | Inside a .rowlist on the offer page's History tile, fed by offerHistoryFromRounds. *Not for:* Live decisions (OfferCard) and conversation events (ThreadEvent). |
| `OrderPipeline` | Product pattern | `@/components/commerce` | The order lifecycle as a `.pipe` stage rail, terminal states included. — `.pipe` | Order rows and order detail. |
| `PartCard` | Product pattern | `@/components/commerce` | The part card (PRD M-14): one card wherever a part is for sale. A white block, the photo first (4:3, or square once the photo says so) with Save and Add to cart on solid round plates on its corner. **Marketplace** form: the car it came off as a link, the title, the price with the condition beside it, shipping or pickup, the fit line, the seller's photo and name with Like. **Home** form, shorter: Save on the photo; the price with Like, the title, and why it is there. — `.partcard` | Any part for sale shown as a card: the Marketplace and a shop's Parts, Home, the part page's rails, Saved, the sign-in backdrop (`inert`). The fit line takes its words from `fitLine` and the card's `fit` (the kind of evidence and which car); with no evidence it says nothing. Your own part shows Edit on the photo's corner in place of the actions. Save and Like come marked from `withViewerMarks` (one read a screen). *Not for:* A rating, a small photo of the car, a description, a count of the seller's parts, or Buy now on a card (M-14). Words or badges on the photo (only its round controls go there), or a small photo of the car. A seller's own dense list (ListingRow). |
| `PartGrid` | Product pattern | `@/components/commerce` | Part cards in rows (PRD M-15): two across on a phone; on a wider screen as many as fit, 20px apart and 24px down, each keeping its width so one card alone stays a card. A list, named for what it holds. — `.partgrid` | Around PartCards anywhere they are shown together. *Not for:* Cars or members (Mosaic, VehicleCard), or a row that scrolls sideways. |
| `PaymentModeNotice` | Product pattern | `@/components/ui` | Test-mode payments banner. | Payment surfaces while Stripe runs in test mode. |
| `ProfileHeader` | Product pattern | `@/components/ui` | Profile head — a full-width banner band (a car's cover, borrowed; a plain tile when there is none), the avatar plate overlapping its foot, then name, handle, tagline, location and website on paper, with a stats list (a zero steps back to dim) and an action cluster: Follow (compact) · Store · Share, per PRD P-2. — `.profhead / .profhead__banner / .profhead__body / .profhead__avatar / .profhead__stats` | The top of a member's profile — public (`/u/[username]`) and the owner's own (`/profile`). Pass `stats` as already-formatted label/value pairs and every action (Follow, Store, share, Edit) through `action`. *Not for:* Typesetting anything on the banner photo — the identity row sits below it so no photo can make a name unreadable. Not for car pages: the garage's focused car has its own cover recipe. |
| `SellingNav` | Product pattern | `@/components/ui` | The Selling family's own navigation where the rail isn't, drawn as tabs: a grey segmented pill whose black piece slides on from the section you came from. On phones it scrolls with the page (never pinned under the bar); at desktop widths the rail lists the same five members and it stands down. | Marketplace-family pages. |
| `StatusChip` | Product pattern | `@/components/commerce` | Order/offer lifecycle state as a Badge, its tone picked from the status (`statusTone`). — `.chip--ok/--live/--spent` | Orders, offers, and anywhere an order-family status appears. *Not for:* Any other state — Badge with a tone. |
| `VehicleCard` | Product pattern | `@/components/ui` | A car as a whole-row link: its photo, its title (year make model, from carTitle), one optional `meta` line. `row` is Home's dashboard row (3:2 photo). `source` is the car a part came off, on the part page: a raised block with a 72px square photo, a grey `label` above the name, a chevron, and `after` (the part's FitLine) inside the same block. — `.vehicle--row` | Home's Your cars (pass `href` to open the Marketplace on the car and `meta` for the parts count); a part's source car (`form="source"`, `label="Came off this car"`, `href` carrying the way back). (The Garage's management card is the feature-level GarageSheetCard.) *Not for:* Words or badges on the car's photo, or a stock picture of the model: with no photo it is the grey block with the garage mark. |
| `VehicleGallery` | Product pattern | `@/components/ui` | Asymmetric hero + supporting plates for a build's photos. | Car sheets. |

### Features (13)

| Component | Layer | Import from | What it is | Use it for |
| --- | --- | --- | --- | --- |
| `CardEngagement` | Feature | `@/features/social/card-actions` | Like · questions · share · save strip on a part or a build card (the questions link is drawn only where the card passes one); optimistic with rollback; guest → AuthIntentDialog. Each tap sets the state asked for (on/off), never a toggle. — `.cardeng` | Via the mosaic card family's engagement slot. |
| `CheckoutSteps` | Feature | `@/app/(discover)/checkout/checkout-steps` | The checkout workflow (shipping → payment), shared by cart and order checkout. | Feature-owned; the Stepper and field primitives inside it are the reusable parts. |
| `ConversationComposer` | Feature | `@/features/commerce/conversation-composer` | ChatComposer wired to sendThreadMessage — About (deal) picker, private photo upload, idempotent retries. | Feature-owned; replying in /messages. |
| `FollowButton` | Feature | `@/features/social/buttons` | Follow toggle with configurable labels. | A member's profile and rows that suggest a member to follow. Only a member can be followed, not a car. |
| `GarageSheetCard` | Feature | `@/app/(product)/garage/garage-sheet` | The Garage management sheet card (`.gsheet`) — dims, notes, orders. | Garage only. The public vehicle row is VehicleCard. |
| `ImportFlow` | Feature | `@/app/(product)/sell/import/import-flow` | The Existing Listing Importer flow (0047): URL/paste source input, honest state-driven progress, paste fallback on the same import, multi-item picker — hands off to SellForm for review. | Feature-owned at /sell/import; it composes Alert/Stepper/TextField/TextArea/Button — extend those, don't fork this. *Not for:* Any other prefill path — Garage → Sell goes through SellFormInitialValues directly. |
| `ListingCartButton` | Feature | `@/features/commerce/quick-commerce` | Add to cart on a part card: one round action that adds in place, and links to the cart once the part is in. — `.cartbtn` | PartCard's price line (Marketplace form). |
| `OfferDecision` | Feature | `@/features/commerce/offer-decision` | Accept · Counter · Pass / Accept counter · Withdraw for a live offer, by side and status. A seller never sees Accept on their own counter. | The offer page and the conversation — the same decision wherever the offer is discussed. |
| `ProfileBody` | Feature | `@/components/profile/profile-body` | The public profile's tabbed body: Overview, Garage, Parts (the member's store) and Reviews. A member with nothing to show gets the empty state on Overview. | Profile routes. |
| `ReportButton` | Feature | `@/features/moderation/report-button` | A quiet "Report …" link that opens the report dialog (reason + detail) and files to the admin review queue. Subjects: listing, user, car — the wording follows the subject ("Report this listing", "Report this build"). Guests get the sign-in explanation instead. | Listing pages, profiles, build pages and a conversation header. Never on the viewer's own content. |
| `SaveButton` | Feature | `@/features/social/buttons` | Save toggle. Full-size (label) on detail pages; `variant="icon"` is the bookmark-only form for card floors. | PDP / car sheet headers (full); marketplace and store cards (icon). |
| `SellForm` | Feature | `@/app/(product)/sell/sell-form` | The listing create/edit workflow (also used by Edit Listing). | Feature-owned; compose FormSection/ValidationSummary/fields from it, don't fork it. |
| `ThreadView` | Feature | `@/app/(product)/messages/[id]/thread-view` | One person's conversation: runs, events and day breaks in the reader's timezone, live offer decisions, the composer, live updates. | Feature-owned; its grammar is MessageRun/MessageBubble/ThreadEvent/ChatComposer. |

<!-- END GENERATED: component-registry -->

## 11 Further CSS families (src/app/styles)

Previously undocumented class families, one line each:

| Family | Purpose |
| --- | --- |
| `.buybar` | Sticky phone purchase bar fixed to the bottom edge while the real purchase controls are off-screen (desktop keeps the full rail). `.buybar--wide` carries it to 1024px for the cart, whose side column arrives at Tailwind's `lg`; `.buybar--phone` goes at 901px with the phone's frame, where the part page gains its columns |
| `.modrow` | The mods-editor line: a dense ledger row on desktop, recomposed under `sm` into a labelled record (`__head` / `__n` / `__lab` / `__foot`) via `display: contents`, so one set of controls serves both |
| `.saverow` | An editing surface's commit row — optional `__aux` action, `__status`, then the button; stacks and goes full-width under 520px |
| `.ordersum` | Checkout's phone-only compact order summary: a native `<details>` stating the total, standing in for the desktop aside |
| `.sectionnav` | Settings' section register — sideways-scrolling with gutter bleed on a phone, the sticky vertical rail from `md` up |
| `.finder` | The one search/filter recipe (tile plate) serving the marketplace, category sheets and console queues |
| `.gallery` / `.lightbox` | Interactive gallery hero + thumb strip (`.gallery__hero/__thumbs/__thumb`) and full-screen lightbox — backs `Gallery`/`GalleryLightbox` |
| `.tabstrip` | Real panel-switching tabs (car sheet, profile, garage): Plex Sans 15 (14 on phones) on a ruled baseline, the current tab inked with a 2px accent underline; counts are quiet tabular `.n`. Five tabs with counts fit a phone; the strip goes one line with a sideways scroll at ≤760px only as the overflow fallback |
| `.star-pick` | Interactive star rating — a radiogroup of buttons, not a select |
| `.jobrow` | Seller job row inside `.rowlist` (orders register) |
| `.filterchips` | Active-filter readout between the finder and results (removable `.chip--x` chips) |
| `.barbadge` | Count badge on cart/notifications — a legitimately live number in the signal colour |
| `.authswap` | Mono link row swapping between login and signup on auth pages |
| `.spec-note` | Catalog-page furniture: dim Sans 13 footnote under spec tables (sentences are never mono) |
| `.toc` | Table-of-contents link column for legal/long-form pages |
| `.prose` | Legal / long-form prose styling |
| `.shell` | The register rail layout: signed-in desktop rail + content ("the drawing's left margin") |
| `.cat-ico` | 40px category icon plate, r10 |
| `.indexlight` | The lighting (theme) switch spelled out inside the index sheet — the bar's version is icon-only |
| `.railtoggle` | Collapse/expand control for the register rail |
| `.console-nav` / `.console-main` | Admin console layer: console nav (a `.filters` compound, hidden ≤640px for the index button) and the console content column with its calmer display/stat scale |
| `.dialogbox` / `.dialogbox__close` | `Dialog`'s panel wrapper and its quiet Close in the top-right corner (the first child of the sheet keeps 56px clear for it) |
| `.carfocus--photo` / `.featbuild--photo` | The garage hero and a profile's featured build when they have a photo: a dark fade under the caption only (`--photo-scrim`, `--on-photo`, `--on-photo-dim`) — never a cream paper wash over the car |
| `.pagehead--item` | An object page's title (the listing PDP): 24–32px, 40ch measure, so the gallery starts right under it |
| `.marketplace-card__fit` / `__meta--ship` | Card lines that appear only with fitment evidence / drop out at phone-width cells |
| `.finder__actions` | `FinderRefineSheet`'s one footer row — quiet Reset left, Apply right |
| `.filters--fit` | `FilterGroup fit`: a short fixed segment set sharing one phone row, icon over word |
| `.profhead__stats .is-zero` | A zero profile stat steps back to dim at regular weight |
| `.notfound__actions` / `.notfound__search` | The 404's recovery row — search, then the two doors |
| `.landing-hero` / `.landing-close` | The landing hero capped at 56vh, and the closing "two ways in" block |
| `.storenote` | A seller's pinned store note above the store grid |

## 12 Taxonomy — which component do I use?

Layers: **CSS recipes** (`src/app/styles/`, imported in order by `globals.css`) define the visual foundations ·
**primitives** (`@/components/ui`) are the generic React contracts ·
**product patterns** (`@/components/ui` cards + `@/components/commerce`) represent
DRVN objects · **features** (routes, `src/features`) own business logic and
compose the rest. Registry: `src/components/registry.ts`.

### Cards (browsing an object)

One family, built on `MosaicCell` (`.mcell`):

- **`ListingCard`** — a listing anywhere it is browsed. `variant="shopping"` (Marketplace, Home, the store, a listing's rails): photo, title, price, condition · place, seller, 'Off my {car}', icon Save + cart. The default variant delegates to `ListingMosaicCell` (the Saved grid, the sign-in page's strip).
- **`VehicleCard`** — a vehicle as a dashboard row (Home). The Garage management card is the feature-level `GarageSheetCard` (`.gsheet`) — deliberately not shared.
- The old `FeedCard` tile deck is **gone** (no call sites).

### Rows (dense collections)

- **`ObjectRow`** (primitive, `.order`/`.rowlist`) — any object in a dense list: saved items, cart/checkout lines, task rows, payment methods. (The Messages inbox is `ConversationRow` — one row per person.)
- **`ListingRow`** (`@/components/commerce`) — a seller's listing in a seller-scoped list (profile shopfront, car sheet parts).
- **`.ledger`** — the seller register's sortable table; genuinely tabular, stays feature-local.

### Messages

Two grammars, by audience:

- **A conversation between two people** (/messages — one conversation per person since 20260928): **`MessageRun`** (consecutive messages from one side, one meta line, optional *about* tag naming the part) → **`MessageBubble`** (text and/or up to four photos) · **`ThreadEvent`** (a lifecycle fact: offer made/countered, shipped, dispute note — `messages.kind = 'event'`) · **`ThreadDivider`** (day) · **`ChatComposer`** (reply). In the inbox, **`ConversationRow`** is one person, with the deals between you as **`DealChip`**s (`move` = your turn); the conversation header shows **`DealCard`**s; a live offer is an **`OfferCard`** (wired as the feature `OfferDecision`, shared with the offer page). Run grouping, timezones, uploads, send and live refresh stay feature-local (`ThreadView`, `ConversationComposer`, `src/features/commerce/conversation-timeline.ts`).
- **Public discussion** (listing Q&A): **`MessageThread` / `Message` / `MessageComposer`** — the annotation idiom, a sender line over a ruled body. `me` = the seller in Q&A. Never use it for a private conversation, and never use bubbles for public Q&A.
- **`ResultNote`** — the ok-chip/error outcome line beside any action form.
- **`UnconfirmedOutcome`** — a lost Server Action response on money or destructive work (`useRecoverableAction` with a distinct failure message): replaces the action with "reload to check" so it is never offered again blindly. Safe-to-retry actions keep their button and show the error instead.

### Status & chips

- **`Badge` / `KindBadge`** — the one card badge system: *kind* (Build · For sale) is a neutral outline with an icon; *state* (Used · Grade B · Sold · Reserved) is a tint, with colour only for a real state. Never paint a kind green.
- **`.chip` variants** (raw or `MetadataTags`) — generic labels; `ActiveFilterChip` for removable filters. `ListingRow` shows a chip only for a non-live state.
- **`StatusChip`** (`@/components/commerce`) — order/offer lifecycle states; `OrderPipeline` for the stage rail. Payout/admin state maps are deliberate feature-local variants (different state vocabularies).

### Forms

- **Primitives**: `TextField` / `TextArea` / `Select` / `Checkbox` / `Radio` / `CountedField` (+ `FormField` for custom controls) — never hand-write `.field`/`.ctl`.
- **Composition**: `FormSection` (numbered sections), `ValidationSummary` (submit-blocking error list), `ActionFooter` (commit row), `Stepper` (workflow rail), `DataRow` (settings `.bline` lines), `DropZone` + `uploadImages` (media in).
- **Workflows stay features**: `SellForm`, `CheckoutSteps`, garage editors — compose primitives inside them, never generalize the workflow itself.

## 13 Contributing a component (and how drift is blocked)

Adding UI? The workflow is: **look it up** (registry / §12) → **compose** from
`@/components/ui` + `@/components/commerce` → only if nothing covers it, build
the new piece from existing primitives and recipes, export it from the barrel,
add a `registry.ts` entry, run `npm run docs:components`, and add an example file in
`src/components/examples` (`/docs/components` draws every shared component from
those files; `src/components/examples/types.ts` says how to write one).

Five vitest gates enforce this (`npm test`):

1. **Registry sync** — every public export has a registry entry and every entry
   resolves (`src/components/registry.test.ts`).
2. **Docs sync** — the §10 table above is generated from the registry and fails
   when stale (`src/lib/docs/registry-docs.test.ts`).
3. **Route boundaries** — routes may not import other routes' components;
   shared pieces move to `src/components` (`src/components/architecture.test.ts`).
4. **Recipe ratchet** — raw usage of component-backed recipe classes
   (`.btn`, `.field__label`, `.pagehead`, `.undrawn`, `.msg`…) in feature code
   is counted against `src/components/recipe-baseline.json` and may only
   decrease (`src/components/recipe-ratchet.test.ts`). After migrating old
   markup, lock in the lower counts with
   `UPDATE_RECIPE_BASELINE=1 npx vitest run src/components/recipe-ratchet.test.ts`.
5. **Stylesheet ratchet** — `globals.css` must import every file in
   `src/app/styles/` in filename order (import order IS the cascade), and a
   selector defined twice in the same context (same `@layer`/`@media`/
   `@container` chain) may not appear or grow: extend the first definition
   instead (`src/app/styles/styles-ratchet.test.ts`, baseline
   `styles-baseline.json`; lower it with `UPDATE_STYLES_BASELINE=1`).
