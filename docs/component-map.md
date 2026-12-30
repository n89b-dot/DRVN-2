# Component map

<!-- Generated from src/components/registry.ts and the imports in src by `npm run docs:components`. Do not edit by hand: docs/component-map.md is checked by src/lib/docs/component-map.test.ts. When this file conflicts in a merge, do not settle it by hand: take either side and run `npm run docs:components`. -->

Which component to use for what. Find the job you need, open the component, and read what it is built from, where it is used already and what it is not for. If nothing here fits, add a component to the system first (`DESIGN.md`, "Using components"). Every one is drawn with its examples at `/docs/components`.

## I need to …

- **lay out a page, head it, or bring things on screen:** [AppShell](#appshell), [AttentionText](#attentiontext), [AuthFrame](#authframe), [AuthHead](#authhead), [AuthOr](#author), [ColumnWall](#columnwall), [Deck](#deck), [Foot](#foot), [FormPage](#formpage), [Icon](#icon), [Lead](#lead), [LivesheetBar](#livesheetbar), [MotionPolicy](#motionpolicy), [Narrowing](#narrowing), [PageFade](#pagefade), [PageFrame](#pageframe), [PageHead](#pagehead), [PageSub](#pagesub), [Prose](#prose), [Said](#said), [SectionLabel](#sectionlabel), [SharedPhoto](#sharedphoto), [SplitView](#splitview), [Statement](#statement), [TileHead](#tilehead), [Wordmark](#wordmark)
- **let a person move around: a menu, tabs, filters, steps, pages of results:** [BottomNav](#bottomnav), [Breadcrumb](#breadcrumb), [CarBand](#carband), [CategoryTiles](#categorytiles), [ChosenPiece](#chosenpiece), [CurrentFilter](#currentfilter), [CursorPagination](#cursorpagination), [FilterButton](#filterbutton), [FilterCount](#filtercount), [FilterGroup](#filtergroup), [FilterLabel](#filterlabel), [FilterLink](#filterlink), [FilterPopover](#filterpopover), [Finder](#finder), [FormSectionNav](#formsectionnav), [Pagination](#pagination), [Ruler](#ruler), [ScrollActiveIntoView](#scrollactiveintoview), [SellingNav](#sellingnav), [SettingGroup](#settinggroup), [SettingRow](#settingrow), [SheetTabs](#sheettabs), [SlidingRow](#slidingrow), [SortDropdown](#sortdropdown), [Stepper](#stepper)
- **let a person do something: a button or a link:** [Button](#button), [ButtonLink](#buttonlink), [Disclosure](#disclosure), [PhotoAction](#photoaction), [Pressable](#pressable), [ShareButton](#sharebutton), [TextLink](#textlink), [TileLink](#tilelink)
- **ask for input: a field, a choice, a save row:** [ActionFooter](#actionfooter), [AddressFields](#addressfields), [CarPicker](#carpicker), [Checkbox](#checkbox), [ChoiceGroup](#choicegroup), [CountedField](#countedfield), [FieldError](#fielderror), [FieldGroup](#fieldgroup), [FieldHint](#fieldhint), [FieldRow](#fieldrow), [FieldSuccess](#fieldsuccess), [FormField](#formfield), [FormSection](#formsection), [FormStatus](#formstatus), [HiddenField](#hiddenfield), [OptionList](#optionlist), [PasswordField](#passwordfield), [PlainInput](#plaininput), [PlainSelect](#plainselect), [PlainTextArea](#plaintextarea), [Radio](#radio), [SearchField](#searchfield), [Select](#select), [SuggestingSearchField](#suggestingsearchfield), [SuggestionList](#suggestionlist), [SwitchRow](#switchrow), [TextArea](#textarea), [TextField](#textfield), [ValidationSummary](#validationsummary)
- **show a part, a car or an order as a card or a row:** [AccountRowList](#accountrowlist), [Block](#block), [CarHead](#carhead), [ListingRow](#listingrow), [NoticeRow](#noticerow), [ObjectRow](#objectrow), [Panel](#panel), [PartCard](#partcard), [PartGrid](#partgrid), [RowList](#rowlist), [RowMeta](#rowmeta), [RowTitle](#rowtitle), [StatementBlock](#statementblock), [VehicleCard](#vehiclecard), [VehicleList](#vehiclelist)
- **show a figure, a rating, a labelled value or a status:** [ActiveFilterChip](#activefilterchip), [Badge](#badge), [DataRow](#datarow), [DataTable](#datatable), [FactGrid](#factgrid), [FactLine](#factline), [FactText](#facttext), [KeyValueTable](#keyvaluetable), [LiveDim](#livedim), [MetricCard](#metriccard), [QueueRow](#queuerow), [RatingStars](#ratingstars), [Readout](#readout), [RollingFigure](#rollingfigure), [StatusChip](#statuschip), [SummaryLine](#summaryline)
- **tell a person what happened, that there is nothing here, or that it is loading:** [Alert](#alert), [DangerPanel](#dangerpanel), [EmptyState](#emptystate), [Note](#note), [PageProblem](#pageproblem), [ResultNote](#resultnote), [SkeletonCardGrid](#skeletoncardgrid), [SkeletonPage](#skeletonpage), [SkeletonPdp](#skeletonpdp), [SkeletonRows](#skeletonrows), [SkeletonTable](#skeletontable), [Toast](#toast), [UnconfirmedOutcome](#unconfirmedoutcome)
- **open something over the page: a dialog or a sheet:** [ActionDialog](#actiondialog), [AuthIntentDialog](#authintentdialog), [BottomSheet](#bottomsheet), [ConfirmDialog](#confirmdialog), [Dialog](#dialog), [DialogActions](#dialogactions), [DialogPanel](#dialogpanel), [DialogTitle](#dialogtitle), [Menu](#menu), [MobileActionBar](#mobileactionbar), [Popover](#popover), [SidePanel](#sidepanel), [SidePanelProvider](#sidepanelprovider)
- **show or upload photos:** [DropZone](#dropzone), [EditablePhotos](#editablephotos), [Gallery](#gallery), [GalleryLightbox](#gallerylightbox), [Media](#media), [PhotoGrid](#photogrid), [PhotoImage](#photoimage), [PhotoSet](#photoset), [PhotoTag](#phototag), [PhotoTile](#phototile), [QueuedPhotoFailures](#queuedphotofailures), [QueuedPhotoTile](#queuedphototile), [SortableGrid](#sortablegrid), [SortableItem](#sortableitem), [VehicleGallery](#vehiclegallery)
- **show a conversation or write a message:** [ChatComposer](#chatcomposer), [ConversationHead](#conversationhead), [ConversationRow](#conversationrow), [Message](#message), [MessageBubble](#messagebubble), [MessageComposer](#messagecomposer), [MessageRun](#messagerun), [MessageThread](#messagethread), [ThreadDivider](#threaddivider), [ThreadEvent](#threadevent)
- **show an offer, an order, a deal or the agent:** [AgentHeader](#agentheader), [AgentResultCard](#agentresultcard), [CarPill](#carpill), [CategoryShape](#categoryshape), [CategoryShapeRow](#categoryshaperow), [ConditionSummary](#conditionsummary), [DealCard](#dealcard), [DealChip](#dealchip), [FitLine](#fitline), [OfferCard](#offercard), [OfferList](#offerlist), [OfferRound](#offerround), [OfferRow](#offerrow), [OrderNext](#ordernext), [PaymentModeNotice](#paymentmodenotice)
- **show a member, their profile or who they follow:** [Avatar](#avatar), [ProfileHeader](#profileheader), [WebsitePill](#websitepill)

## Page frame

The frame every page sits in, its heading, and how things arrive on screen.

### AppShell

- **Job:** The one frame every page sits in (PRD N-1 to N-7, DESIGN.md "Layout"): the side menu signed in (232px, or 72 folded to its seven icons with an empty top, Selling a plain link; folded by itself from 901 to 1180px; the black pill travels to the page you are on; Selling folds; the member and List a part at its foot), the top bar, the content column, and the phone's bar of icons at 900px and down. Signed out there is no side menu and the top bar is the public header.
- **Use it for:** Product route-group layouts.
- **Not for:** Docs and marketing surfaces, which own their chrome.
- **Built from:** [Avatar](#avatar), [BottomNav](#bottomnav), [ButtonLink](#buttonlink), [ChosenPiece](#chosenpiece), [Icon](#icon), [LivesheetBar](#livesheetbar), [SidePanelProvider](#sidepanelprovider), [Wordmark](#wordmark)
- **Used by:** pages `(discover) frame`, `(legal) frame`, `(product) frame`
- **Import:** `@/components/ui` (Page frame)

### AttentionText

- **Job:** Words inside running text that are waiting on the member ("2 received open"). Keeps the sentence's own type and only marks the words.
- **Use it for:** A count or state in a page's summary line that needs the member.
- **Not for:** A label on its own line: that is `SectionLabel variant="attention"`.
- **Built from:** no other shared component
- **Used by:** pages `/orders`
- **Import:** `@/components/ui` (Page frame)

### AuthFrame

- **Job:** The frame of the sign-in pages, sign-up, the password reset, the emailed links and onboarding: the page's own bar on top, then the form as one white block, the page's one `<main>`. With `aside` ("For sale now") the block sits left and the aside right from 1024px; under that the block is the page, near the top on a phone.
- **Use it for:** A route group's layout for pages that are one short form a visitor meets before or just after signing in.
- **Not for:** Forms inside the product (list a part, edit a car) — FormPage under the product frame.
- **Built from:** no other shared component
- **Used by:** pages `(door) frame`, `(gate) frame`, `/onboarding frame`
- **Import:** `@/components/ui` (Page frame)

### AuthHead

- **Job:** The head of a page in AuthFrame: a Statement h1 in two tones (the words in `<strong>` in ink), one grey line under it, and an optional step ("1 of 2") above.
- **Use it for:** The heading of every page in AuthFrame.
- **Not for:** Pages in the product — PageHead.
- **Built from:** [Statement](#statement)
- **Used by:** pages `/account-deletion/[reference]`, `/admin-verify`, `/email-change`, `/login`, `/login/forgot`, `/login/reset`, `/onboarding`, `/onboarding/car`, `/signup`
- **Import:** `@/components/ui` (Page frame)

### AuthOr

- **Job:** A thin rule with "or" in it, between a sign-in form and the other way in (Continue with Google).
- **Use it for:** Between two ways of signing in.
- **Built from:** no other shared component
- **Used by:** pages `/login`, `/signup`
- **Import:** `@/components/ui` (Page frame)

### ColumnWall

- **Job:** A list laid in columns with no gaps under its shorter tiles: each tile goes into the shortest column, in the order given. Placement only adds, so tiles added later move nothing already placed; they rise into place and their photos fade up when loaded. Given a `keep` name, a Back (`restore`) draws each tile in the column it had, so a part is where the member left it.
- **Use it for:** A long ranked list of tiles of different heights that grows as the member scrolls (Home's wall of parts). Give `items` keyed by what each tile is.
- **Not for:** A short list or one whose tiles are all one height (use a grid, as PartGrid), a list read across in rows, or tiles that are not one kind of thing.
- **Built from:** no other shared component
- **Used by:** pages `/home`
- **Import:** `@/components/ui` (Page frame)

### Deck

- **Job:** Blocks laid out together on a page with the page's gap between them and a runway under the last. `layout`: stack (default), split (a wide column and a narrower one, one column on a phone), figures (four MetricCards across), figures-five.
- **Use it for:** Every run of Blocks on a page, and the form a page's sections live in (`as="form"`).
- **Not for:** A grid inside one block — that is the block's own layout.
- **Built from:** no other shared component
- **Used by:** components [ImportFlow](#importflow), [SellForm](#sellform); pages `/admin`, `/admin/agent`, `/admin/agent/members/[id]`, `/admin/orders/[id]`, `/admin/products`, `/admin/users/[id]`, `/cart`, `/fees`, `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/orders/[id]`, `/payouts`, `/protection`, `/saved`, `/selling`
- **Import:** `@/components/ui` (Page frame)

### Foot

- **Job:** The ruled page foot. `columns` makes it the site's footer: columns of links (each a full touch target tall on a phone), then the ruled line with its two ends.
- **Use it for:** Bottom of full pages; `columns` on the front door and the legal pages.
- **Not for:** A link to a page that does not exist.
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** pages `/`, `/agent`, `/cars/[slug]`, `/cart`, `/checkout`, `/garage`, `/garage/[id]/edit`, `/listings`, `/listings/[id]`, `/listings/[id]/edit`, `/notifications`, `/offers`, `/offers/[id]`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/payouts`, `/saved`, `/sell`, `/sell/import`, `/selling`, `/settings`, `/u/[username]`; also `src/features/marketplace/page-content.tsx`
- **Import:** `@/components/ui` (Page frame)

### FormPage

- **Job:** The column a page made of one form sits in: listing a part, editing a listing, importing one.
- **Use it for:** A page whose whole job is one form.
- **Not for:** A form inside a larger page — put it in a Block.
- **Built from:** no other shared component
- **Used by:** pages `/listings/[id]/edit`, `/sell/import`
- **Import:** `@/components/ui` (Page frame)

### Icon

- **Job:** The stroke icon set.
- **Use it for:** Any inline icon; never ad-hoc SVGs.
- **Built from:** no other shared component
- **Used by:** components [ActionFooter](#actionfooter), [ActiveFilterChip](#activefilterchip), [AppShell](#appshell), [Badge](#badge), [BottomNav](#bottomnav), [BottomSheet](#bottomsheet), [Button](#button), [CarPicker](#carpicker), [ChatComposer](#chatcomposer), [EditablePhotos](#editablephotos), [EmptyState](#emptystate), [FilterButton](#filterbutton), [FilterPopover](#filterpopover), [FitLine](#fitline), [FollowButton](#followbutton), [ListingCartButton](#listingcartbutton), [LivesheetBar](#livesheetbar), [Media](#media), [Menu](#menu), [OptionList](#optionlist), [PasswordField](#passwordfield), [ResultNote](#resultnote), [SaveButton](#savebutton), [SearchField](#searchfield), [SettingRow](#settingrow), [SuggestingSearchField](#suggestingsearchfield), [VehicleCard](#vehiclecard); pages `/`, `/admin`, `/admin/cases`, `/admin/settings`, `/garage`, `/home`, `/listings/[id]`, `/messages/[id]`; also `src/components/ui/search-clear.tsx`, `src/features/listings/listing-more.tsx`, `src/features/marketplace/car-menu.tsx`, `src/features/marketplace/category-index.tsx`, `src/features/marketplace/front.tsx`, `src/features/marketplace/page-content.tsx`, `src/features/marketplace/save-search-button.tsx`, `src/features/marketplace/saved-search-list.tsx`, `src/features/marketplace/shop-controls.tsx`
- **Import:** `@/components/ui` (Page frame)

### Lead

- **Job:** A page's few sentences after its statement, a size above body: 18px on a phone, 20 from 768px, weight 500 (DESIGN.md, `lead`). Words in `<strong>` are black and the rest dark grey; `firstSentence` makes a string's first sentence black. Line breaks the member typed are kept.
- **Use it for:** The owner's words about their car on its page.
- **Not for:** The line under a page title (`PageSub`), body text, or a statement (`Statement`, whose `lead` size is a statement size, not this).
- **Built from:** no other shared component
- **Used by:** pages `/cars/[slug]`
- **Import:** `@/components/ui` (Page frame)

### LivesheetBar

- **Job:** The top bar (64px; 56 on a phone). One search to a page, labelled “Search parts”: a field from 901px (on the Marketplace it is that page's search, and the page's own field is not drawn), and none on a phone, where the bar is the same on every page: the wordmark, then notifications, saved, the cart and the menu button (signed out, the cart and the menu button); Home and the Marketplace draw the field themselves, and the bottom bar reaches the Marketplace from the rest. Cart for everyone, bell and saved for members, counts in black, the theme switch. Signed out it is the public header, a rounded bar of its own colour floating over the page's top: wordmark, search, then Marketplace, Sell, the icons, Sign in and a grey Join DRVN on the right. On a phone the round menu button opens the phone menu, a drawer from the left that pushes the page aside and dims it, and closes with a press on the page, Escape, a sideways drag to the left or a new page (a cut with reduced motion): the member on one line (or the DRVN mark, then Join DRVN and Sell my parts) and Close, every section in two tones in a list that scrolls, and a foot that never scrolls: Sign out (a form POST to /logout) when signed in, on one line with the moon, the members' only theme control besides the bar's.
- **Use it for:** Via AppShell / group layouts only.
- **Built from:** [Avatar](#avatar), [ButtonLink](#buttonlink), [Icon](#icon), [Wordmark](#wordmark)
- **Used by:** components [AppShell](#appshell); pages `/`
- **Import:** `@/components/ui` (Page frame)

### MotionPolicy

- **Job:** App-level Motion for React policy: with reduce motion on, every Motion animation is a cut. The movement values live in `src/lib/motion`.
- **Use it for:** Mounted once in the root layout. Never nest a second one.
- **Not for:** Per-feature MotionConfig overrides — the global policy is the contract.
- **Built from:** no other shared component
- **Used by:** pages `root frame`
- **Import:** `@/components/ui` (Page frame)

### Narrowing

- **Job:** Narrow (DESIGN.md, Movement) for a list a row of filters narrows: while the page loads other filters the list dims; then rows that went leave first (94%, fading, 180ms), rows that stayed glide to their new places in a wave, and new rows rise 12px after them (24px with `cards`). A new page of the same list, a Back or a refresh is still.
- **Use it for:** Around the list-or-empty part of a page under its filters: Saved's parts (`cards`), My listings, Offers, Orders, Notifications, the staff queues. Rows need nothing of their own: each is known by its `data-key` or the path its first link goes to.
- **Not for:** A list that is not narrowed by filters on the same page, a table (DataTable), or the Marketplace's results (PartGrid `narrows` does that). Never nest two.
- **Built from:** no other shared component
- **Used by:** pages `/admin/cases`, `/admin/disputes`, `/admin/reports`, `/listings`, `/notifications`, `/offers`, `/orders`, `/saved`
- **Import:** `@/components/ui` (Page frame)

### PageFade

- **Job:** The short fade when the page changes: the page that leaves fades out over the one that has arrived. Drawn by the browser's view transitions; the frame stays still.
- **Use it for:** Only in `template.tsx` files (the root one and each page group's), around `{children}`. They all have one.
- **Not for:** Wrapping part of a page, or a layout (a layout stays mounted, so it never fades). Movement inside a page uses `src/lib/motion`.
- **Built from:** no other shared component
- **Used by:** pages `/`
- **Import:** `@/components/ui` (Page frame)

### PageFrame

- **Job:** The centred column a page's content sits in, with the page's side margins. `width` picks how wide the reading column runs.
- **Use it for:** The outermost box of a page's content, inside the app frame.
- **Not for:** A form that is the whole page — FormPage. Two columns side by side — SplitView inside a PageFrame.
- **Built from:** no other shared component
- **Used by:** pages `(admin) frame`, `(legal) frame`, `/`, `/agent`, `/cars/[slug]`, `/cart`, `/checkout`, `/garage`, `/garage/[id]/edit`, `/home`, `/listings`, `/listings/[id]`, `/marketplace`, `/messages`, `/messages/[id]`, `/notifications`, `/offers`, `/offers/[id]`, `/onboarding frame`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/profile`, `/saved`, `/sell`, `/selling`, `/settings`, `/u/[username]`; also `src/features/marketplace/page-content.tsx`
- **Import:** `@/components/ui` (Page frame)

### PageHead

- **Job:** Page header: mono eyebrow, display h1, dim sub line. `task` is the smaller head of a page where the member is mid-job; its sub line drops on a phone unless `keepSub`. Leave `title` out when the head lays out its own heading. `figure` puts one whole figure, its unit and a small label beside the head (a staff queue's oldest wait); on a phone it drops under it.
- **Use it for:** The head of every page instead of hand-assembling `.pagehead` markup.
- **Built from:** [PageSub](#pagesub), [Readout](#readout), [SectionLabel](#sectionlabel)
- **Used by:** components [PageProblem](#pageproblem); pages `/admin`, `/admin/agent`, `/admin/agent/members/[id]`, `/admin/audit`, `/admin/cars`, `/admin/cases`, `/admin/copyright`, `/admin/disputes`, `/admin/listings`, `/admin/orders`, `/admin/orders/[id]`, `/admin/payments`, `/admin/products`, `/admin/reports`, `/admin/settings`, `/admin/users`, `/admin/users/[id]`, `/cart`, `/checkout`, `/copyright`, `/docs`, `/fees`, `/garage/[id]/edit`, `/listings`, `/listings/[id]/edit`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/privacy`, `/protection`, `/saved`, `/sell`, `/settings`, `/terms`
- **Import:** `@/components/ui` (Page frame)

### PageSub

- **Job:** The dim line under a page's title, for a head that lays itself out (a title beside actions, a line that holds a picture). `keep` holds it on a phone under a task head.
- **Use it for:** A sub line inside PageHead's children when the head is not eyebrow, title and sub in order.
- **Not for:** A plain head — pass PageHead's `sub` (and `keepSub`).
- **Built from:** no other shared component
- **Used by:** components [AgentHeader](#agentheader), [PageHead](#pagehead), [PageProblem](#pageproblem); pages `/admin`, `/admin/agent`, `/admin/agent/members/[id]`, `/admin/audit`, `/admin/cars`, `/admin/cases`, `/admin/copyright`, `/admin/disputes`, `/admin/payments`, `/admin/products`, `/admin/reports`, `/admin/settings`, `/docs`, `/fees`, `/garage`, `/listings/[id]/edit`, `/offers`, `/order-placed`, `/orders`, `/protection`, `/sell`, `/sell/import`, `/selling`
- **Import:** `@/components/ui` (Page frame)

### Prose

- **Job:** Long text to read: Inter Tight at reading size in a 720px column, real bullets, headings with room above. Only the text's own paragraphs, lists and h2s take its type, so a notice, a row or a form inside keeps its own. `contents` builds a contents list from the text's h2s (giving an id to any without one): beside the text and held in view on a wide screen, the section being read a black pill; folded at the top on a phone with its count of sections. `foot` sits under the text, in its column, over a rule.
- **Use it for:** The policies (Terms, Privacy, Copyright), and the column the other policy pages sit in.
- **Not for:** A short explanation in a block (Note, or a plain paragraph). Settings and forms (FormPage).
- **Built from:** no other shared component
- **Used by:** pages `/copyright`, `/fees`, `/privacy`, `/protection`, `/terms`
- **Import:** `@/components/ui` (Page frame)

### Said

- **Job:** Say (DESIGN.md, Movement): words that change in place, once, when the answer is in. The new words fade up from 8px below as the old fade out over them, sooner; both stand in one place, so nothing around them moves. The first draw is still.
- **Use it for:** Words a page changes in front of the person: a status word (StatusChip and DealChip use it), a count that changes after an action ("2 waiting on you"), a list's line after a filter (Marketplace's results). Pass the text as `words`; `block` for a line of its own.
- **Not for:** Words that only differ because a new page opened (they are drawn still anyway), a figure of money or time (Readout rolls those), or a whole paragraph.
- **Built from:** no other shared component
- **Used by:** components [DealChip](#dealchip), [StatusChip](#statuschip); pages `/offers`, `/orders`; also `src/features/marketplace/results.tsx`
- **Import:** `@/components/ui` (Page frame)

### SectionLabel

- **Job:** The short line that names what follows it: a section, a value, a group of fields. `variant` is what it is for: `label` (default), `heading` (leads a section; section size inside TileHead or `.bsec`), `attention` (waiting on the member). `as` keeps the element's meaning: span (default), p, div, legend, label, figcaption, dt.
- **Use it for:** Every label on a page. A fieldset's legend is `as="legend"`; a label tied to a control is `as="label" htmlFor`.
- **Not for:** Typing `.microlabel` on a page. A whole tile heading row is `TileHead`; a field's own label is `FormField` / `TextField`.
- **Built from:** no other shared component
- **Used by:** components [AgentResultCard](#agentresultcard), [AuthIntentDialog](#authintentdialog), [CheckoutSteps](#checkoutsteps), [ConditionSummary](#conditionsummary), [ConfirmDialog](#confirmdialog), [CountedField](#countedfield), [DangerPanel](#dangerpanel), [FieldGroup](#fieldgroup), [FilterLabel](#filterlabel), [Foot](#foot), [LiveDim](#livedim), [MetricCard](#metriccard), [MobileActionBar](#mobileactionbar), [OfferCard](#offercard), [PageHead](#pagehead), [Pagination](#pagination), [SellForm](#sellform), [SettingGroup](#settinggroup), [StatementBlock](#statementblock), [ThreadDivider](#threaddivider), [TileHead](#tilehead); pages `/`, `/admin/orders/[id]`, `/admin/payments`, `/cars/[slug]`, `/cart`, `/checkout`, `/garage`, `/garage/[id]/edit`, `/listings`, `/listings/[id]`, `/messages`, `/notifications`, `/offers`, `/offers/[id]`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/protection`, `/selling`, `/settings`; also `src/features/marketplace/retrieval-error.tsx`, `src/features/marketplace/shop-controls.tsx`
- **Import:** `@/components/ui` (Page frame)

### SharedPhoto

- **Job:** A photo the browser carries from one page to the next: wrap it on both pages in a SharedPhoto with the same name (`partPhotoName(id)`) and, as the page changes, the one grows into the other and goes back the same way (React's ViewTransition, `.part-photo` in 10-unlayered-motion.css). It moves on nothing else. Without view transitions, or with reduce motion, the page simply changes.
- **Use it for:** The part card's photo on Home and the Marketplace (PartCard `share`) and the first photo on the part's page (Gallery `share`).
- **Not for:** A photo that can be on the page twice under one name (a rail, a list that repeats a part): the browser drops the whole movement.
- **Built from:** no other shared component
- **Used by:** components [Gallery](#gallery), [PartCard](#partcard), [SkeletonPdp](#skeletonpdp)
- **Import:** `@/components/ui` (Page frame)

### SplitView

- **Job:** Two columns that stack on a phone: a list of sections beside the section open (`index`), the main content with a summary beside it (`aside`), or a list beside the one thing open (`inbox`: the thing open is one white block, and what is raised inside it turns grey; with 860px of content the list sticks and scrolls on its own beside it; narrower, the route shows one with `show`, and `back` is the way to the list; `head` sits above both and, with `show="detail"`, goes when the list does).
- **Use it for:** Settings (sections beside the open one), cart and checkout (lines beside the total), Messages (people beside the conversation).
- **Not for:** A grid of cards — the card family's own grids.
- **Built from:** [TextLink](#textlink)
- **Used by:** pages `/agent`, `/cart`, `/checkout`, `/messages`, `/messages/[id]`, `/offers`, `/offers/[id]`, `/orders/[id]/checkout`, `/settings`
- **Import:** `@/components/ui` (Page frame)

### Statement

- **Job:** The two-tone sentence at the top of a page: grey, with the words that carry it (in `<strong>`) black. With none picked out it is all black. A car's name is ordinary text in it and wraps.
- **Use it for:** The largest thing on a page, once, at its top: what the page is, said as a sentence ("Parts for your **2022 BMW M4 Competition**"). Also the sentence in a `Panel`.
- **Not for:** Section headings (use `PageHead`, `TileHead` or `SectionLabel`), more than one at a page's size (a StatementBlock's `xs` is the exception), or a count of parts as its point. Never typed in capitals.
- **Built from:** no other shared component
- **Used by:** components [AgentHeader](#agentheader), [AuthHead](#authhead), [CarHead](#carhead), [ImportFlow](#importflow), [OrderNext](#ordernext), [PageProblem](#pageproblem), [ProfileHeader](#profileheader), [SellForm](#sellform), [StatementBlock](#statementblock); pages `/`, `/admin`, `/admin/agent`, `/admin/agent/members/[id]`, `/admin/audit`, `/admin/cars`, `/admin/cases`, `/admin/copyright`, `/admin/disputes`, `/admin/orders/[id]`, `/admin/payments`, `/admin/products`, `/admin/reports`, `/admin/settings`, `/admin/users/[id]`, `/agent`, `/cart`, `/checkout`, `/docs`, `/fees`, `/garage`, `/home`, `/listings`, `/listings/[id]`, `/messages`, `/notifications`, `/offers`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/protection`, `/saved`, `/sell`, `/sell/import`, `/selling`, `/settings`; also `src/features/marketplace/front.tsx`, `src/features/marketplace/just-listed.tsx`, `src/features/marketplace/page-content.tsx`, `src/features/marketplace/results.tsx`
- **Import:** `@/components/ui` (Page frame)

### TileHead

- **Job:** Tile rule line — ink microlabel left, optional chip/jumplink right. `names="item"` when the head names one thing (a part in an order) rather than a section. `as="h2"` (or `h3`) draws the label as a heading, looking the same, for sections a screen reader moves between.
- **Use it for:** The head of any `.tile` section.
- **Not for:** Heads with bespoke inner structure — keep those raw.
- **Built from:** [RowTitle](#rowtitle), [SectionLabel](#sectionlabel)
- **Used by:** components [CheckoutSteps](#checkoutsteps), [ProfileBody](#profilebody); pages `/`, `/admin/agent`, `/admin/agent/members/[id]`, `/admin/audit`, `/admin/orders/[id]`, `/admin/users`, `/admin/users/[id]`, `/agent`, `/cars/[slug]`, `/cart`, `/docs/components`, `/fees`, `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/offers/[id]`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/saved`, `/selling`; also `src/features/agent/agent-chat.tsx`
- **Import:** `@/components/ui` (Page frame)

### Wordmark

- **Job:** The name, DRVN, alone (F-2), with a small round red dot after it: the one way the name is drawn.
- **Use it for:** Wherever the name appears as a mark: the side menu, the top bar, the phone menu, the sign-in page, the docs bar. Put it inside the link home; the link carries the accessible name.
- **Not for:** A line beside it (F-2 rules one out), a red full stop typed after the name, or the name in running text.
- **Built from:** no other shared component
- **Used by:** components [AppShell](#appshell), [LivesheetBar](#livesheetbar); pages `/`, `/admin`, `/onboarding frame`
- **Import:** `@/components/ui` (Page frame)

## Moving around

Menus, tabs, filters, steps and pages of results.

### BottomNav

- **Job:** The phone's bar of icons (N-7), fixed to the bottom edge at 900px and down, clear of the safe area. Icons only, each named for a screen reader (the Marketplace's is the magnifier, named Search); a dot under the one you are on. One item may be `primary`: the one black pill (List a part, with a plus; Sell when signed out). An item can carry the red unread dot (Messages). Stands down while the keyboard is up; `hidden` takes it off checkout and the sell form, the only screens without it. Everywhere else it holds the edge, and a page's own bottom surface (buybar, chatbox) sits just above it and follows it down when it slides away. Only the reader's own scrolling slides it away.
- **Use it for:** Via AppShell only, fed from BOTTOM_NAV / BOTTOM_NAV_PUBLIC in nav-routes.ts.
- **Not for:** Page-level actions (MobileActionBar) and in-page section switching (SheetTabs).
- **Built from:** [Icon](#icon)
- **Used by:** components [AppShell](#appshell); pages `/`
- **Import:** `@/components/ui` (Moving around)

### Breadcrumb

- **Job:** Where a page sits, as a short line of links above it ("Marketplace / Performance"): the earlier links grey, the last black. With `back`, one link drawn as a way back ("← Back to results"). `quiet` keeps every link grey, above a title that already says where you are. `here` ends the trail with where you are, grey and not a link ("My listings / edit").
- **Use it for:** Above a detail page that belongs to a place (a part in its category), and the way back to the results a page was opened from.
- **Not for:** A page's title (Statement, PageHead) or tabs between sibling views (SheetTabs).
- **Built from:** no other shared component
- **Used by:** pages `/cars/[slug]`, `/garage/[id]/edit`, `/listings/[id]`, `/listings/[id]/edit`, `/sell/import`
- **Import:** `@/components/ui` (Moving around)

### CarBand

- **Job:** Whose parts, as three equal tabs in one grey pill on a Ruler (DESIGN.md, "Band"): All parts, My cars, Following. The member's cars open in a row under it only while My cars is chosen, each its own photo and its full name on two lines, the year and make over the model. My cars goes to the car last looked at, or the first. The black piece slides to the chosen tab and the chosen car (ChosenPiece), and the ruler can be slid: the tab it passes is lit, the one it is let go on is chosen.
- **Use it for:** Home's first step, whose parts the wall shows (PRD H-15). Each choice is a link: the caller gives its address (`hrefFor`) and answers a plain press in place (`onChoose`), keeps the choice (`all`, `car:<slug>`, `following`) and reads the wall.
- **Not for:** Filters or categories (FilterGroup), tabs between pages, or anywhere but Home. Never a count of parts.
- **Built from:** [ChosenPiece](#chosenpiece), [Media](#media), [Ruler](#ruler)
- **Used by:** pages `/home`
- **Import:** `@/components/commerce` (Moving around)

### CategoryTiles

- **Job:** The six categories as ways into the Marketplace: each one's solid shape over its name, three across, every tile a link to that category. `large` lays a photographed part on each shape, on the tone that keeps it visible in both themes; the part moves a little on a hover or a press. `block` sets each shape on a white block, six across; `hrefFor` carries what is already chosen, and `unavailable` dims a category with nothing for it.
- **Use it for:** The front door's categories (`large`); the Marketplace's front (`block`): one tap into a category.
- **Not for:** Choosing a category as a filter, with a chosen state (FilterPopover). The photographed parts stand for a category and are never shown as a part for sale.
- **Built from:** [CategoryShape](#categoryshape), [TileLink](#tilelink)
- **Used by:** pages `/`; also `src/features/marketplace/front.tsx`
- **Import:** `@/components/commerce` (Moving around)

### ChosenPiece

*Internal.*

- **Job:** The black piece under the chosen chip or tab. It finds the one chosen sibling by its state and slides there on the shared spring when the choice moves, across wrapped lines and inside a sideways scroll; with none or several chosen it stands down and each chosen sibling draws its own black. In a dealt row (FilterGroup `deal`) it waits until the pills have landed, the chosen pill painting its own black meanwhile, and a choice during the deal ends it at once; every other row is unchanged. A cut with reduced movement.
- **Use it for:** Drawn by FilterGroup, SheetTabs and SellingNav as the first child of their row. `remember` names a row each page draws afresh, so the piece slides on from the page before.
- **Not for:** Placing it on a page, or in a row of toggles where several can be chosen at once (it stands down there anyway).
- **Built from:** no other shared component
- **Used by:** components [AppShell](#appshell), [CarBand](#carband), [ChoiceGroup](#choicegroup), [FilterGroup](#filtergroup), [Finder](#finder), [SellingNav](#sellingnav), [SheetTabs](#sheettabs); pages `/admin`
- **Import:** `@/components/ui` (Moving around)

### CurrentFilter

- **Job:** A filter in force that has no chip of its own in the row, drawn as a selected chip that cannot be pressed.
- **Use it for:** A status reached from a link elsewhere, shown at the end of the filter row so the list explains itself.
- **Not for:** A filter that can be chosen in the row — FilterLink.
- **Built from:** no other shared component
- **Used by:** pages `/orders`
- **Import:** `@/components/ui` (Moving around)

### CursorPagination

- **Job:** Ghost "← Newest" / "Older →" links for a list read from a position; renders nothing when the list fits one page.
- **Use it for:** Lists that can grow without bound and page from where the last page ended (src/lib/page-cursor.ts): each Saved section.
- **Not for:** A list with page numbers and a total — that is Pagination.
- **Built from:** no other shared component
- **Used by:** pages `/saved`
- **Import:** `@/components/ui` (Moving around)

### FilterButton

- **Job:** Filter as a button. `pressed` for a toggle; `selected` for a chip that opens something and shows whether its filter is set; with `clear` that chip names what is chosen (after an `icon`) and ends in a × (a link back without it; `onClear` does it in place).
- **Use it for:** Client-side filters. For a chip that opens a filter's choices, FilterPopover draws it.
- **Built from:** [Icon](#icon)
- **Used by:** components [FilterPopover](#filterpopover); pages `/listings/[id]`; also `src/features/agent/agent-chat.tsx`, `src/features/marketplace/filter-choices.tsx`, `src/features/marketplace/just-listed.tsx`
- **Import:** `@/components/ui` (Moving around)

### FilterCount

- **Job:** The count on a filter chip or tab, in the chip's own colour. `live` keeps the meaning only: a count is never red.
- **Use it for:** A count the chip's own `count` cannot draw: an unknown count ("?"), a number with its own label, a zero that must show.
- **Not for:** A plain number on a FilterLink or FilterButton — pass `count`.
- **Built from:** no other shared component
- **Used by:** pages `/admin`, `/admin/orders`
- **Import:** `@/components/ui` (Moving around)

### FilterGroup

- **Job:** Labelled filter cluster: grey pills, the chosen one black, and when one is chosen the black piece slides to the new choice (ChosenPiece). `stack` is the first of two tiers and `sub` the second; `scroll` rows scroll sideways on phones and drop the leading label below 640px; `fit` is for a short, fixed set of segments that must all be visible on a phone — equal columns, icon over word, never a sideways scroll. `tiles` lays FilterLink tiles three across, with a plain chip ("All parts") across the whole row above them; `sticky` stays under the top bar while the page scrolls, on its own background to the page gutter, with no line under it; `lead` is room at its start for one control of the page's own (Home's "whose parts" button), kept in view when the row scrolls sideways; `question` opens a row that asks ("Shopping for a vehicle?") at body size, where `label` names. `as="nav"` when the chips move between sections. `segmented` is one grey pill split into two or three equal halves, the width of its column; with `hug` it is only as wide as its words, on the left (Saved · Following). `deal`: as the row appears its pills are dealt out one after another, 28ms apart from 50ms, and only pills take a turn (DESIGN.md, Movement: Unfold); the chosen piece waits until they land; `dealFrom` gives where the control that opened the row is, and each pill is dealt from that side; key the group by what it lists to deal them again.
- **Use it for:** Filter bars.
- **Built from:** [ChosenPiece](#chosenpiece), [FilterLabel](#filterlabel)
- **Used by:** pages `/`, `/admin`, `/admin/audit`, `/admin/cases`, `/admin/disputes`, `/admin/listings`, `/admin/orders`, `/admin/products`, `/admin/reports`, `/admin/users`, `/garage`, `/home`, `/listings`, `/listings/[id]`, `/notifications`, `/offers`, `/orders`, `/saved`; also `src/features/agent/agent-chat.tsx`, `src/features/marketplace/filter-choices.tsx`, `src/features/marketplace/just-listed.tsx`, `src/features/marketplace/shop-controls.tsx`, `src/features/store/store-panel.tsx`
- **Import:** `@/components/ui` (Moving around)

### FilterLabel

- **Job:** The name at the start of a row of filters.
- **Use it for:** A row that is not a FilterGroup: the applied filters, the category list, the filter sheet.
- **Not for:** A FilterGroup — pass `label`.
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** components [FilterGroup](#filtergroup)
- **Import:** `@/components/ui` (Moving around)

### FilterLink

- **Job:** GET filter as a link. `unavailable` dims a choice known to have nothing behind it: it can be reached, and does nothing.
- **Use it for:** Stateless filters; the part types in the Marketplace's Category menu; Home's categories, where the page answers a plain press itself and the address works before its script is ready.
- **Built from:** no other shared component
- **Used by:** pages `/`, `/admin`, `/admin/audit`, `/admin/cases`, `/admin/disputes`, `/admin/listings`, `/admin/orders`, `/admin/products`, `/admin/reports`, `/admin/users`, `/garage`, `/home`, `/listings`, `/messages`, `/notifications`, `/offers`, `/orders`, `/saved`; also `src/features/marketplace/category-index.tsx`, `src/features/store/store-panel.tsx`
- **Import:** `@/components/ui` (Moving around)

### FilterPopover

- **Job:** One filter as one pill: its name with a chevron while nothing is chosen; then black, with what was chosen and a × that lets it go. Pressing it opens its choices in a Popover. With `chosen` and no `clear` the pill keeps its name and turns black.
- **Use it for:** The Marketplace's row: the car, Part type, Condition, Brand, Price, Ships from, and the phone's Filters.
- **Not for:** Two or three choices that fit on the page (FilterGroup). A second row of the same filter's choices beside it.
- **Built from:** [FilterButton](#filterbutton), [Icon](#icon), [Popover](#popover)
- **Used by:** also `src/features/marketplace/shop-controls.tsx`
- **Import:** `@/components/ui` (Moving around)

### Finder

- **Job:** The search instrument: the SearchField owning its row, optional Clear, refinements beneath.
- **Use it for:** Any GET search with refinements (Saved, Messages). No Search button — Enter submits.
- **Built from:** [ChosenPiece](#chosenpiece), [SearchField](#searchfield)
- **Used by:** pages `/messages`, `/saved`
- **Import:** `@/components/ui` (Moving around)

### FormSectionNav

- **Job:** A long form's sections as a band under the top bar, on a Ruler: each name a jump link, the needle under the section on screen, a name turned black once its section is done.
- **Use it for:** Over a long form of FormSections (list a part, edit a listing), with `done` worked out by the form.
- **Not for:** A form of one or two sections, or a page's tabs (use FilterGroup or SheetTabs): it jumps within one page.
- **Built from:** [Ruler](#ruler)
- **Used by:** components [SellForm](#sellform)
- **Import:** `@/components/ui` (Moving around)

### Pagination

- **Job:** Ghost prev/next with mono page marker; renders nothing on a lone first page. `status` says something else in the middle, such as the range shown ("Showing 1–24").
- **Use it for:** Every paginated list. (Admin's jumplink Pager is a deliberate console variant.)
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** pages `/listings`, `/messages`, `/notifications`, `/offers`, `/orders`, `/saved`; also `src/features/marketplace/results.tsx`
- **Import:** `@/components/ui` (Moving around)

### Ruler

- **Job:** A row of ticks with the red needle, under a row of choices, marking the chosen one. The needle swings to a new choice on the shared spring; the ticks beside it stand taller.
- **Use it for:** Wrapped around a row of choices whose chosen one carries `aria-pressed`, `aria-selected`, `aria-checked` or `aria-current` (chips, tabs, your cars). With `at`, a gauge between two ends (an offer's counter). With `at` and `onSlide`, a slider for a row that scrolls (SlidingRow). With `slide`, the ticks are a slider too: for a short row that says what is on the page (whose parts on Home), answered when it is let go.
- **Not for:** More than one needle in view, a row with no chosen state, or a progress bar or a count. Red is a mark, never a surface: nothing else on the row is red.
- **Built from:** no other shared component
- **Used by:** components [CarBand](#carband), [FormSectionNav](#formsectionnav), [Gallery](#gallery), [ImportFlow](#importflow), [OfferDecision](#offerdecision), [SlidingRow](#slidingrow); pages `/`
- **Import:** `@/components/ui` (Moving around)

### ScrollActiveIntoView

*Internal.*

- **Job:** Scrolls the active nav item into view on mount.
- **Use it for:** Inside scrolling nav strips.
- **Built from:** no other shared component
- **Used by:** components [SellingNav](#sellingnav); pages `/listings`, `/notifications`
- **Import:** `@/components/ui` (Moving around)

### SellingNav

- **Job:** The Selling family's own navigation where the rail isn't, drawn as tabs: a grey segmented pill whose black piece slides on from the section you came from. On a phone the five are chips, the one you are on black, scrolling sideways when they don't fit and with the page (never pinned under the bar); at desktop widths the rail lists the same five members and it stands down. No counts: what waits on the seller is said on its page.
- **Use it for:** Marketplace-family pages.
- **Built from:** [ChosenPiece](#chosenpiece), [ScrollActiveIntoView](#scrollactiveintoview)
- **Used by:** pages `/listings`, `/offers`, `/offers/[id]`, `/orders`, `/orders/[id]`, `/payouts`, `/selling`
- **Import:** `@/components/ui` (Moving around)

### SettingGroup

- **Job:** A short group of SettingRows in one white block under a small label ("Account", "Selling").
- **Use it for:** Grouping SettingRows.
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** pages `/admin/agent`, `/admin/settings`, `/settings`
- **Import:** `@/components/ui` (Moving around)

### SettingRow

- **Job:** One thing in Settings: its name, what it is set to now in a grey line, and an arrow when a tap opens it. Without `href` it opens nothing (no arrow, not a link). `current` draws the row open beside the list black at desktop widths, as where you are is drawn. `control` puts a button, a figure or a state's word at the right in place of the arrow.
- **Use it for:** A list of settings read at a glance, each opening its own pane; the staff console's Settings, each row with its control or its value.
- **Not for:** Rows about a part, an order or a person — ObjectRow.
- **Built from:** [Icon](#icon)
- **Used by:** pages `/admin/agent`, `/admin/orders/[id]`, `/admin/settings`, `/admin/users/[id]`, `/settings`
- **Import:** `@/components/ui` (Moving around)

### SheetTabs

- **Job:** URL-backed sheet tabs over the `.tabstrip` recipe: one grey segmented pill whose black piece slides to the chosen tab; on a phone it stays inside the page's edge and scrolls sideways when its tabs are wider. Arrow keys, Home and End move the choice. The chosen tab's panel rises into place (DESIGN.md, Turn to); the one a page opens on, and any on the staff console, is still. Optional `onChange(key)` for callers that react to the switch (e.g. hiding a rail).
- **Use it for:** Profile/car sheet sections. The chosen tab is kept in the address; `defaultTab` names the one a page opens on with none (a shop's profile opens on Parts), which alone leaves it out.
- **Built from:** [ChosenPiece](#chosenpiece)
- **Used by:** components [ProfileBody](#profilebody); pages `/admin/cars`, `/admin/copyright`, `/admin/disputes`, `/admin/products`, `/admin/reports`, `/agent`, `/cars/[slug]`, `/garage`
- **Import:** `@/components/ui` (Moving around)

### SlidingRow

- **Job:** A row of cards that slides on a phone and is the page's own grid on a wide screen. On a phone it runs to the screen's edges, its last card plainly cut, with a Ruler under it whose needle says how far along the row is and which slides it.
- **Use it for:** The Marketplace front's part types, and its top row (`ruler={false}`: never two needles in view).
- **Not for:** Choosing one of a few things (a car, a filter), which must all be seen at once. A row of filters (FilterGroup `scroll`).
- **Built from:** [Ruler](#ruler)
- **Used by:** also `src/features/marketplace/front.tsx`
- **Import:** `@/components/ui` (Moving around)

### SortDropdown

- **Job:** A list's order: the word Sort and a dropdown that goes to the chosen order's address.
- **Use it for:** Any list a member sorts by its address (Saved parts, My listings). Give each option the address that asks for it.
- **Not for:** A menu of links for a sort (Menu), or a sort inside a search form that sends its own field (the Marketplace's own select).
- **Built from:** [PlainSelect](#plainselect)
- **Used by:** pages `/listings`, `/saved`
- **Import:** `@/components/ui` (Moving around)

### Stepper

- **Job:** Auto-numbered workflow progress rail; live numeral on the current step. `flow="row"` lays the steps side by side under short rules (where an order is).
- **Use it for:** Multi-step workflows (checkout); where an order is (OrderNext). Workflow state stays with the feature.
- **Built from:** no other shared component
- **Used by:** components [CheckoutSteps](#checkoutsteps), [ImportFlow](#importflow), [OrderNext](#ordernext)
- **Import:** `@/components/ui` (Moving around)

## Actions

Things a person presses.

### Button

- **Job:** The canonical action — `.btn` variants plus a defined loading state. Every variant is a 44px pill in the control type, sentence case as written, and gives under a press. `live` is the black pill, the next thing to press; `default` is grey; `ghost` is outlined; `destructive` is a grey pill whose words say what ends (red is never a button); `quiet` has no fill until hovered. Inside the panel the pills turn over with it. `size="s"` is a 32px pill in the small type whose invisible edge keeps a 40px reach, for an action beside larger words that must not outweigh them (Clear beside Home's sentence). `size="l"` is a 56px pill with its words a step up, for a page's one main action (Buy now, an offer's Accept). Only the pill variants have `s` and `l`: the types refuse `quiet` with them, whose recipe is not positioned.
- **Use it for:** Every button. One `live` action — one black pill — to a view; the rest are grey. Where a component takes a class for its own trigger (ConfirmDialog `triggerClassName`), pass `buttonClass(variant, className, size)`.
- **Built from:** [Icon](#icon)
- **Used by:** components [ActionDialog](#actiondialog), [CarPicker](#carpicker), [ChatComposer](#chatcomposer), [CheckoutSteps](#checkoutsteps), [ConversationComposer](#conversationcomposer), [ImportFlow](#importflow), [OfferDecision](#offerdecision), [ProfileForm](#profileform), [ReportButton](#reportbutton), [SellForm](#sellform), [ShareButton](#sharebutton), [ThreadView](#threadview); pages `/`, `/admin`, `/admin-verify`, `/admin/agent`, `/admin/audit`, `/admin/cases`, `/admin/orders`, `/admin/settings`, `/cart`, `/checkout`, `/copyright`, `/garage`, `/garage/[id]/edit`, `/home`, `/listings/[id]`, `/listings/[id]/edit`, `/login`, `/login/forgot`, `/login/reset`, `/notifications`, `/onboarding`, `/onboarding frame`, `/onboarding/car`, `/orders`, `/orders/[id]`, `/payouts`, `/profile`, `/sell`, `/settings`, `/signup`; also `src/features/agent/agent-chat.tsx`, `src/features/agent/approval-actions.tsx`, `src/features/commerce/add-to-car.tsx`, `src/features/commerce/cart-remove-button.tsx`, `src/features/commerce/message-seller.tsx`, `src/features/garage/car-identity-fields.tsx`, `src/features/marketplace/car-menu.tsx`, `src/features/marketplace/retrieval-error.tsx`, `src/features/marketplace/sentence-filters.tsx`, `src/features/marketplace/shop-controls.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Actions)

### ButtonLink

- **Job:** The action contract as a real link. The same variants and sizes as Button: `size="s"` for the pills only.
- **Use it for:** CTAs that navigate — keeps middle-click/new-tab semantics.
- **Built from:** no other shared component
- **Used by:** components [AppShell](#appshell), [AuthIntentDialog](#authintentdialog), [CheckoutSteps](#checkoutsteps), [GarageCarCard](#garagecarcard), [ListingRow](#listingrow), [LivesheetBar](#livesheetbar), [PartCard](#partcard), [ProfileBody](#profilebody); pages `/`, `/account-deletion/[reference]`, `/admin`, `/admin/agent`, `/agent`, `/cars/[slug]`, `/cart`, `/checkout`, `/email-change`, `/garage`, `/home`, `/listings`, `/listings/[id]`, `/listings/[id]/edit`, `/login/reset`, `/messages`, `/messages/[id]`, `/notifications`, `/offers`, `/offers/[id]`, `/onboarding/car`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/payouts`, `/profile`, `/saved`, `/selling`, `/settings`, `/signup`, `/u/[username]`; also `src/features/agent/agent-chat.tsx`, `src/features/agent/agent-panel.tsx`, `src/features/agent/approval-actions.tsx`, `src/features/agent/ask-agent-button.tsx`, `src/features/agent/open-agent-button.tsx`, `src/features/marketplace/results.tsx`
- **Import:** `@/components/ui` (Actions)

### Disclosure

- **Job:** Text that opens more below it: a native details element whose summary reads as a text link.
- **Use it for:** An optional, secondary form or detail ("Shipping it yourself instead?", an admin payload).
- **Not for:** Primary content, or a choice between views: use tabs.
- **Built from:** no other shared component
- **Used by:** components [ChoiceGroup](#choicegroup), [SellForm](#sellform); pages `/admin/listings`, `/admin/payments`, `/orders/[id]`
- **Import:** `@/components/ui` (Actions)

### PhotoAction

- **Job:** The small round icon button on a photo's top-right corner: take away a photo that is about to be sent. A 24px badge with a larger touch area.
- **Use it for:** The one control on a photo that has not been sent yet (a dispute's evidence).
- **Not for:** A photo being edited in place, a part's or a car's: it has one control, its menu (EditablePhotos). A control beside a photo, not on it — Button.
- **Built from:** [Pressable](#pressable)
- **Used by:** pages `/orders/[id]`
- **Import:** `@/components/ui` (Actions)

### Pressable

- **Job:** A real button with no look of its own, for a control drawn by its own recipe: a star in a rating, a swatch, an icon in a card's action row. `type="button"` unless told otherwise; `pressFeedback` adds the press movement.
- **Use it for:** Anything pressed that does not read as a button or a link.
- **Not for:** An action that reads as a button — Button. One that reads as a link — TextLink.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [ChatComposer](#chatcomposer), [FollowButton](#followbutton), [ListingCartButton](#listingcartbutton), [OptionList](#optionlist), [PhotoAction](#photoaction), [SaveButton](#savebutton); pages `/`, `/admin`, `/garage/[id]/edit`, `/orders`; also `src/features/marketplace/car-menu.tsx`, `src/features/marketplace/category-index.tsx`, `src/features/marketplace/filter-choices.tsx`, `src/features/marketplace/front-car-card.tsx`, `src/features/marketplace/save-search-button.tsx`
- **Import:** `@/components/ui` (Actions)

### ShareButton

- **Job:** Labelled share control: the system share sheet where one exists, the clipboard elsewhere, with a "Link copied" confirmation.
- **Use it for:** Sharing a whole page where there is room for a word — a profile header (P-2), a build page.
- **Not for:** A place with no room for the word: it is a labelled button, not an icon.
- **Built from:** [Button](#button)
- **Used by:** pages `/profile`, `/u/[username]`
- **Import:** `@/components/ui` (Actions)

### TextLink

- **Job:** A quiet action written as words. `href` renders Next's Link; `href` + `external` opens another site in a new tab (`nofollow` for addresses a member typed); no `href` renders a button that reads as a link. `tone` is where it sits: `default`, `quiet` (a minor action beside a row), `inline` (inside a sentence), `fine` (small and grey: a way to report, under everything else). `current` marks the chosen one in a row of links; `press` gives a link that stands on its own the 40px press area of the touch floor, drawn the same.
- **Use it for:** View all, Edit, Retry, an outside link, a link in a sentence, a row of sort or filter links.
- **Not for:** Typing `.jumplink` on a page, or a link styled by hand. A call to action is `Button` / `ButtonLink`.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [CheckoutSteps](#checkoutsteps), [GarageCarCard](#garagecarcard), [ImportFlow](#importflow), [ProfileBody](#profilebody), [QueuedPhotoFailures](#queuedphotofailures), [ReportButton](#reportbutton), [SellForm](#sellform), [SplitView](#splitview), [StatementBlock](#statementblock), [ThreadView](#threadview), [UnconfirmedOutcome](#unconfirmedoutcome), [ValidationSummary](#validationsummary), [WebsitePill](#websitepill); pages `/`, `/account-deletion/[reference]`, `/admin`, `/admin/agent/members/[id]`, `/admin/audit`, `/admin/cases`, `/admin/copyright`, `/admin/disputes`, `/admin/orders`, `/admin/orders/[id]`, `/admin/payments`, `/admin/users/[id]`, `/agent`, `/cars/[slug]`, `/checkout`, `/email-change`, `/fees`, `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/listings/[id]/edit`, `/login`, `/login/forgot`, `/login/reset`, `/messages`, `/offers`, `/offers/[id]`, `/orders`, `/orders/[id]`, `/orders/[id]/pickup`, `/payouts`, `/protection`, `/saved`, `/sell`, `/sell/import`, `/selling`, `/settings`, `/signup`; also `src/features/agent/agent-panel.tsx`, `src/features/commerce/add-to-car.tsx`, `src/features/garage/car-identity-fields.tsx`, `src/features/listings/listing-more.tsx`, `src/features/marketplace/car-menu.tsx`, `src/features/marketplace/front.tsx`, `src/features/marketplace/just-listed.tsx`, `src/features/marketplace/page-content.tsx`, `src/features/marketplace/results.tsx`, `src/features/marketplace/save-search-button.tsx`, `src/features/marketplace/shop-controls.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Actions)

### TileLink

- **Job:** A tile that is a link, drawn by its own recipe. `unavailable` is for one known to have nothing behind it: dimmed, reachable, opens nothing.
- **Use it for:** The Marketplace front's categories, part types and ways to shop.
- **Not for:** Words in a line (TextLink), a filter (FilterLink), a part (PartCard).
- **Built from:** no other shared component
- **Used by:** components [CategoryTiles](#categorytiles); also `src/features/marketplace/front.tsx`
- **Import:** `@/components/ui` (Actions)

## Forms

Fields, choices, and the save row under a form.

### ActionFooter

- **Job:** The save row — aux slot, status chip/error, actions. `floating`: a white bar at the foot of the screen while its form is on screen, the state of the work on the left and the actions on the right.
- **Use it for:** Form commit rows. `floating` for a long form whose commit would be screens away (list a part, edit a listing).
- **Not for:** A floating footer beside a MobileActionBar on the same form: one commit, one bar.
- **Built from:** [Badge](#badge), [FieldError](#fielderror), [Icon](#icon)
- **Used by:** components [ProfileForm](#profileform), [SellForm](#sellform); pages `/garage/[id]/edit`, `/settings`
- **Import:** `@/components/ui` (Forms)

### AddressFields

- **Job:** The one way to type an address, in the words and order of a US address: Full name, Address line 1, Address line 2, City, State, ZIP code, Country. A state is required where `stateRequired` says so (`src/lib/geo/address.ts`: the United States, Canada, Australia) and optional elsewhere; the server-side readers ask the same file. Each field carries the `autocomplete` token a phone fills it from. It draws fields only: the form, its button and its errors are the caller's, and `names` are the names the caller's action reads.
- **Use it for:** Anywhere an address is typed: the delivery address at checkout, the ship-from address in Settings. `names.company` adds an optional Company beside the name; leaving `names.name` out asks for no name; `nameOnly` asks for the name alone (someone collecting in person). The caller's own fields (an email, a phone) go before or after it.
- **Not for:** Writing address fields by hand, or a second rule for when a state is needed. A profile's country alone (a Select).
- **Built from:** [FieldRow](#fieldrow), [HiddenField](#hiddenfield), [Select](#select), [TextField](#textfield)
- **Used by:** components [CheckoutSteps](#checkoutsteps); pages `/settings`
- **Import:** `@/components/commerce` (Forms)

### CarPicker

- **Job:** The one way to say which car: a field over DRVN's list of cars. Nothing typed, it offers the popular makes as pills, with the rest behind "Show every make"; typing finds makes and models together, whatever the spaces, dashes or capitals, and takes a year typed with them. The make chosen stands in the field as a black pill and the list becomes its popular models, the rest behind one line.
- **Use it for:** Anywhere a car is named: Garage, a listing's fitment, the Marketplace's vehicle, the front door. The caller keeps the choice. `year` draws one year or a first and last beside it, filled when a year is typed with the car; `layout="row"` is one of several cars in a longer form, with `onRemove`. `unlisted` offers typing a car the list doesn't have; `anyModel` takes a make alone; `startOpen` has the list open on the page.
- **Not for:** Choosing among the member's own cars (ChoiceGroup rows, CarBand).
- **Built from:** [Button](#button), [FieldError](#fielderror), [FieldHint](#fieldhint), [FormField](#formfield), [Icon](#icon), [TextField](#textfield)
- **Used by:** pages `/admin/cars`, `/sell`; also `src/features/garage/car-identity-fields.tsx`, `src/features/marketplace/vehicle-filter-field.tsx`
- **Import:** `@/components/commerce` (Forms)

### Checkbox

- **Job:** Live-accent square checkbox with its label as one touch target. With `error` it takes a field's place: the error shows under it and is tied to it. `look="pill"` draws it as a grey pill row that turns black when on, with a ring at its right that fills.
- **Use it for:** Boolean options; a statement that must be ticked to go on (`error`); a filter among pills (`look="pill"`, the Marketplace's fit).
- **Built from:** [FieldError](#fielderror), [FieldHint](#fieldhint)
- **Used by:** components [CheckoutSteps](#checkoutsteps), [ImportFlow](#importflow), [SellForm](#sellform); pages `/copyright`, `/garage/[id]/edit`, `/listings/[id]`, `/onboarding`, `/settings`, `/signup`
- **Import:** `@/components/ui` (Forms)

### ChoiceGroup

- **Job:** One choice from a handful, as a form's field: real radios drawn as FilterGroup's grey pills, the chosen one black with the black piece sliding to it. `segmented` for two or three short choices as one grey pill (a unit), `tiles` for the six categories (two across on a phone, three from 901px; the shape at the top-left, the name at the foot), `rows` for a choice with a photo (a car) or with a meaning under its name.
- **Use it for:** A form's field with a handful of answers (category, condition, grade, how it ships, the source car). It posts what a select posts: with nothing chosen, the name with an empty value.
- **Not for:** Filters that change the address (FilterGroup), more than about a dozen answers (a Select), or several answers at once (Checkboxes).
- **Built from:** [CategoryShape](#categoryshape), [ChosenPiece](#chosenpiece), [Disclosure](#disclosure), [FieldError](#fielderror), [FieldHint](#fieldhint), [Media](#media)
- **Used by:** components [SellForm](#sellform)
- **Import:** `@/components/ui` (Forms)

### CountedField

- **Job:** Controlled input/textarea with a live character counter.
- **Use it for:** Length-limited titles and bios.
- **Built from:** [FieldError](#fielderror), [FieldHint](#fieldhint), [SectionLabel](#sectionlabel)
- **Used by:** pages `/onboarding`
- **Import:** `@/components/ui` (Forms)

### FieldError

- **Job:** The red line that says what is wrong. It announces itself (role="alert") unless a role is passed; draws nothing when empty.
- **Use it for:** An error under a control or a form that the labelled fields do not draw for you.
- **Not for:** A field's own error — pass `error`. A line that is always there and changes between a note and an error — FormStatus.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [ActionFooter](#actionfooter), [CarPicker](#carpicker), [Checkbox](#checkbox), [ChoiceGroup](#choicegroup), [ConfirmDialog](#confirmdialog), [CountedField](#countedfield), [FieldGroup](#fieldgroup), [FollowButton](#followbutton), [FormField](#formfield), [MessageComposer](#messagecomposer), [ProfileForm](#profileform), [QueuedPhotoFailures](#queuedphotofailures), [ReportButton](#reportbutton), [SaveButton](#savebutton), [SellForm](#sellform), [SwitchRow](#switchrow), [UnconfirmedOutcome](#unconfirmedoutcome), [ValidationSummary](#validationsummary); pages `/`, `/admin-verify`, `/admin/agent`, `/admin/cases`, `/admin/settings`, `/cart`, `/checkout`, `/docs/components`, `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/notifications`, `/onboarding/car`, `/orders`, `/orders/[id]`, `/payouts`, `/saved`, `/settings`, `/signup`; also `src/features/commerce/add-to-car.tsx`, `src/features/listings/listing-more.tsx`, `src/features/marketplace/filter-choices.tsx`, `src/features/marketplace/save-search-button.tsx`, `src/features/marketplace/saved-search-list.tsx`
- **Import:** `@/components/ui` (Forms)

### FieldGroup

- **Job:** A set of choices under one name: a fieldset with its legend, the choices, then an error and a hint, all tied to the group.
- **Use it for:** Radios or checkboxes that answer one question (Unit, Style, the condition checklist).
- **Not for:** One control — TextField, Select, Checkbox.
- **Built from:** [FieldError](#fielderror), [FieldHint](#fieldhint), [SectionLabel](#sectionlabel)
- **Used by:** components [SellForm](#sellform); pages `/listings/[id]`, `/settings`
- **Import:** `@/components/ui` (Forms)

### FieldHint

- **Job:** The small line under a control that says what to enter. A paragraph by default; `as` makes it a span, div or legend.
- **Use it for:** A hint that sits apart from a labelled field (in a section, under a choice group). The labelled fields draw their own from `hint`.
- **Not for:** A hint for a TextField, Select, TextArea, FieldGroup or Checkbox — pass `hint`.
- **Built from:** no other shared component
- **Used by:** components [CarPicker](#carpicker), [Checkbox](#checkbox), [CheckoutSteps](#checkoutsteps), [ChoiceGroup](#choicegroup), [ConversationComposer](#conversationcomposer), [CountedField](#countedfield), [EditablePhotos](#editablephotos), [FieldGroup](#fieldgroup), [FormField](#formfield), [FormSection](#formsection), [ReportButton](#reportbutton), [SellForm](#sellform), [SwitchRow](#switchrow), [ThreadView](#threadview); pages `/account-deletion/[reference]`, `/agent`, `/cart`, `/checkout`, `/email-change`, `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/notifications`, `/offers/[id]`, `/orders`, `/orders/[id]`, `/saved`, `/sell`, `/settings`, `/signup`; also `src/features/agent/agent-panel.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Forms)

### FieldRow

- **Job:** Fields side by side: two to a row, one to a row on a phone.
- **Use it for:** Short fields that belong together (city and postcode, first and last name).
- **Not for:** Fields that each need the full width.
- **Built from:** no other shared component
- **Used by:** components [AddressFields](#addressfields), [SellForm](#sellform); pages `/admin/agent`, `/orders/[id]`, `/settings`
- **Import:** `@/components/ui` (Forms)

### FieldSuccess

- **Job:** The green line that confirms something worked (a saved value, a found code).
- **Use it for:** A confirmation under a control or a form.
- **Not for:** A field's own confirmation — FormField `ok`.
- **Built from:** no other shared component
- **Used by:** components [FormField](#formfield); also `src/features/commerce/add-to-car.tsx`
- **Import:** `@/components/ui` (Forms)

### FormField

- **Job:** Labelled field wrapper — label, hint, error (role=alert), ok, and `status`: a stable polite live region for checks that run against the value ("Checking…", "✓ Available"); aria wiring for all of them.
- **Use it for:** Custom controls the family doesn't cover (wire aria via fieldDescribedBy).
- **Built from:** [FieldError](#fielderror), [FieldHint](#fieldhint), [FieldSuccess](#fieldsuccess)
- **Used by:** components [CarPicker](#carpicker), [PasswordField](#passwordfield), [ProfileForm](#profileform), [Select](#select), [TextArea](#textarea), [TextField](#textfield); also `src/features/garage/car-identity-fields.tsx`
- **Import:** `@/components/ui` (Forms)

### FormSection

- **Job:** A long form's numbered section: a white block, its number (the leading zero grey) and name at a section heading's size, a grey hint, then its fields.
- **Use it for:** Long editing workflows (Sell, editors). Give it an `id` when a FormSectionNav jumps to it.
- **Not for:** A short form of a few fields (no numbers needed), or a number that is not the section's place.
- **Built from:** [Block](#block), [FieldHint](#fieldhint)
- **Used by:** components [SellForm](#sellform)
- **Import:** `@/components/ui` (Forms)

### FormStatus

- **Job:** A line under a form that is always on the page, so screen readers hear each change: hidden while empty, a note or an error when it has words.
- **Use it for:** The result of a form that can fail more than once (a payment, a reset link) where the error comes and goes.
- **Not for:** A one-off error — FieldError.
- **Built from:** no other shared component
- **Used by:** components [CheckoutSteps](#checkoutsteps); pages `/login/forgot`, `/login/reset`, `/settings`
- **Import:** `@/components/ui` (Forms)

### HiddenField

- **Job:** A value a form sends that nobody sees or edits (an id, a key).
- **Use it for:** Every hidden input.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [AddressFields](#addressfields), [CheckoutSteps](#checkoutsteps), [ImportFlow](#importflow), [ProfileForm](#profileform), [ReportButton](#reportbutton), [SellForm](#sellform); pages `/admin/agent`, `/admin/audit`, `/admin/cars`, `/admin/cases`, `/admin/disputes`, `/admin/listings`, `/admin/orders`, `/admin/users`, `/checkout`, `/garage/[id]/edit`, `/login`, `/onboarding`, `/onboarding/car`, `/orders`, `/orders/[id]`, `/sell`, `/signup`; also `src/features/commerce/cart-remove-button.tsx`, `src/features/garage/car-identity-fields.tsx`, `src/features/marketplace/phone-search.tsx`, `src/features/marketplace/save-search-button.tsx`, `src/features/marketplace/vehicle-filter-field.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Forms)

### OptionList

- **Job:** A list to pick one from: a round mark and a name on each row, the chosen one filled. `find` puts a field over it that narrows it as you type, capitals and accents ignored; an `unavailable` row is dimmed, reachable and does nothing. A long list scrolls inside itself.
- **Use it for:** Inside a FilterPopover or a sheet: brands, places, a category's part types.
- **Not for:** A handful of choices (FilterGroup), a field in a form that is sent (Select, ChoiceGroup), choosing a car (CarPicker).
- **Built from:** [Icon](#icon), [Pressable](#pressable), [SearchField](#searchfield)
- **Used by:** also `src/features/marketplace/filter-choices.tsx`, `src/features/marketplace/shop-controls.tsx`
- **Import:** `@/components/ui` (Forms)

### PasswordField

- **Job:** TextField's password sibling with a labelled reveal/conceal eye toggle; type flips client-side only.
- **Use it for:** Every password input — never a bare TextField type=password.
- **Built from:** [FormField](#formfield), [Icon](#icon)
- **Used by:** pages `/login`, `/login/reset`, `/settings`, `/signup`
- **Import:** `@/components/ui` (Forms)

### PlainInput

- **Job:** The native input without a label. It draws the field look itself (a box for checkboxes and radios); file, hidden, range and colour inputs get none. `unstyled` turns the look off for one that is drawn some other way.
- **Use it for:** An input inside a layout the labelled fields cannot take: a row of three short inputs, a checkbox drawn inside its own label, a file picker behind a button.
- **Not for:** A field with a label above it — TextField, Checkbox, Radio. Never pass the field look's class by hand.
- **Built from:** no other shared component
- **Used by:** components [CheckoutSteps](#checkoutsteps), [ProfileForm](#profileform); pages `/admin/audit`, `/admin/cases`, `/admin/orders`, `/admin/reports`, `/cart`, `/checkout`, `/garage/[id]/edit`, `/orders/[id]`, `/settings`; also `src/features/garage/car-identity-fields.tsx`, `src/features/marketplace/filter-choices.tsx`
- **Import:** `@/components/ui` (Forms)

### PlainSelect

- **Job:** The native select without a label; it draws the field look itself. `unstyled` turns it off for one drawn some other way (the conversation picker).
- **Use it for:** A select inside a row or toolbar the labelled Select cannot sit in.
- **Not for:** A labelled select — Select.
- **Built from:** no other shared component
- **Used by:** components [ConversationComposer](#conversationcomposer), [SortDropdown](#sortdropdown); pages `/admin/cases`, `/garage/[id]/edit`; also `src/features/marketplace/shop-controls.tsx`
- **Import:** `@/components/ui` (Forms)

### PlainTextArea

- **Job:** The native text area without a label; it draws the field look itself. `unstyled` turns it off.
- **Use it for:** A text area inside a layout the labelled TextArea cannot take.
- **Not for:** A labelled text area — TextArea.
- **Built from:** no other shared component
- **Used by:** pages `/garage/[id]/edit`
- **Import:** `@/components/ui` (Forms)

### Radio

- **Job:** Radio in the square-mark language.
- **Use it for:** Exclusive options.
- **Built from:** no other shared component
- **Used by:** components [SellForm](#sellform); pages `/listings/[id]`, `/settings`
- **Import:** `@/components/ui` (Forms)

### SearchField

- **Job:** The one search field: icon + native search input on a raised tile. `clear` draws its own cross while there is text: `text` empties the field, `search` also sends the form where the field shows the search in use. `onSearch` hands over the words as they are typed, to narrow a list already on the page.
- **Use it for:** Every search input on the platform — never hand-roll `.search` markup. Enter submits.
- **Built from:** [Icon](#icon)
- **Used by:** components [Finder](#finder), [OptionList](#optionlist); pages `/admin/audit`, `/admin/disputes`, `/admin/listings`, `/admin/orders`, `/admin/payments`, `/admin/users`
- **Import:** `@/components/ui` (Forms)

### Select

- **Job:** Native select in the field contract (platform picker on compact).
- **Use it for:** Enumerated choices.
- **Built from:** [FormField](#formfield)
- **Used by:** components [ActionDialog](#actiondialog), [AddressFields](#addressfields), [ProfileForm](#profileform), [ReportButton](#reportbutton); pages `/garage`, `/orders/[id]`, `/settings`
- **Import:** `@/components/ui` (Forms)

### SuggestingSearchField

- **Job:** The `.search` plate with grouped autocomplete (ARIA combobox over a `.combo` popover): parts, then sellers, then cars — two per group on phones — and a pinned “Search for …” row. Progressive enhancement on a GET search form: debounced fetch from a suggest endpoint, stale requests aborted, Enter without a selection submits. One focus ring, on the pill. Its own cross clears the text while there is some; `clear="search"` also sends the form, where the field shows the search in use.
- **Use it for:** A search field whose short queries should surface direct destinations — the bar's search, on every page.
- **Not for:** Plain filter search where results are the page anyway (SearchField).
- **Built from:** [Icon](#icon)
- **Used by:** pages `/`, `/home`; also `src/components/ui/livesheet-bar.tsx`, `src/features/marketplace/phone-search.tsx`
- **Import:** `@/components/ui` (Forms)

### SuggestionList

- **Job:** What a text field suggests as you type: the browser's own list (`<datalist>`), which offers what exists without refusing what doesn't. Give the field `list={id}`. One list can serve several fields; draws nothing when there is nothing to suggest.
- **Use it for:** A free-text field whose common answers are known: the brand on the Marketplace filter, the sell form and a build line (the brands with parts for sale).
- **Not for:** A closed set of choices: that is Select or ChoiceGroup. Search with results to open: SuggestingSearchField.
- **Built from:** no other shared component
- **Used by:** components [SellForm](#sellform); pages `/garage/[id]/edit`
- **Import:** `@/components/ui` (Forms)

### SwitchRow

- **Job:** One setting that is on or off: its name and a grey line on what it does on the left, a switch on the right (grey off, black on, the knob sliding on the shared spring). The whole row is the label, and the switch is a checkbox with `role="switch"`. Saving is the caller's: controlled with `checked`/`onChange` for a switch that saves as it moves (and is put back, with `error`, when the save fails), or `name`/`defaultChecked` inside a form. `inline` is the small form beside other controls on a row: the switch, then a short name.
- **Use it for:** A preference that takes effect on its own: notification settings, a saved search's Tell me (inline).
- **Not for:** Agreeing to something or choosing an option in a form that is sent with a button — Checkbox.
- **Built from:** [FieldError](#fielderror), [FieldHint](#fieldhint)
- **Used by:** components [SellForm](#sellform); pages `/garage/[id]/edit`, `/settings`; also `src/features/marketplace/saved-search-list.tsx`
- **Import:** `@/components/ui` (Forms)

### TextArea

- **Job:** Textarea in the field contract.
- **Use it for:** Multi-line input.
- **Built from:** [FormField](#formfield)
- **Used by:** components [ActionDialog](#actiondialog), [ImportFlow](#importflow), [ReportButton](#reportbutton), [SellForm](#sellform); pages `/copyright`, `/garage/[id]/edit`, `/listings/[id]`, `/orders`, `/orders/[id]`; also `src/features/commerce/message-seller.tsx`
- **Import:** `@/components/ui` (Forms)

### TextField

- **Job:** Text input in the field contract; mono prefix support ($, PN). `money`: the one large amount on a form, "$" in the second tone and the figures at a statement's size. A `$` field (either kind) always holds text and asks for the decimal keypad, so an amount is typed as it is written ("1,250").
- **Use it for:** Every text input. `money` for a form's main amount (an asking price, an offer, a counter-offer), once to a form; `prefix="$"` for a smaller amount beside it. Read what is typed with `readCents` from `@/lib/money`, in the browser and on the server.
- **Built from:** [FormField](#formfield)
- **Used by:** components [ActionDialog](#actiondialog), [AddressFields](#addressfields), [CarPicker](#carpicker), [CheckoutSteps](#checkoutsteps), [ImportFlow](#importflow), [OfferDecision](#offerdecision), [ProfileForm](#profileform), [SellForm](#sellform); pages `/admin-verify`, `/admin/agent`, `/copyright`, `/garage/[id]/edit`, `/listings/[id]`, `/login`, `/login/forgot`, `/onboarding`, `/orders/[id]`, `/sell`, `/settings`, `/signup`; also `src/features/commerce/cancel-order.tsx`
- **Import:** `@/components/ui` (Forms)

### ValidationSummary

- **Job:** Assertive submit-blocking error list with per-field jump links.
- **Use it for:** Above long forms on failed submit; fields keep their inline errors.
- **Built from:** [Block](#block), [FieldError](#fielderror), [TextLink](#textlink)
- **Used by:** components [SellForm](#sellform)
- **Import:** `@/components/ui` (Forms)

## Cards and rows

A part, a car or an order shown as a card or a row.

### AccountRowList

- **Job:** People as compact identity rows — avatar, name, one line of who they are, optional trailing action. Without an action the row is one link to the member; with one, the name is the link, so the button is never inside a link.
- **Use it for:** Anywhere a list of members is shown: Home's Sellers to follow, Saved's Sellers you follow.
- **Not for:** A single member's header — that's ProfileHeader.
- **Built from:** [Avatar](#avatar), [ObjectRow](#objectrow), [RowMeta](#rowmeta), [RowTitle](#rowtitle)
- **Used by:** pages `/home`, `/saved`
- **Import:** `@/components/commerce` (Cards and rows)

### Block

- **Job:** The raised box that holds one section of a page. `quiet` sinks it for secondary content; `href` makes the whole box a link that lifts on hover.
- **Use it for:** Any boxed section: a form section, a summary beside a list, a settings group, a figure on a dashboard.
- **Not for:** A thing someone browses or buys — use the card family (PartCard, CarCard). A row in a list — ObjectRow.
- **Built from:** no other shared component
- **Used by:** components [AgentResultCard](#agentresultcard), [CheckoutSteps](#checkoutsteps), [DangerPanel](#dangerpanel), [FormSection](#formsection), [ImportFlow](#importflow), [MetricCard](#metriccard), [OrderNext](#ordernext), [PageProblem](#pageproblem), [ProfileHeader](#profileheader), [SellForm](#sellform), [SkeletonPdp](#skeletonpdp), [SkeletonTable](#skeletontable), [StatementBlock](#statementblock), [ValidationSummary](#validationsummary); pages `/`, `/admin/agent`, `/admin/agent/members/[id]`, `/admin/audit`, `/admin/orders/[id]`, `/admin/users`, `/admin/users/[id]`, `/agent`, `/cars/[slug]`, `/cart`, `/checkout`, `/docs`, `/docs/components`, `/fees`, `/garage`, `/garage/[id]/edit`, `/listings`, `/listings/[id]`, `/listings/[id]/edit`, `/notifications`, `/offers`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/protection`, `/saved`, `/sell`
- **Import:** `@/components/ui` (Cards and rows)

### CarHead

- **Job:** A car's name and actions beside its photo (G-8, W-9, `.carintro`): the photo on the left with nothing in its box, and beside it a grey line saying whose car it is (“Your car”), or on someone else's car a grey pill with who built it (`by`: their photo and name, linked to them), the name as an h1 Statement (an h2 with `titleAs`, under a page's own title) with the year in grey, colour and tags, the actions, and a FactLine at the foot. On a phone the photo comes first, full width. The photo develops as it lands (not `compact`). `compact` says which car a task is about without outweighing it: a small photo beside the name at every width (96px, 248px from 768px), the name at the small statement size and all in ink.
- **Use it for:** The head of a car's view in the Garage and of a car's own page; `compact` on Manage, where it only names the car being edited.
- **Not for:** Text, a scrim or a control inside the photo; a large figure; Follow (only a member is followed).
- **Built from:** [Avatar](#avatar), [FactLine](#factline), [Media](#media), [Statement](#statement)
- **Used by:** pages `/cars/[slug]`, `/garage`, `/garage/[id]/edit`
- **Import:** `@/components/commerce` (Cards and rows)

### ListingRow

- **Job:** A seller's own part as a quiet row: the one row for it on Selling and on My listings. The square photo, the title (two lines at most), the asking price with its state beside it as a dot and a word (Live, Has offer, Draft, Paused, Reserved, Sold, Withdrawn, Removed by DRVN, from `listingState`, the one set of names), and one grey line of news when there is any (the top offer and who made it, when it ends, questions to answer, why a part is off the market). Then at most one button, the thing to do next (`listingStep`: See the offer, Finish listing, See the order, Read the notice), and the round More the page gives it, which holds everything else. It does not say how a part ships or which car it came off. A tap on the photo or the title opens the part; a draft opens its editor. `readOnly` draws the part, its price and its state as one link, with no news and nothing to press.
- **Use it for:** Every list a seller has of their own parts: My listings (ruled rows in a RowList), Selling's Your parts (each a white row of its own). The page reads the part (`sellerListingRows`) and passes the More with its actions (`ListingMore`: Edit, See its offers, Pause, Relist, Publish, Mark sold, Withdraw, Delete). `readOnly`: a list that shows a seller's parts without managing them (a car's Parts for sale in the garage).
- **Not for:** Marketplace browsing — that's PartCard. Anyone else's parts. A state word or colour of the page's own: `listingState` is the one set. A second button on the row: the row decides its one step from the state, and anything else goes in More. A line for delivery or the source car.
- **Built from:** [ButtonLink](#buttonlink), [Media](#media), [RowMeta](#rowmeta), [RowTitle](#rowtitle), [StatusChip](#statuschip)
- **Used by:** pages `/garage`, `/listings`, `/selling`
- **Import:** `@/components/commerce` (Cards and rows)

### NoticeRow

- **Job:** One notification: the red signal dot while unread (named "unread"), the title with its time on the right, the detail under it. With `href` the row is a link that never prefetches; without one it is plain text.
- **Use it for:** The list on /notifications, grouped by day under small labels.
- **Not for:** A person in the inbox (ConversationRow); a part, order or offer (ObjectRow, OfferRow).
- **Built from:** no other shared component
- **Used by:** pages `/notifications`
- **Import:** `@/components/ui` (Cards and rows)

### ObjectRow

- **Job:** The `.order` dense row — leading media plate, then one text column (name over dim meta), trailing actions — inside `.rowlist`. With `meta` set, title and meta stack as a single column at every width; never nest meta spans inside `title` (they inherit its weight).
- **Use it for:** Any object in a dense collection (saved items, cart lines, inbox rows, task rows).
- **Not for:** Marketplace browsing — that's PartCard. Sortable tables — that's `.ledger`.
- **Built from:** [Media](#media), [RowMeta](#rowmeta), [RowTitle](#rowtitle)
- **Used by:** components [AccountRowList](#accountrowlist), [AgentResultCard](#agentresultcard), [ImportFlow](#importflow), [ProfileBody](#profilebody), [QueueRow](#queuerow); pages `/admin/agent/members/[id]`, `/admin/cars`, `/admin/copyright`, `/admin/payments`, `/admin/products`, `/agent`, `/cars/[slug]`, `/cart`, `/checkout`, `/garage`, `/listings/[id]/edit`, `/offers/[id]`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/saved`, `/settings`; also `src/features/marketplace/saved-search-list.tsx`
- **Import:** `@/components/ui` (Cards and rows)

### Panel

- **Job:** Black, with fine vertical lines; in dark it turns over and is the one white block on the page. Whatever is inside (a Statement, buttons, a label, a Ruler, a Readout) takes its colours in both themes.
- **Use it for:** What a page leads with or ends on: the one thing it most wants you to do or know ("Sell the parts you took off").
- **Not for:** More than one Panel to a page. Not for an ordinary group of things (use `Block`), an error or a notice (use `Alert`), or a list.
- **Built from:** no other shared component
- **Used by:** components [SellForm](#sellform), [StatementBlock](#statementblock); pages `/`, `/agent`, `/fees`, `/home`, `/listings/[id]`
- **Import:** `@/components/ui` (Cards and rows)

### PartCard

- **Job:** The part card (PRD M-14): one card wherever a part is for sale. A white block, the photo first (4:3, or square once the photo says so) with Save and Add to cart on solid round plates on its corner. **Marketplace** form: the car it came off as a link, the title, the price with the condition beside it, shipping or pickup, the fit line, the seller's photo and name with Like. **Home** form, shorter: Save on the photo; the price with Like, the title, and why it is there. A part that has gone stays in place, its photo muted, and says Sold, On hold or Not for sale in the price row, with no Like, Save or cart — only, signed in, the bookmark that removes a save the member already has. With `share` (Home, the Marketplace) its photo grows into the part page's photo (SharedPhoto).
- **Use it for:** Any part for sale shown as a card: the Marketplace and a shop's Parts, Home, the part page's rails, Saved, the sign-in backdrop (`inert`). The fit line takes its words from `fitLine` and the card's `fit` (the kind of evidence and which car); with no evidence it says nothing. Your own part shows Edit on the photo's corner in place of the actions. Save and Like come marked from `withViewerMarks` (one read a screen).
- **Not for:** A rating, a small photo of the car, a description, a count of the seller's parts, or Buy now on a card (M-14). Words or badges on the photo (only its round controls go there), or a small photo of the car. A seller's own dense list (ListingRow).
- **Built from:** [Avatar](#avatar), [ButtonLink](#buttonlink), [FitLine](#fitline), [ListingCartButton](#listingcartbutton), [Media](#media), [SaveButton](#savebutton), [SharedPhoto](#sharedphoto)
- **Used by:** pages `/`, `/cars/[slug]`, `/garage`, `/home`, `/listings/[id]`, `/saved`; also `src/features/marketplace/just-listed.tsx`, `src/features/marketplace/results.tsx`, `src/features/store/store-panel.tsx`
- **Import:** `@/components/commerce` (Cards and rows)

### PartGrid

- **Job:** Part cards in rows (PRD M-15): two across on a phone; on a wider screen as many as fit, 20px apart and 24px down, each keeping its width so one card alone stays a card. A list, named for what it holds. With `narrows` (the Marketplace's results) a search or filter asked for on the page dims the list while the new one loads, and the parts that stay glide to their new places while new ones rise.
- **Use it for:** Around PartCards anywhere they are shown together. `twoRows` draws two full rows at every width (four to ten parts), for a page with more under the parts and a link to the rest. `dense` is for a grid with a column beside it (the Marketplace's filters): from 1024px a card may be as narrow as 192px, where it is 224px otherwise, so four fit at 1440.
- **Not for:** Cars or members (Mosaic, VehicleCard), or a row that scrolls sideways. `dense` on a grid that has the page's whole width.
- **Built from:** no other shared component
- **Used by:** pages `/`, `/cars/[slug]`, `/garage`, `/listings/[id]`, `/saved`; also `src/features/marketplace/just-listed.tsx`, `src/features/marketplace/results.tsx`, `src/features/store/store-panel.tsx`
- **Import:** `@/components/commerce` (Cards and rows)

### RowList

- **Job:** Rows ruled one under the other inside a block: its rows lose their own plate and gain a rule between them.
- **Use it for:** A list of ObjectRows (orders, offers, jobs) in a Block.
- **Not for:** Rows that stand alone on the page.
- **Built from:** no other shared component
- **Used by:** components [CheckoutSteps](#checkoutsteps), [ImportFlow](#importflow), [ProfileBody](#profilebody); pages `/admin/agent/members/[id]`, `/admin/audit`, `/admin/cars`, `/admin/cases`, `/admin/copyright`, `/admin/disputes`, `/admin/orders/[id]`, `/admin/payments`, `/admin/products`, `/admin/reports`, `/agent`, `/cars/[slug]`, `/cart`, `/checkout`, `/garage`, `/listings`, `/listings/[id]/edit`, `/offers/[id]`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/saved`, `/settings`; also `src/features/marketplace/saved-search-list.tsx`
- **Import:** `@/components/ui` (Cards and rows)

### RowMeta

- **Job:** The detail line under a row's name: dim, small. `tone="attention"` marks a detail that needs acting on; `tone="ok"` one that is settled.
- **Use it for:** Dates, prices, counts and other facts under a row's title.
- **Not for:** A state the member should notice at a glance — Badge.
- **Built from:** no other shared component
- **Used by:** components [AccountRowList](#accountrowlist), [CheckoutSteps](#checkoutsteps), [ListingRow](#listingrow), [ObjectRow](#objectrow); pages `/admin`, `/admin-verify`, `/admin/agent`, `/admin/agent/members/[id]`, `/admin/audit`, `/admin/cars`, `/admin/cases`, `/admin/copyright`, `/admin/disputes`, `/admin/listings`, `/admin/orders`, `/admin/orders/[id]`, `/admin/payments`, `/admin/products`, `/admin/reports`, `/admin/users`, `/admin/users/[id]`, `/cart`, `/checkout`, `/offers`, `/offers/[id]`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/settings`; also `src/features/marketplace/results.tsx`
- **Import:** `@/components/ui` (Cards and rows)

### RowTitle

- **Job:** The name line of a row: the thing's title, in the row's strong weight. With `href` it is a link that lights on hover.
- **Use it for:** The title of a row in a list or table that is laid out by hand rather than with ObjectRow.
- **Not for:** A whole row — ObjectRow sets title and detail together.
- **Built from:** no other shared component
- **Used by:** components [AccountRowList](#accountrowlist), [CheckoutSteps](#checkoutsteps), [ListingRow](#listingrow), [ObjectRow](#objectrow), [TileHead](#tilehead); pages `/admin/listings`, `/admin/orders`, `/admin/users`, `/cart`, `/checkout`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/saved`, `/settings`
- **Import:** `@/components/ui` (Cards and rows)

### StatementBlock

- **Job:** A figure about your own things said as a sentence: a label, a small two-tone Statement ("**4 parts** for sale."), one grey line held to two lines, and an arrow link at the foot. With `panel` it is drawn as the page's Panel, its statement at the lead size (32, then 40 wide). With no label the statement is the heading. `more` puts the things it is about, as pills, under the line.
- **Use it for:** A seller's shop at a glance (Selling: Needs you, Live listings, Sold, Payouts) in a Deck `statements`; a block that says one thing and links on ("List **from your garage.**").
- **Not for:** A large number for a count of parts (the README's Counts), a figure that is the page's point (Readout), more than one `panel` on a page.
- **Built from:** [Block](#block), [Panel](#panel), [SectionLabel](#sectionlabel), [Statement](#statement), [TextLink](#textlink)
- **Used by:** pages `/selling`
- **Import:** `@/components/ui` (Cards and rows)

### VehicleCard

- **Job:** A car as a whole-row link: its photo, its title (year make model, from carTitle). `row` is a raised block with the photo at 4:3, the name at row-title size, a grey `detail` line (what is on the car, with `detailMore` as a quieter "+3 more") and a bold `meta` line ("3 parts off it for sale"); lay rows out in a VehicleList. `source` is the car a part came off, on the part page: a raised block with a 72px square photo, a grey `label` above the name, a chevron, grey `meta`, and `after` (the part's FitLine) inside the same block.
- **Use it for:** A profile's cars (Overview's main car and the Garage tab, in a VehicleList); a part's source car (`form="source"`, `label="Came off this car"`, `href` carrying the way back). (The Garage's card for a car is the feature-level GarageCarCard, which holds three links.)
- **Not for:** Words or badges on the car's photo, or a stock picture of the model: with no photo it is the grey block with the garage mark.
- **Built from:** [Icon](#icon), [Media](#media)
- **Used by:** components [ProfileBody](#profilebody); pages `/listings/[id]`
- **Import:** `@/components/ui` (Cards and rows)

### VehicleList

- **Job:** VehicleCard rows as a list: one column on a phone, then as many as fit at 420px or more each, so a wide page shows two across and a single car takes about half the width.
- **Use it for:** A profile's cars: Overview's main car and the Garage tab (`label="Cars"`).
- **Not for:** Anything but VehicleCard rows; the Garage page's own cards (GarageCarCard).
- **Built from:** no other shared component
- **Used by:** components [ProfileBody](#profilebody)
- **Import:** `@/components/ui` (Cards and rows)

## Facts and states

Figures, ratings, labelled values and the small marks that say what state something is in.

### ActiveFilterChip

- **Job:** Removable applied-filter chip: a black pill (an applied filter is a chosen thing) with the filter's words and a × that clears it. 32px to look at and 40px to press. A link to the address without it; `onClear` does it in place.
- **Use it for:** The row of filters applied to a search (Marketplace).
- **Built from:** [Icon](#icon)
- **Used by:** also `src/features/marketplace/shop-controls.tsx`
- **Import:** `@/components/ui` (Facts and states)

### Badge

- **Job:** The one badge system: `variant="kind"` is a neutral outline (+ icon); `variant="state"` is a tint whose tone is colour only for real state (neutral for plain facts like Used / Grade B, muted for a note that is not news, emphasis for a role worth singling out). `href` makes it a link to what it marks; `as` makes it a line or a list item of its own.
- **Use it for:** A card's condition or grade, a listing's sold/live state, a saved or failed notice, anything that labels what a thing is or what state it is in.
- **Not for:** Order/offer lifecycle — StatusChip. Filters — FilterLink/ActiveFilterChip.
- **Built from:** [Icon](#icon)
- **Used by:** components [ActionFooter](#actionfooter), [AgentHeader](#agentheader), [ConditionSummary](#conditionsummary), [OfferRow](#offerrow), [SellForm](#sellform); pages `/admin`, `/admin/agent`, `/admin/cases`, `/admin/orders/[id]`, `/cars/[slug]`, `/garage/[id]/edit`, `/listings/[id]`, `/orders/[id]`, `/settings`, `/u/[username]`; also `src/features/agent/agent-panel.tsx`, `src/features/agent/ask-agent-button.tsx`, `src/features/agent/open-agent-button.tsx`
- **Import:** `@/components/ui` (Facts and states)

### DataRow

- **Job:** Ruled baseline row (`.bline`) — read-only value row or labelled control row, with an optional trailing action (`end`).
- **Use it for:** Settings-style label/value and label/control lines, and build-sheet lines whose trailing slot carries a state chip or a 'Sell it' action.
- **Not for:** Full form fields with hints/errors — that's the `.field` family.
- **Built from:** no other shared component
- **Used by:** pages `/admin/copyright`, `/copyright`; also `src/features/agent/agent-chat.tsx`
- **Import:** `@/components/ui` (Facts and states)

### DataTable

- **Job:** A real table of figures that line up: caption, column heads, numeric columns right-aligned in tabular figures, an optional action at the end of each row and a foot for totals. On a phone each row stacks, every figure under its own label. Rows stay <tr>.
- **Use it for:** Rows of like things compared by their figures: the console's orders, listings, users and payments, a seller's listings and payouts. Columns are data; each `cell` renders one value. `rowProps` passes a data-testid through.
- **Not for:** A case to act on in a queue — QueueRow. One record's facts — DataRow. A list of objects to open — ObjectRow.
- **Built from:** no other shared component
- **Used by:** pages `/admin`, `/admin/audit`, `/admin/listings`, `/admin/orders`, `/admin/payments`, `/admin/users`, `/admin/users/[id]`
- **Import:** `@/components/ui` (Facts and states)

### FactGrid

- **Job:** A few facts about one thing as small raised tiles, a grey label over the value: Category, Ships from, Brand, Part number. Two across on a phone, three from 768px. A fact with no value is left out; with none it draws nothing. `figures`: sums side by side, two across, no tiles, each a larger figure.
- **Use it for:** The short facts on a detail page (a part's category, where it ships from, its brand and miles). `figures`: a few sums that stand together (Payouts' Clearing, Cleared, On hold, Paid out).
- **Not for:** A ruled settings list (DataRow), money lines that add up to a total (SummaryLine), the page's one large figure (Readout), or a count of parts.
- **Built from:** no other shared component
- **Used by:** pages `/listings/[id]`, `/payouts`
- **Import:** `@/components/ui` (Facts and states)

### FactLine

- **Job:** Facts as a line of ordinary text: each figure in black with its words in grey ("6 mods on it · 2 photos"), wrapping as a sentence does. A zero fact is left out, and with none left the line is not drawn.
- **Use it for:** A car's mods, parts off it and photos; a member's rating, sales, followers and cars, under the name.
- **Not for:** A figure a page leads with (Readout, FactText size="giant"), labelled values (DataRow), and a count on a control.
- **Built from:** no other shared component
- **Used by:** components [CarHead](#carhead), [GarageCarCard](#garagecarcard), [ProfileHeader](#profileheader)
- **Import:** `@/components/ui` (Facts and states)

### FactText

- **Job:** A fact at reading size — a price, a car's name, a count — in Sans with figures that line up; the part in `<b>` is the value, in ink. `size="giant"` is the one big figure a page leads with (a part's asking price).
- **Use it for:** A line of facts in a block or a row.
- **Not for:** Labelled rows of values (DataRow, KeyValueTable) and a figure in a card (MetricCard).
- **Built from:** no other shared component
- **Used by:** pages `/admin/audit`, `/admin/orders/[id]`, `/admin/payments`, `/admin/users`, `/orders`
- **Import:** `@/components/ui` (Facts and states)

### KeyValueTable

- **Job:** Ruled key/value spec table.
- **Use it for:** Spec sheets (wheels & tires, dimensions).
- **Built from:** no other shared component
- **Used by:** pages `/admin/agent`, `/admin/orders/[id]`, `/admin/users/[id]`
- **Import:** `@/components/ui` (Facts and states)

### LiveDim

- **Job:** The drafting leader line with a measured value; live and blank variants. With `enter` (arriving on the page, not a Back or a tap) the tiles in view rise into place once, a step apart.
- **Use it for:** Measured facts on tiles and sheets.
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** pages `/orders/[id]`
- **Import:** `@/components/livesheet` (Facts and states)

### MetricCard

- **Job:** KPI tile — microlabel, giant numeral, measured LiveDim line, floor-pinned footer link. With nothing to count pass the real zero ("0", "$0") and `blank`: a dim figure reads as a settled answer, where a dash read as loading.
- **Use it for:** Figure decks (Deck layout="figures"); calculations stay with the feature. `href` makes the card a door to what it counts, with an arrow in its corner; `valueTitle` gives the exact figure when the value is rounded.
- **Built from:** [Block](#block), [SectionLabel](#sectionlabel)
- **Used by:** pages `/admin`, `/admin/agent`, `/admin/products`
- **Import:** `@/components/ui` (Facts and states)

### QueueRow

- **Job:** One case waiting in a staff queue, on ObjectRow: the thing and its grey reference, who and why, the person's own words, and at the right the money, the wait and its state (a StatusChip, the row's one dot). The whole row opens the record; with `controls` (a case's Claim and Label, which move no money) the title opens it instead and the controls sit under the words. `titleOpens` makes the title the link without controls, for a `who` line that holds links of its own (a dispute's two people).
- **Use it for:** The console's queues (cases, disputes, reports, copyright, recovery, reconciliation). Actions that move money or need a reason live on the record. `testId` keeps a test's row id (report-row, case-row).
- **Not for:** Rows compared by their figures — DataTable. A member's own orders or listings — ObjectRow.
- **Built from:** [ObjectRow](#objectrow)
- **Used by:** pages `/admin/audit`, `/admin/cases`, `/admin/disputes`, `/admin/reports`
- **Import:** `@/components/commerce` (Facts and states)

### RatingStars

- **Job:** Read-only five-star display with sr-only value.
- **Use it for:** Displaying a rating. (The interactive picker is the review form's `.star-pick`.)
- **Built from:** no other shared component
- **Used by:** components [ProfileBody](#profilebody); pages `/orders/[id]`
- **Import:** `@/components/ui` (Facts and states)

### Readout

- **Job:** A very large figure whose digits roll, units (or cents) first, when it changes. A price is given in cents, as stored, and drawn exactly as `formatPrice` writes it: "$130", "$129.99". Padding zeros and the marks before it ("$", "-") are in the second tone. A figure it cannot draw exactly draws nothing.
- **Use it for:** A figure that is always there and never grows: a price, an offer, "2 days", "30 days". The words it belongs to sit beside it.
- **Not for:** A number of parts, ever (a count is a word in a sentence), a figure that can grow without limit, or several on one view.
- **Built from:** no other shared component
- **Used by:** components [OrderNext](#ordernext), [PageHead](#pagehead); pages `/`, `/cart`, `/checkout`, `/fees`, `/listings/[id]`, `/offers/[id]`, `/order-placed`
- **Import:** `@/components/ui` (Facts and states)

### RollingFigure

- **Job:** A count as a word in a sentence, whose digits roll from what it was to what it is, units first. It takes the size and colour of the words around it, and each digit is as wide as itself, so nothing is laid out around how big the number is.
- **Use it for:** The count in Home's sentence when it is narrowed to one of the member's cars ("4 parts for your 2019 Toyota Supra"): given `from` (the figure it was, or 0 when the sentence had none) it rolls once as it is drawn.
- **Not for:** A price, an offer or any figure drawn large on its own (use `Readout`), a figure that changes while it is read, or a count laid out as a tile or a badge.
- **Built from:** no other shared component
- **Used by:** pages `/home`
- **Import:** `@/components/ui` (Facts and states)

### StatusChip

- **Job:** Order/offer lifecycle state as a word in ink after a dot in the state's colour (`statusTone`: green done or paid, amber held or due, blue on its way, deep red failed, grey over). `late` says "Late" in amber. Its words come from `statusWord`, which a filter for a state uses too. Given words as children and a `tone`, it says a state that isn't an order's the same way (a cart line "Already sold").
- **Use it for:** Orders, offers, and anywhere an order-family status appears; OrderNext's label; why a cart line can't be bought. A filter for one state takes its words from `statusWord`.
- **Not for:** A count or a category — Badge with a tone.
- **Built from:** [Said](#said)
- **Used by:** components [ListingRow](#listingrow); pages `/admin/agent`, `/admin/audit`, `/admin/cases`, `/admin/copyright`, `/admin/disputes`, `/admin/listings`, `/admin/orders`, `/admin/orders/[id]`, `/admin/payments`, `/admin/products`, `/admin/reports`, `/admin/settings`, `/admin/users`, `/admin/users/[id]`, `/cart`, `/garage/[id]/edit`, `/listings/[id]/edit`, `/offers`, `/offers/[id]`, `/orders`, `/orders/[id]`, `/payouts`
- **Import:** `@/components/commerce` (Facts and states)

### SummaryLine

- **Job:** One line of money or terms: what it is on the left, the amount on the right in figures that line up. `total` is the line the others add up to, over a stronger rule.
- **Use it for:** Cart, checkout, order and payout summaries.
- **Not for:** Facts that are not a sum (DataRow).
- **Built from:** no other shared component
- **Used by:** components [CheckoutSteps](#checkoutsteps); pages `/cart`, `/checkout`, `/order-placed`, `/orders/[id]`, `/orders/[id]/checkout`
- **Import:** `@/components/ui` (Facts and states)

## Notes and loading

What a person is told after an action, when there is nothing to show, and while a page loads.

### Alert

- **Job:** Notice plate — icon column, bold head, body; `after` holds anything that follows the body (a list, a link, a second note).
- **Use it for:** Inline notices; `live` when the reader must act, `warn` for held money and due work, `ok` for confirmation. With `tone="ok"` and a ✓ at the top of a page it is the one line that says the action which brought you here worked ("Listing deleted", "Car deleted": DESIGN.md, "Saying it worked").
- **Not for:** An action that leaves you on the page: that is a tick beside its button (ResultNote, ActionFooter).
- **Built from:** no other shared component
- **Used by:** components [ImportFlow](#importflow), [ProfileBody](#profilebody), [SellForm](#sellform), [ThreadView](#threadview); pages `/`, `/admin/agent`, `/admin/cars`, `/admin/orders/[id]`, `/admin/products`, `/agent`, `/cars/[slug]`, `/cart`, `/checkout`, `/copyright`, `/fees`, `/garage`, `/garage/[id]/edit`, `/home`, `/listings`, `/listings/[id]`, `/listings/[id]/edit`, `/login`, `/messages`, `/messages/[id]`, `/notifications`, `/order-placed`, `/orders`, `/orders/[id]`, `/orders/[id]/pickup`, `/payouts`, `/profile`, `/sell`, `/selling`, `/settings`, `/signup`; also `src/features/marketplace/page-content.tsx`
- **Import:** `@/components/ui` (Notes and loading)

### DangerPanel

- **Job:** The grey block set apart for one action that takes something away: its name as a heading (and the section's name), what the action does, then a white button that opens its confirm.
- **Use it for:** Deleting a car, taking a listing down or deleting it: the one such action on a page, behind a confirm step.
- **Not for:** Ordinary destructive buttons in a list — Button variant="destructive" or a confirm dialog.
- **Built from:** [Block](#block), [Note](#note), [SectionLabel](#sectionlabel)
- **Used by:** pages `/garage/[id]/edit`, `/listings/[id]/edit`
- **Import:** `@/components/ui` (Notes and loading)

### EmptyState

- **Job:** The undrawn grey block — the page's icon on a raised circle (no `icon`, no mark), title (left out where the page's heading already says it), body, optional action. `hero` draws it taller when it is the page's whole content; `plain` draws a white block that leads with its words, left-aligned, for a page whose heading already says it is empty (the cart).
- **Use it for:** Every empty collection or missing object.
- **Built from:** [Icon](#icon)
- **Used by:** components [ProfileBody](#profilebody); pages `/admin`, `/agent`, `/cars/[slug]`, `/cart`, `/garage`, `/listings`, `/listings/[id]`, `/messages`, `/notifications`, `/offers`, `/orders`, `/payouts`, `/saved`, `/sell/import`, `/settings`; also `src/features/marketplace/results.tsx`, `src/features/marketplace/retrieval-error.tsx`
- **Import:** `@/components/ui` (Notes and loading)

### Note

- **Job:** A short note set under what it explains, over a soft rule that runs the full width: how a fee is worked out, what happens next, a section's small print. `plain` drops the rule inside a block. Words in `<b>` stand out in ink.
- **Use it for:** The closing note of a block or a dialog.
- **Not for:** A field's hint (FieldHint, or the field's `hint`) and a warning (Alert).
- **Built from:** no other shared component
- **Used by:** components [AuthIntentDialog](#authintentdialog), [ConditionSummary](#conditionsummary), [DangerPanel](#dangerpanel), [ImportFlow](#importflow), [ProfileBody](#profilebody), [SellForm](#sellform); pages `(admin) frame`, `/admin/settings`, `/cart`, `/checkout`, `/fees`, `/listings/[id]`, `/listings/[id]/edit`, `/offers`, `/offers/[id]`, `/order-placed`, `/orders/[id]`, `/orders/[id]/checkout`, `/orders/[id]/pickup`, `/payouts`, `/protection`, `/saved`
- **Import:** `@/components/ui` (Notes and loading)

### PageProblem

- **Job:** A page with nothing to show: its small label, a statement of what happened ("This page **didn't load.**", "**Nothing** at this address."), one line on why, the error's reference ("Ref …") and one way on, the page's one black button. `boxed` puts the line, reference and button in a white block (the console). `alert` reads an error out as it shows.
- **Use it for:** A route's error.tsx and not-found.tsx.
- **Not for:** An empty collection inside a page (EmptyState); a failed action inside a page (Alert); global-error, which runs without the stylesheet.
- **Built from:** [Block](#block), [PageHead](#pagehead), [PageSub](#pagesub), [Statement](#statement)
- **Used by:** pages `/`, `/admin`
- **Import:** `@/components/ui` (Notes and loading)

### ResultNote

- **Job:** How an action went, beside its button: the green chip with a tick when it worked (the chip an ActionFooter shows in its save row), red words when it did not. Motion-driven enter/exit presence.
- **Use it for:** "It worked" for an action that leaves you on the page (DESIGN.md, "Saying it worked"), and its error.
- **Not for:** An action that lands on another page: that page says so in an Alert at its top.
- **Built from:** [Icon](#icon)
- **Used by:** components [ConversationComposer](#conversationcomposer), [OfferDecision](#offerdecision), [ProfileForm](#profileform), [ReportButton](#reportbutton); pages `/admin/agent`, `/admin/settings`, `/garage`, `/garage/[id]/edit`, `/listings`, `/listings/[id]`, `/login/forgot`, `/orders`, `/orders/[id]`, `/settings`, `/signup`; also `src/features/agent/agent-chat.tsx`, `src/features/agent/approval-actions.tsx`, `src/features/agent/stop-buyer-agent.tsx`, `src/features/agent/stop-notice.tsx`, `src/features/commerce/cart-remove-button.tsx`, `src/features/commerce/message-seller.tsx`, `src/features/listings/listing-more.tsx`, `src/features/marketplace/sentence-filters.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Notes and loading)

### SkeletonCardGrid

- **Job:** The part cards' placeholder in PartGrid's arrangement (two across on a phone, as many as fit wider): raised blocks with a 4:3 photo and three lines. `head` adds the page's title lines and wrapper. `dense` is PartGrid's `dense`, so the placeholder has the columns the Marketplace's parts will.
- **Use it for:** A Suspense around a page's part cards; with `head`, a card-grid route's loading.tsx.
- **Built from:** no other shared component
- **Used by:** pages `/home`, `/marketplace`, `/profile`, `/saved`, `/u/[username]`; also `src/features/marketplace/front-skeleton.tsx`, `src/features/marketplace/page-content.tsx`
- **Import:** `@/components/ui` (Notes and loading)

### SkeletonPage

- **Job:** A page while it loads, in its own shape, in grey bars and blocks: `rows` (a list), `order` (the top block with its buttons, then two columns of blocks), `cards` (cars three across), `profile` (a round photo and name, the tabs, the cards) or `form` (labelled fields in a block, then pills). The label names what is coming ("Loading your order") and is read out, not shown.
- **Use it for:** A route's loading.tsx, with the shape of the page that is coming and a label naming it.
- **Not for:** Part cards (SkeletonCardGrid), the part page (SkeletonPdp), the console (SkeletonTable).
- **Built from:** [SkeletonRows](#skeletonrows)
- **Used by:** pages `/`, `/cars/[slug]`, `/cart`, `/checkout`, `/garage`, `/garage/[id]/edit`, `/listings`, `/listings/[id]/edit`, `/offers`, `/offers/[id]`, `/order-placed`, `/orders`, `/orders/[id]`, `/profile`, `/sell`, `/settings`, `/u/[username]`
- **Import:** `@/components/ui` (Notes and loading)

### SkeletonPdp

- **Job:** Two-column PDP placeholder (media + purchase rail). With `share` (the part's `partPhotoName`) its photo frame carries the photo's name, so a card's photo grows into it as the part's page starts loading (SharedPhoto).
- **Use it for:** loading.tsx for listing detail.
- **Built from:** [Block](#block), [SharedPhoto](#sharedphoto)
- **Used by:** pages `/listings/[id]`
- **Import:** `@/components/ui` (Notes and loading)

### SkeletonRows

- **Job:** N ghost ledger rows.
- **Use it for:** Inside larger skeletons / list regions.
- **Built from:** no other shared component
- **Used by:** components [SkeletonPage](#skeletonpage), [SkeletonTable](#skeletontable); also `src/features/agent/agent-panel.tsx`
- **Import:** `@/components/ui` (Notes and loading)

### SkeletonTable

- **Job:** The console's tables while they load: the head's bars, then ghost rows. No wrap; the console frame gives it. The label is read out, not shown.
- **Use it for:** The console's loading.tsx.
- **Built from:** [Block](#block), [SkeletonRows](#skeletonrows)
- **Used by:** pages `/`
- **Import:** `@/components/ui` (Notes and loading)

### Toast

- **Job:** Bottom-center transient note, portalled to <body>.
- **Use it for:** A failure said from a card with no room for a line (a quick add to the cart), and the staff console's action notes.
- **Not for:** Saying it worked: that is a tick beside the button (ResultNote, ActionFooter) or an Alert at the top of the page landed on (DESIGN.md, "Saying it worked").
- **Built from:** no other shared component
- **Used by:** components [ListingCartButton](#listingcartbutton); pages `/admin`
- **Import:** `@/components/ui` (Notes and loading)

### UnconfirmedOutcome

- **Job:** A mutation whose Server Action response was lost — says what couldn't be confirmed and offers a reload to read the real state.
- **Use it for:** In place of a money or destructive action (label purchase, deletion, hand-off) once useRecoverableAction reports a lost response, so the action isn't offered again blindly.
- **Not for:** Ordinary validation or refusal errors — that's ResultNote. Safe-to-retry actions can keep their button and show the error.
- **Built from:** [FieldError](#fielderror), [TextLink](#textlink)
- **Used by:** pages `/orders/[id]`, `/settings`
- **Import:** `@/components/ui` (Notes and loading)

## Dialogs and sheets

Things that open over the page.

### ActionDialog

- **Job:** One staff action, confirmed: a button opening the system Dialog with the action's title, a note on what will happen, its fields with real labels, a required reason, the answer said in place, and Cancel beside the one black submit. One request id per command until it is done; with no answer it isn't offered again until reload. `cannotUndo` says "This can't be undone from here." above the buttons. `children` is a field of the action's own (a CarPicker).
- **Use it for:** Every console action that changes something: refunds, payouts, take downs, suspensions, notes, resolving a case. Mark `cannotUndo` only where it is true: nothing with a way back on the console (restore, lift) and no retry.
- **Not for:** A member's own confirmations — ConfirmDialog. A choice with no reason to record — a plain Button.
- **Built from:** [Button](#button), [Dialog](#dialog), [DialogActions](#dialogactions), [DialogPanel](#dialogpanel), [DialogTitle](#dialogtitle), [FieldError](#fielderror), [HiddenField](#hiddenfield), [Pressable](#pressable), [Select](#select), [TextArea](#textarea), [TextField](#textfield), [TextLink](#textlink)
- **Used by:** pages `/admin`
- **Import:** `@/components/commerce` (Dialogs and sheets)

### AuthIntentDialog

- **Job:** Signed-out interception — explains the action in its own words (save, like, follow, offer, sell, message, ask, report; `subject` says whether it is about a part or a build) and routes to sign in or join with the intent carried through. Back and signed in, a save, like or follow is done; an offer, message, question or report opens ready and is never sent for the visitor.
- **Use it for:** Any control a guest can press that needs an account. Never a bare link to /login.
- **Built from:** [ButtonLink](#buttonlink), [Dialog](#dialog), [DialogActions](#dialogactions), [DialogPanel](#dialogpanel), [DialogTitle](#dialogtitle), [Note](#note), [SectionLabel](#sectionlabel)
- **Used by:** components [FollowButton](#followbutton), [ReportButton](#reportbutton), [SaveButton](#savebutton); pages `/listings/[id]`; also `src/features/commerce/message-seller.tsx`, `src/features/marketplace/save-search-button.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### BottomSheet

- **Job:** Compact bottom sheet; keeps children mounted; dissolves inline ≥ its breakpoint. Every sheet has the same head: its name (`title`) and a round × that closes it. The ×, the scrim and Escape all call `onClose`, so a draft is discarded the same way by each; the content adds no Done or Cancel of its own.
- **Use it for:** Compact-width pickers and refinements.
- **Built from:** [Icon](#icon)
- **Used by:** components [Popover](#popover)
- **Import:** `@/components/ui` (Dialogs and sheets)

### ConfirmDialog

- **Job:** Destructive confirmation with optional type-to-confirm gate. Opens from its own button, or from elsewhere with `open` and `onOpenChange` (a row of a Menu), drawing no button then.
- **Use it for:** Deletes and irreversible actions.
- **Built from:** [Dialog](#dialog), [DialogPanel](#dialogpanel), [DialogTitle](#dialogtitle), [FieldError](#fielderror), [SectionLabel](#sectionlabel)
- **Used by:** components [OfferDecision](#offerdecision); pages `/garage/[id]/edit`, `/listings`, `/orders/[id]`, `/settings`; also `src/features/agent/clear-agent-chat.tsx`, `src/features/agent/stop-buyer-agent.tsx`, `src/features/commerce/cancel-order.tsx`, `src/features/listings/listing-more.tsx`, `src/features/marketplace/saved-search-list.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### Dialog

- **Job:** The dialog: it opens in the centre of the screen at every width, with focus management, escape/backdrop dismissal, and a quiet Close in the panel's top-right corner (`.dialogbox__close`), never on the scrim below it. That Close is its one way out: the content adds no second button that only closes it. `align="end"` is only for a panel that has to sit at the foot of the screen.
- **Use it for:** Modal editing/confirmation surfaces.
- **Not for:** Laying out the panel by hand — put DialogPanel inside it, and DialogActions at its foot.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [AuthIntentDialog](#authintentdialog), [ConfirmDialog](#confirmdialog), [GalleryLightbox](#gallerylightbox), [ReportButton](#reportbutton); pages `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/orders/[id]`, `/profile`, `/settings`; also `src/features/commerce/add-to-car.tsx`, `src/features/commerce/message-seller.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### DialogActions

- **Job:** The buttons at the foot of a dialog: side by side, stacked full width on a phone.
- **Use it for:** The confirm and cancel row of a DialogPanel.
- **Not for:** A form's save row on a page — that is ActionFooter.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [AuthIntentDialog](#authintentdialog), [ProfileForm](#profileform); pages `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/settings`; also `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### DialogPanel

- **Job:** The panel inside a Dialog: the one dialog width, the raised plate and its padding.
- **Use it for:** Inside every Dialog that holds a heading, a body and buttons.
- **Not for:** A BottomSheet — it draws its own panel.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [AuthIntentDialog](#authintentdialog), [ConfirmDialog](#confirmdialog), [ReportButton](#reportbutton); pages `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/orders/[id]`, `/profile`, `/settings`; also `src/features/commerce/message-seller.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### DialogTitle

- **Job:** A dialog's title, first in its DialogPanel, at the section size: the largest words in the dialog, clear of the Close in its corner.
- **Use it for:** The question or name at the top of every DialogPanel ("Block Sam?", "Add a card").
- **Not for:** A SectionLabel or a hand-sized h2 as a dialog's title — it came out smaller than the hint under it.
- **Built from:** no other shared component
- **Used by:** components [ActionDialog](#actiondialog), [AuthIntentDialog](#authintentdialog), [ConfirmDialog](#confirmdialog), [ReportButton](#reportbutton); pages `/garage`, `/garage/[id]/edit`, `/listings/[id]`, `/orders/[id]`, `/profile`, `/settings`; also `src/features/commerce/message-seller.tsx`, `src/features/social/block-button.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### Menu

- **Job:** A button that opens a short list where one tap chooses and closes. The opener is whatever the caller draws (a photo, an icon, a chevron), named by `label`. `form="choice"` rows are menuitemradio, the chosen one black; `form="actions"` rows are menuitem. `round` draws the opener as a grey round icon button (More); `pill` as a grey pill with its words and chevron (My listings' Sort). Each row is a link or an action, with an optional picture and an optional grey `hint` under its words (what it does); long words wrap. Arrows, Home and End move; Enter and Space choose; Escape closes and returns to the opener; Tab closes. Placed under its opener inside the screen, and scrolls inside itself when the list is taller than the room below. Opens and closes through the same hook as Popover.
- **Use it for:** Home's whose parts once the band has scrolled away; a member's Profile, Report and Block in Messages.
- **Not for:** A filter's choices (FilterPopover), or a choice that should stay on screen (FilterGroup).
- **Built from:** [Icon](#icon)
- **Used by:** components [EditablePhotos](#editablephotos); pages `/home`, `/messages/[id]`; also `src/features/listings/listing-more.tsx`, `src/features/marketplace/saved-search-list.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### MobileActionBar

- **Job:** Pinned bottom action bar (buybar) for compact widths: the total on the left, the page's main buttons on the right, raised with the floating shadow. `phone` takes it away with the phone's frame (from 901px); `tucked` slides it away and out of reach while the page's own buttons are on screen; `testId` names it for tests ("buy-bar" on the part page). The page keeps room above it of the bar's own measured height plus 16px.
- **Use it for:** Primary commerce actions on the part page, the cart and checkout. One bottom surface per route.
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** pages `/cart`, `/listings/[id]`
- **Import:** `@/components/ui` (Dialogs and sheets)

### Popover

- **Job:** A control that opens a few choices: a panel floating under it on a wide screen, so what it changes stays in view, and the bottom sheet on a phone (900px and down). One set of choices, drawn once, starting afresh at each opening. `width` is s 304, m 344, l 384 (a list of cars, wider with the car picker open) or `wide`, as wide as the bar `across` names. `footer` is the sheet's one footer.
- **Use it for:** The car's menu on the Marketplace's front card, opened from a button of its own.
- **Not for:** A pill that names a filter (FilterPopover, which is this with the pill drawn), a list of things to do (Menu), a question to answer before going on (Dialog).
- **Built from:** [BottomSheet](#bottomsheet)
- **Used by:** components [FilterPopover](#filterpopover); also `src/features/marketplace/front-car-card.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### SidePanel

- **Job:** A non-modal right-hand panel beside the page on desktop: the sheet plate on its side, no scrim and no focus trap, so the page stays usable. One open at a time by key (SidePanelProvider in AppShell, remembered in the `ls-panel` cookie); Esc closes it from inside and focus returns to the opener. Children mount on first open and stay mounted.
- **Use it for:** A companion you use alongside the page: the agent (AppShell `aside`, opened by Selling's Your agent button, an object's Ask your agent, or useSidePanel().open).
- **Not for:** Anything that must be answered before going on (Dialog, ConfirmDialog) and compact screens (BottomSheet, or the full page; check useSidePanel().available).
- **Built from:** no other shared component
- **Used by:** also `src/features/agent/agent-panel.tsx`
- **Import:** `@/components/ui` (Dialogs and sheets)

### SidePanelProvider

- **Job:** Holds which SidePanel is open (by key), what its opener passed, and which panels are on the page. AppShell renders it; useSidePanel() reads it (open, close, toggle, available).
- **Use it for:** Already in AppShell; render it yourself only around a shell-less surface that has a SidePanel.
- **Not for:** Page state of any other kind.
- **Built from:** no other shared component
- **Used by:** components [AppShell](#appshell)
- **Import:** `@/components/ui` (Dialogs and sheets)

## Photos

Member photos, galleries and uploads.

### DropZone

- **Job:** Click/drag file target with busy state and keyboard support. `limits` is the line that says, before a photo is chosen, how many photos it takes and the types and size it accepts (`photoLimitsLine` in lib/photo-limits).
- **Use it for:** Every upload entry point (pair with lib/use-upload-queue's useUploadQueue, QueuedPhotoTile and QueuedPhotoFailures).
- **Built from:** no other shared component
- **Used by:** components [SellForm](#sellform); pages `/garage/[id]/edit`, `/orders/[id]`
- **Import:** `@/components/ui` (Photos)

### EditablePhotos

- **Job:** The photos of a part or a car while they are edited. Where a photo sits decides the cover: the first photo is the cover and says so with a small Cover label. A photo is dragged to reorder it (press and hold on a phone), and it carries one control, a round More that opens its menu: Make cover, Move earlier, Move later, Describe this photo, Delete, each left out where it cannot apply. One line under the photos says the rule. `onReorder` hears the whole new order; `onFrameCover` adds Frame the cover to the first photo's menu (a car); `busy` leaves only Describe in the menu; `coverLarge` draws the first photo at twice the size (a part); `below` puts a cell under a photo (a car's description field); children are drawn after the photos in the same grid (photos still uploading).
- **Use it for:** Wherever a member's own photos are put in order: a listing's photos on the sell form, a car's photos on Manage.
- **Not for:** A second control on a photo (an arrow, a star, a pencil, a cross): everything goes in the menu. Photos that are only shown — PhotoGrid, Gallery.
- **Built from:** [FieldHint](#fieldhint), [Icon](#icon), [Media](#media), [Menu](#menu), [PhotoTag](#phototag), [PhotoTile](#phototile), [SortableGrid](#sortablegrid), [SortableItem](#sortableitem)
- **Used by:** components [SellForm](#sellform); pages `/garage/[id]/edit`
- **Import:** `@/components/ui` (Photos)

### Gallery

- **Job:** A part's photos: one photo at the stage radius, framed 4:3, or square when the cover photo's stored size says it is square or upright (`photoShape`, as on the part card), with a "1 / 12" counter in its corner, and under it the thumbnails as a sideways strip on a Ruler (64px squares, the shown one outlined in ink). The photo opens the full-screen lightbox. With `share` (a SharedPhoto name) the part card's photo grows into the photo shown.
- **Use it for:** The part page's photos.
- **Not for:** A car's photos on its build page (VehicleGallery), or words over a photo.
- **Built from:** [GalleryLightbox](#gallerylightbox), [PhotoImage](#photoimage), [Ruler](#ruler), [SharedPhoto](#sharedphoto)
- **Used by:** pages `/listings/[id]`
- **Import:** `@/components/ui` (Photos)

### GalleryLightbox

- **Job:** Full-screen lightbox with keyboard navigation.
- **Use it for:** Expanding gallery/vehicle media. PhotoSet drives it for photos outside a gallery (evidence, photos at purchase, a message's photos).
- **Built from:** [Dialog](#dialog), [PhotoImage](#photoimage)
- **Used by:** components [Gallery](#gallery), [PhotoSet](#photoset); pages `/cars/[slug]`
- **Import:** `@/components/ui` (Photos)

### Media

- **Job:** Optimized image plate with role-based `sizes` presets and the undrawn no-photo fallback.
- **Use it for:** Every product image. Pick a `role` (hero/card/row/thumb/avatar…).
- **Not for:** Raw <img> tags anywhere.
- **Built from:** [Icon](#icon)
- **Used by:** components [Avatar](#avatar), [CarBand](#carband), [CarHead](#carhead), [CarPill](#carpill), [ChoiceGroup](#choicegroup), [DealCard](#dealcard), [EditablePhotos](#editablephotos), [GarageCarCard](#garagecarcard), [ListingRow](#listingrow), [ObjectRow](#objectrow), [OfferRow](#offerrow), [PartCard](#partcard), [ProfileHeader](#profileheader), [VehicleCard](#vehiclecard); pages `/garage`, `/home`, `/orders/[id]`; also `src/features/marketplace/car-menu.tsx`, `src/features/marketplace/front-car-card.tsx`, `src/features/marketplace/front.tsx`
- **Import:** `@/components/ui` (Photos)

### PhotoGrid

- **Job:** Photos as a grid of small 4:3 tiles. `editing` gives each tile the room a photo being edited needs (two across on a phone); `coverFirst` draws the first photo at twice the size. `photoGridClass` gives the class to a component that draws the grid (EditablePhotos).
- **Use it for:** Evidence photos on an order or a case. A car's or a part's photos being edited are EditablePhotos, which draws this grid.
- **Not for:** A part's own gallery — the listing gallery. One large photo — Media.
- **Built from:** no other shared component
- **Used by:** pages `/admin/orders/[id]`, `/orders/[id]`
- **Import:** `@/components/ui` (Photos)

### PhotoImage

- **Job:** A member photo drawn with next/image (or a plain <img> with `plain`) whose failure state is the no-photo plate: an unsigned member-photo URL or a link that fails to load shows the plate, not a broken image (N940). `usePhotoFallback` is the same rule as a hook; Media uses it.
- **Use it for:** Where a member photo can't sit in Media's frame: galleries, zoom views, before/after, editor previews at natural size.
- **Not for:** Anything Media covers (cards, heroes, rows, thumbs); brand assets and non-member images.
- **Built from:** no other shared component
- **Used by:** components [Gallery](#gallery), [GalleryLightbox](#gallerylightbox), [VehicleGallery](#vehiclegallery); pages `/garage/[id]/edit`
- **Import:** `@/components/ui` (Photos)

### PhotoSet

- **Job:** A set of photos that open in the full-screen viewer (GalleryLightbox) over the page, with arrows, swipe and a counter when there is more than one. `images` is the set, in order; the photos inside are drawn as `PhotoTile view={index}`. It adds no box of its own.
- **Use it for:** Wherever a photo can be enlarged outside a Gallery: dispute evidence, photos at purchase. A message's photos use it through MessageBubble.
- **Not for:** A link to the photo's file, or `target="_blank"`: enlarging a photo never opens a browser tab. A part's or a car's own gallery is Gallery / VehicleGallery.
- **Built from:** [GalleryLightbox](#gallerylightbox)
- **Used by:** components [MessageBubble](#messagebubble); pages `/admin/orders/[id]`, `/orders/[id]`
- **Import:** `@/components/ui` (Photos)

### PhotoTag

- **Job:** The small word on a photo's corner: "Cover", "Uploading…".
- **Use it for:** A state of one photo in a PhotoGrid.
- **Built from:** no other shared component
- **Used by:** components [EditablePhotos](#editablephotos), [QueuedPhotoTile](#queuedphototile)
- **Import:** `@/components/ui` (Photos)

### PhotoTile

- **Job:** One photo in a PhotoGrid. With `view` it opens in the full-screen viewer, as that number in the PhotoSet around the grid (never a new browser tab); `as="span"` sits inline. `photoTileClass` gives the class to a component that draws the tile itself (EditablePhotos).
- **Use it for:** Each photo in a PhotoGrid, and a photo about to be attached.
- **Built from:** no other shared component
- **Used by:** components [EditablePhotos](#editablephotos), [QueuedPhotoTile](#queuedphototile); pages `/admin/orders/[id]`, `/orders/[id]`
- **Import:** `@/components/ui` (Photos)

### QueuedPhotoFailures

- **Job:** Why each failed photo failed, one line each, with its own Retry (only where trying again can work) and Remove. Draws nothing when no photo has failed.
- **Use it for:** Under the photo grid of every uploader, with QueuedPhotoTile.
- **Not for:** One error line for a whole batch with one Retry.
- **Built from:** [FieldError](#fielderror), [TextLink](#textlink)
- **Used by:** components [SellForm](#sellform); pages `/garage/[id]/edit`, `/orders/[id]`
- **Import:** `@/components/ui` (Photos)

### QueuedPhotoTile

- **Job:** One chosen photo while it uploads: its own preview, dimmed, with "Uploading…" or "Failed" on its corner. Takes an item of the upload queue (`useUploadQueue`).
- **Use it for:** In the photo grid of every uploader, beside the photos already added, so each photo shows at once with its own progress.
- **Not for:** A batch that shows nothing until every photo is up.
- **Built from:** [PhotoTag](#phototag), [PhotoTile](#phototile)
- **Used by:** components [SellForm](#sellform); pages `/garage/[id]/edit`, `/orders/[id]`
- **Import:** `@/components/ui` (Photos)

### SortableGrid

- **Job:** Drag-and-drop ordering for photo strips/tile grids (dnd-kit). A mouse or a pen drags a cell once it has moved 8px; a finger presses and holds, so a swipe still scrolls the page; the keyboard lifts with Space or Enter and moves with the arrows.
- **Use it for:** Wrap reorderable cells; pair with SortableItem per cell. Keep a way to make the same moves without dragging alongside (a photo's menu, in EditablePhotos).
- **Not for:** Single-item or fixed-order sets.
- **Built from:** no other shared component
- **Used by:** components [EditablePhotos](#editablephotos)
- **Import:** `@/components/ui` (Photos)

### SortableItem

- **Job:** One draggable cell inside a SortableGrid.
- **Use it for:** Only inside SortableGrid.
- **Built from:** no other shared component
- **Used by:** components [EditablePhotos](#editablephotos)
- **Import:** `@/components/ui` (Photos)

### VehicleGallery

- **Job:** A car's photos as an even grid: one under another on a phone, two across from 640px, three from 1024px, tops level. Each tile takes its photo's shape (4:3 wide, square otherwise), read on load when no size is stored. `onSelect` makes each tile a button that opens the larger view.
- **Use it for:** The Photos tab of a car's page, with GalleryLightbox.
- **Built from:** [PhotoImage](#photoimage)
- **Used by:** pages `/cars/[slug]`
- **Import:** `@/components/ui` (Photos)

## Messages

Conversations between members.

### ChatComposer

- **Job:** Conversation reply box — auto-growing field, optional photo button, one Send, pinned to the viewport bottom.
- **Use it for:** Replying in a person-to-person conversation. The feature holds the draft, uploads and send action; slots above/below carry topic, pending photos and the result.
- **Not for:** Q&A boxes — MessageComposer.
- **Built from:** [Button](#button), [Icon](#icon), [Pressable](#pressable)
- **Used by:** components [ConversationComposer](#conversationcomposer); also `src/features/agent/agent-chat.tsx`
- **Import:** `@/components/ui` (Messages)

### ConversationHead

- **Job:** The head of a conversation: the person's avatar and name, a grey line (handle, deals with you, how many open) and an `end` slot on the right.
- **Use it for:** The top of an open conversation in Messages. `level="h1"` where the conversation is the page (/messages/[id]); h2 under a page statement.
- **Not for:** A member's profile head (ProfileHeader); the inbox row (ConversationRow).
- **Built from:** [Avatar](#avatar)
- **Used by:** pages `/messages`
- **Import:** `@/components/commerce` (Messages)

### ConversationRow

- **Job:** One person in the inbox, in two lines — avatar, name, when and the unread dot, then the deal between you (a plain DealChip, "+1" for more) or, with none, the last thing said.
- **Use it for:** The /messages people list (one row per person, never per deal).
- **Not for:** Order or offer ledgers — ObjectRow / ListingRow.
- **Built from:** [Avatar](#avatar)
- **Used by:** pages `/messages`
- **Import:** `@/components/commerce` (Messages)

### Message

- **Job:** One annotation-style message — sender line, body, meta; `me` right-tones the rule.
- **Use it for:** Listing Q&A, where a message is a public note with a sender line. Features decide what `me` means.
- **Not for:** Private conversations between two people — use MessageRun + MessageBubble.
- **Built from:** no other shared component
- **Used by:** pages `/admin/agent`, `/listings/[id]`
- **Import:** `@/components/ui` (Messages)

### MessageBubble

- **Job:** One message block inside a MessageRun — text, up to four photos, or both.
- **Use it for:** Every message in a MessageRun. Photos are resolved URLs (signed, for private buckets); each opens in the full-screen viewer, with the message's other photos as its set.
- **Built from:** [PhotoSet](#photoset)
- **Used by:** components [ThreadView](#threadview); pages `/offers/[id]`; also `src/features/agent/agent-chat.tsx`
- **Import:** `@/components/ui` (Messages)

### MessageComposer

- **Job:** The one-line send row — hidden fields, `.ctl` input, submit; block variant for the Q&A ask box.
- **Use it for:** Q&A ask/reply rows. The owning feature supplies action + pending; `submitDisabled` holds the send back until the row is ready.
- **Not for:** Replying in a conversation — use ChatComposer (multi-line, photos, pinned).
- **Built from:** [FieldError](#fielderror)
- **Used by:** pages `/listings/[id]`
- **Import:** `@/components/ui` (Messages)

### MessageRun

- **Job:** Consecutive messages from one side of a conversation under a single meta line (who · time · about tag); `me` aligns right.
- **Use it for:** Person-to-person conversations (/messages, the offer page preview). The feature groups messages into runs.
- **Not for:** Public Q&A — use Message.
- **Built from:** no other shared component
- **Used by:** components [ThreadView](#threadview); pages `/offers/[id]`; also `src/features/agent/agent-chat.tsx`
- **Import:** `@/components/ui` (Messages)

### MessageThread

- **Job:** Discussion container (`.thread`) — annotation-style rows. `live` (with a `label`) makes it a polite, named `role=log`, so rows that arrive are announced; keep a live thread mounted while empty so the first one is too.
- **Use it for:** Public discussion: listing Q&A, a short message preview on an order/offer page; `live` for a thread that grows while you watch (the agent chat).
- **Not for:** A person-to-person conversation — that is MessageRun/MessageBubble/ThreadEvent inside `.convthread` (/messages).
- **Built from:** no other shared component
- **Used by:** pages `/admin/agent`, `/listings/[id]`, `/offers/[id]`; also `src/features/agent/agent-chat.tsx`
- **Import:** `@/components/ui` (Messages)

### ThreadDivider

- **Job:** Centered mono divider (day buckets).
- **Use it for:** Grouped threads.
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** components [ThreadView](#threadview); pages `/agent`
- **Import:** `@/components/ui` (Messages)

### ThreadEvent

- **Job:** A lifecycle fact inside a conversation — centred, dashed, never styled like something a person typed.
- **Use it for:** Offers made/countered/accepted, shipping, dispute and return notes (`messages.kind = 'event'`).
- **Not for:** Anything a person wrote — that's a MessageBubble.
- **Built from:** no other shared component
- **Used by:** components [ThreadView](#threadview); pages `/agent`
- **Import:** `@/components/ui` (Messages)

## Buying and selling

Offers, orders, deals and the agent.

### AgentHeader

- **Job:** The agent's head: the statement "Your agent." with a Beta label, then one status line ("Handling offers on 3 listings · 2 need you"). Composes Statement, Badge and PageSub.
- **Use it for:** /agent: the page's h1.
- **Not for:** Any other page head — use PageHead.
- **Built from:** [Badge](#badge), [PageSub](#pagesub), [Statement](#statement)
- **Used by:** pages `/agent`
- **Import:** `@/components/commerce` (Buying and selling)

### AgentResultCard

- **Job:** A result card in the agent's thread: an eyebrow (what it is), the object as an ObjectRow, and the real page it opens. Never holds a form. With `action` it's a confirm card: the exact change, then Confirm and Edit; `details` shows what the change saves that the title doesn't (DataRow lines, e.g. a link's host and full address).
- **Use it for:** Agent replies on /agent (and the desktop side panel): listings the agent looked up, and confirm cards such as 'Update my build'; negotiation and offer set-up cards as they arrive.
- **Not for:** Part grids (PartCard) and offers in a conversation (OfferCard).
- **Built from:** [Block](#block), [ObjectRow](#objectrow), [SectionLabel](#sectionlabel)
- **Used by:** also `src/features/agent/agent-chat.tsx`
- **Import:** `@/components/commerce` (Buying and selling)

### CarPill

- **Job:** One of the member's cars as a grey pill you press: its own photo in a small round, then its full name (year make model), which wraps.
- **Use it for:** A short set of the member's cars to go to, under a block's words (Selling's List from your garage).
- **Not for:** Choosing a car in a form — ChoiceGroup rows. Switching between cars on a page — FilterLink.
- **Built from:** [Media](#media)
- **Used by:** pages `/selling`
- **Import:** `@/components/commerce` (Buying and selling)

### CategoryShape

- **Job:** The solid shape of one of the six categories: a cross, an eight-sided nut, a square, a seat back, three bars, a disc. The only solid icons in DRVN.
- **Use it for:** Beside a category's name, keyed by its catalogue slug ("engine"). It takes the colour of the words beside it, so a chosen category's shape is black. In a pill that is chosen (`aria-pressed` or `.is-on`) it answers in its own way (DESIGN.md, Movement: Choose): the cross turns a quarter, the nut an eighth, the round flips, the bars press, the disc rolls, the square springs.
- **Not for:** Any other icon (every other icon is a line), or a shape with no name beside it where the name fits.
- **Built from:** no other shared component
- **Used by:** components [CategoryShapeRow](#categoryshaperow), [CategoryTiles](#categorytiles), [ChoiceGroup](#choicegroup); pages `/home`, `/listings/[id]`; also `src/features/marketplace/category-index.tsx`
- **Import:** `@/components/ui` (Buying and selling)

### CategoryShapeRow

- **Job:** The six category shapes together as one mark: one row on a phone, two rows of three wide. With `chosen`, the other five step back. With `reveal`, they rise and turn into place one after another the first time the row is seen (DESIGN.md, Movement: Close); with less movement they are simply there.
- **Use it for:** An ending that speaks for the whole catalogue: Home's end panel. Built from CategoryShape.
- **Not for:** A way to choose a category (that is a FilterButton or a FilterLink tile, with the name), or more than one on a page.
- **Built from:** [CategoryShape](#categoryshape)
- **Used by:** pages `/home`
- **Import:** `@/components/ui` (Buying and selling)

### ConditionSummary

- **Job:** Structured part-condition grid (grade + checklist).
- **Use it for:** PDP and sell preview condition blocks.
- **Built from:** [Badge](#badge), [Note](#note), [SectionLabel](#sectionlabel)
- **Used by:** pages `/admin/orders/[id]`, `/orders/[id]`
- **Import:** `@/components/commerce` (Buying and selling)

### DealCard

- **Job:** A deal in a conversation header — part photo, "Selling · Paid", title link, price, one action.
- **Use it for:** The deal strip above a conversation (active deals first, up to three).
- **Built from:** [Media](#media)
- **Used by:** pages `/messages`
- **Import:** `@/components/commerce` (Buying and selling)

### DealChip

- **Job:** A deal between two people in one line — side (Buying/Selling), part, where it stands.
- **Use it for:** Inbox rows, `plain` (words on the row's line, unfilled; `more` adds "+N"). Tone `move` = it's your turn (ink and weight), `ok` = going well, `quiet` = nothing for you to do.
- **Not for:** A bare order/offer status — StatusChip.
- **Built from:** [Said](#said)
- **Used by:** pages `/messages`
- **Import:** `@/components/commerce` (Buying and selling)

### FitLine

- **Job:** The one line that says why a part is shown for a car (PRD FT-1, FT-2), in `fitLine`'s words. "Fits your …" (the seller's own listing covers the car) is black with a tick; the others are grey. Where the page has already named the car, `fitLine(fit, { carNamed: true })` says only "Fits", and `more` adds a grey fact after a dot ("Fits · Off a 2003 BMW M3"). `held` keeps a line's room while it is read again (Home after a Back): not seen, not read out. With no line it draws nothing.
- **Use it for:** Wherever fit is said about one part: the part card, the part page's line under the car it came off. Also a card's why-line ("You follow …") as `{ text }`.
- **Not for:** Writing fit words by hand, or claiming fit from anything but `fitLine` (FT-3, FT-4). What the seller listed in full belongs in the part page's fit block, not here.
- **Built from:** [Icon](#icon)
- **Used by:** components [PartCard](#partcard); pages `/listings/[id]`
- **Import:** `@/components/commerce` (Buying and selling)

### OfferCard

- **Job:** A live offer as a card — eyebrow, amount, note, a slot for the decision's choices (`.offercard__choices`: the black one wide, the grey ones beside it; on a phone the black one has its own row), and the rule under them.
- **Use it for:** Visual shell for OfferDecision, in a conversation and on the offer page. On the offer page leave out the eyebrow (the head says who and where it stands) and say the rule under the choices.
- **Built from:** [SectionLabel](#sectionlabel)
- **Used by:** components [OfferDecision](#offerdecision)
- **Import:** `@/components/commerce` (Buying and selling)

### OfferList

- **Job:** OfferRows a step apart, as a labelled list.
- **Use it for:** Around the OfferRows of the offers list.
- **Not for:** Ruled rows inside a block — RowList.
- **Built from:** no other shared component
- **Used by:** pages `/offers`
- **Import:** `@/components/commerce` (Buying and selling)

### OfferRound

- **Job:** One move in an offer's history: who acted (You, Your agent, Buyer, Buyer's agent), the amount and time, a muted "· via agent" on agent turns, and the viewer's own agent's reason. Stacked on phones, a row from 640px. In a RowList the moves are one dotted line: a dot at each move, dots down to the next.
- **Use it for:** Inside a .rowlist on the offer page's History tile, fed by offerHistoryFromRounds.
- **Not for:** Live decisions (OfferCard) and conversation events (ThreadEvent).
- **Built from:** no other shared component
- **Used by:** pages `/admin/orders/[id]`, `/offers/[id]`
- **Import:** `@/components/commerce` (Buying and selling)

### OfferRow

- **Job:** One offer in the offers list: a white card led by the amount, large and in two tones (the mark grey, the figure black), then how it stands against asking ("on $1,450 · −10%"), the part, who and when, and its state. When a counter stands, whatever the state, it leads with the counter (the figure the order is priced at) and says "Offered $…" for the buyer's offer in its smaller line. The offer open beside the list is black.
- **Use it for:** The /offers list, inside an OfferList.
- **Not for:** The open offer's own figure — Readout leads that page. A conversation — ConversationRow.
- **Built from:** [Badge](#badge), [Media](#media)
- **Used by:** pages `/offers`
- **Import:** `@/components/commerce` (Buying and selling)

### OrderNext

- **Job:** The top of an order: where it is (Stepper flow=row, from `orderSteps`), what to do now (a two-tone Statement and the action) and by when (one Readout with its unit and words). Composes Block, Statement, Readout and Stepper.
- **Use it for:** The top of an order, order placed, paying for an accepted offer, and a pickup. One to a view, and the view's only Readout.
- **Not for:** A list of orders (ObjectRow with StatusChip); a figure about your own things (StatementBlock).
- **Built from:** [Block](#block), [Readout](#readout), [Statement](#statement), [Stepper](#stepper)
- **Used by:** pages `/order-placed`, `/orders/[id]`, `/orders/[id]/checkout`, `/payouts`
- **Import:** `@/components/commerce` (Buying and selling)

### PaymentModeNotice

- **Job:** Test-mode payments banner.
- **Use it for:** Payment surfaces while Stripe runs in test mode.
- **Built from:** no other shared component
- **Used by:** pages `/cart`, `/checkout`, `/listings/[id]`
- **Import:** `@/components/ui` (Buying and selling)

## Members

A member's profile and the people they follow.

### Avatar

- **Job:** A person: their photo, or the first letter of their name when they have none (one rule everywhere, `initialOf`), always in a circle. Sizes xs 24 · s 32 · sm 40 · md 48 · ml 56 · lg 64 · xl 88. Decorative unless `alt` is given, since a name usually stands beside it.
- **Use it for:** Every member's face. A part's photo goes through Media as a rounded square.
- **Built from:** [Media](#media)
- **Used by:** components [AccountRowList](#accountrowlist), [AppShell](#appshell), [CarHead](#carhead), [ConversationHead](#conversationhead), [ConversationRow](#conversationrow), [LivesheetBar](#livesheetbar), [PartCard](#partcard), [ProfileForm](#profileform), [ProfileHeader](#profileheader); pages `/listings/[id]`
- **Import:** `@/components/ui` (Members)

### ProfileHeader

- **Job:** Who a member is, beside their main car's photo (P-11): a raised block with their photo, their name as the statement, a grey line (handle, place, member since, a shop's returns) with an optional badge, their one line about themselves (the tagline), their links, the buttons and a one-line hint, then their facts as a FactLine under the block. The car's photo stands to the right from 1024px and comes first on a phone; nothing is drawn on it, and it develops as it lands. A car with no photo (`hasCar`) is the grey block with the garage mark; a member with no car has no box, and the block takes the full width.
- **Use it for:** The top of a member's profile, public (`/u/[username]`) and their own (`/profile`). A visitor gets Follow (black) and Share (grey) with the hint, which goes once they follow; the member gets Edit profile, Share and View public, all grey. Pass every button through `action` and the facts as `facts` (FactLine's pairs).
- **Not for:** Words or controls on the car's photo; a Store button (the Parts tab is the shop); parts for sale among the facts. Not for a car: that is CarHead.
- **Built from:** [Avatar](#avatar), [Block](#block), [FactLine](#factline), [Media](#media), [Statement](#statement), [WebsitePill](#websitepill)
- **Used by:** pages `/profile`, `/u/[username]`
- **Import:** `@/components/ui` (Members)

### WebsitePill

- **Job:** Quiet mono external-link pill.
- **Use it for:** Profile websites.
- **Built from:** [TextLink](#textlink)
- **Used by:** components [ProfileHeader](#profileheader)
- **Import:** `@/components/ui` (Members)

## Features

Workflows that live with their page and are not shared. Listed so you find them before building another.

### CheckoutSteps

- **Job:** The checkout workflow (shipping → payment), shared by cart and order checkout.
- **Use it for:** Feature-owned; the Stepper and field primitives inside it are the reusable parts.
- **Built from:** [AddressFields](#addressfields), [Block](#block), [Button](#button), [ButtonLink](#buttonlink), [Checkbox](#checkbox), [FieldHint](#fieldhint), [FormStatus](#formstatus), [HiddenField](#hiddenfield), [PlainInput](#plaininput), [RowList](#rowlist), [RowMeta](#rowmeta), [RowTitle](#rowtitle), [SectionLabel](#sectionlabel), [Stepper](#stepper), [SummaryLine](#summaryline), [TextField](#textfield), [TextLink](#textlink), [TileHead](#tilehead)
- **Used by:** pages `/checkout`, `/orders/[id]/checkout`
- **Import:** `@/app/(discover)/checkout/checkout-steps` (Buying and selling)

### ConversationComposer

- **Job:** ChatComposer wired to sendThreadMessage — About (deal) picker, private photo upload, and a send that was never confirmed (Retry sending, Discard reply). The reply itself lives in conversation-drafts.ts.
- **Use it for:** Feature-owned; replying in /messages.
- **Built from:** [Button](#button), [ChatComposer](#chatcomposer), [FieldHint](#fieldhint), [PlainSelect](#plainselect), [ResultNote](#resultnote)
- **Used by:** components [ThreadView](#threadview)
- **Import:** `@/features/commerce/conversation-composer` (Messages)

### FollowButton

- **Job:** Follow toggle with configurable labels. `primary`: the page's one black button, black until followed and grey after (a profile's head); without it, grey until followed (a row). Signed out it opens AuthIntentDialog, and the follow is made once the visitor is back and signed in (`resumeFollow`).
- **Use it for:** A member's profile (`primary`) and rows that suggest a member to follow. Only a member can be followed, not a car.
- **Built from:** [AuthIntentDialog](#authintentdialog), [FieldError](#fielderror), [Icon](#icon), [Pressable](#pressable)
- **Used by:** pages `/home`, `/saved`, `/u/[username]`
- **Import:** `@/features/social/buttons` (Members)

### GarageCarCard

- **Job:** One of the member's cars on the Garage (G-7, `.gcard`): the photo with nothing on it, the name (the link to Manage), a FactLine (mods · for sale · sold), how many parts are listed for it in words with Shop them (G-6), then List a part and Manage. A car that isn't listed says so and links to its details. Stacked from 640px, sideways with a 120px photo on a phone.
- **Use it for:** Garage only. The public vehicle row is VehicleCard.
- **Not for:** A large figure or a panel (G-7), words on the photo, and a count for a car that isn't listed.
- **Built from:** [ButtonLink](#buttonlink), [FactLine](#factline), [Media](#media), [TextLink](#textlink)
- **Used by:** pages `/garage`
- **Import:** `@/app/(product)/garage/garage-car-card` (Cards and rows)

### ImportFlow

- **Job:** The Existing Listing Importer flow (0047): URL/paste source input, honest state-driven progress, paste fallback on the same import, multi-item picker — hands off to SellForm for review.
- **Use it for:** Feature-owned at /sell/import; it composes Alert/Stepper/TextField/TextArea/Button — extend those, don't fork this.
- **Not for:** Any other prefill path — Garage → Sell goes through SellFormInitialValues directly.
- **Built from:** [Alert](#alert), [Block](#block), [Button](#button), [Checkbox](#checkbox), [Deck](#deck), [HiddenField](#hiddenfield), [Note](#note), [ObjectRow](#objectrow), [RowList](#rowlist), [Ruler](#ruler), [Statement](#statement), [Stepper](#stepper), [TextArea](#textarea), [TextField](#textfield), [TextLink](#textlink)
- **Used by:** pages `/sell/import`
- **Import:** `@/app/(product)/sell/import/import-flow` (Buying and selling)

### ListingCartButton

- **Job:** Add to cart on a part card: one round action that adds in place, and links to the cart once the part is in.
- **Use it for:** PartCard's price line (Marketplace form).
- **Built from:** [Icon](#icon), [Pressable](#pressable), [Toast](#toast)
- **Used by:** components [PartCard](#partcard)
- **Import:** `@/features/commerce/quick-commerce` (Buying and selling)

### OfferDecision

- **Job:** Accept · Counter · Pass / Accept counter · Withdraw for a live offer, by side and status. A seller never sees Accept on their own counter. `amountShown={false}` leaves the card's amount out where the page already leads with it; the buttons keep theirs ("Accept $1,300").
- **Use it for:** The offer page and the conversation — the same decision wherever the offer is discussed.
- **Built from:** [Button](#button), [ConfirmDialog](#confirmdialog), [OfferCard](#offercard), [ResultNote](#resultnote), [Ruler](#ruler), [TextField](#textfield)
- **Used by:** components [ThreadView](#threadview); pages `/offers/[id]`
- **Import:** `@/features/commerce/offer-decision` (Buying and selling)

### ProfileBody

- **Job:** The public profile's tabbed body: Overview, Garage, Parts (the member's store) and Reviews. A member with nothing to show gets the empty state on Overview.
- **Use it for:** Profile routes.
- **Built from:** [Alert](#alert), [ButtonLink](#buttonlink), [EmptyState](#emptystate), [Note](#note), [ObjectRow](#objectrow), [RatingStars](#ratingstars), [RowList](#rowlist), [SheetTabs](#sheettabs), [TextLink](#textlink), [TileHead](#tilehead), [VehicleCard](#vehiclecard), [VehicleList](#vehiclelist)
- **Used by:** pages `/profile`, `/u/[username]`
- **Import:** `@/components/profile/profile-body` (Members)

### ProfileForm

- **Job:** The one profile form, wired to `updateProfile`: the photo, display name, headline, location, country, store note and the three links, in that order. `place="dialog"` runs every field the dialog's width and says the result in the dialog's foot; `place="page"` keeps a field's cap and says it in the save row. What is typed outlasts a refused save.
- **Use it for:** "Edit profile" on the Profile page (in a Dialog) and Settings → Profile (on the page). Both show the same fields and send the same post.
- **Not for:** A second form that edits a profile, or one with some of the fields: `updateProfile` refuses a post that leaves the country or the store note out.
- **Built from:** [ActionFooter](#actionfooter), [Avatar](#avatar), [Button](#button), [DialogActions](#dialogactions), [FieldError](#fielderror), [FormField](#formfield), [HiddenField](#hiddenfield), [PlainInput](#plaininput), [ResultNote](#resultnote), [Select](#select), [TextField](#textfield)
- **Used by:** pages `/profile`, `/settings`
- **Import:** `@/features/profile/profile-form` (Members)

### ReportButton

- **Job:** A quiet "Report …" link that opens the report dialog (reason + detail) and files to the admin review queue. Subjects: listing, user, car — the wording follows the subject ("Report this listing", "Report this build"). Guests get the sign-in explanation (AuthIntentDialog) instead; back and signed in (`resume`), the report dialog is open, never sent for them.
- **Use it for:** Listing pages, profiles, build pages and a conversation header. Never on the viewer's own content.
- **Built from:** [AuthIntentDialog](#authintentdialog), [Button](#button), [Dialog](#dialog), [DialogPanel](#dialogpanel), [DialogTitle](#dialogtitle), [FieldError](#fielderror), [FieldHint](#fieldhint), [HiddenField](#hiddenfield), [ResultNote](#resultnote), [Select](#select), [TextArea](#textarea), [TextLink](#textlink)
- **Used by:** pages `/cars/[slug]`, `/listings/[id]`, `/messages/[id]`, `/u/[username]`
- **Import:** `@/features/moderation/report-button` (Members)

### SaveButton

- **Job:** Save toggle. Full-size (label) on detail pages; `variant="icon"` is the bookmark-only form for card floors.
- **Use it for:** PDP / car sheet headers (full); marketplace and store cards (icon).
- **Built from:** [AuthIntentDialog](#authintentdialog), [FieldError](#fielderror), [Icon](#icon), [Pressable](#pressable)
- **Used by:** components [PartCard](#partcard); pages `/cars/[slug]`, `/listings/[id]`, `/saved`
- **Import:** `@/features/social/buttons` (Members)

### SellForm

- **Job:** The listing create/edit workflow (also used by Edit Listing).
- **Use it for:** Feature-owned; compose FormSection/ValidationSummary/fields from it, don't fork it.
- **Built from:** [ActionFooter](#actionfooter), [Alert](#alert), [Badge](#badge), [Block](#block), [Button](#button), [Checkbox](#checkbox), [ChoiceGroup](#choicegroup), [Deck](#deck), [Disclosure](#disclosure), [DropZone](#dropzone), [EditablePhotos](#editablephotos), [FieldError](#fielderror), [FieldGroup](#fieldgroup), [FieldHint](#fieldhint), [FieldRow](#fieldrow), [FormSection](#formsection), [FormSectionNav](#formsectionnav), [HiddenField](#hiddenfield), [Note](#note), [Panel](#panel), [QueuedPhotoFailures](#queuedphotofailures), [QueuedPhotoTile](#queuedphototile), [Radio](#radio), [SectionLabel](#sectionlabel), [Statement](#statement), [SuggestionList](#suggestionlist), [SwitchRow](#switchrow), [TextArea](#textarea), [TextField](#textfield), [TextLink](#textlink), [ValidationSummary](#validationsummary)
- **Used by:** pages `/listings/[id]/edit`, `/sell`
- **Import:** `@/app/(product)/sell/sell-form` (Buying and selling)

### ThreadView

- **Job:** One person's conversation: runs, events and day breaks in the reader's timezone, live offer decisions, the composer, live updates.
- **Use it for:** Feature-owned; its grammar is MessageRun/MessageBubble/ThreadEvent/ChatComposer.
- **Built from:** [Alert](#alert), [Button](#button), [ConversationComposer](#conversationcomposer), [FieldHint](#fieldhint), [MessageBubble](#messagebubble), [MessageRun](#messagerun), [OfferDecision](#offerdecision), [TextLink](#textlink), [ThreadDivider](#threaddivider), [ThreadEvent](#threadevent)
- **Used by:** pages `/messages`
- **Import:** `@/app/(product)/messages/[id]/thread-view` (Messages)
