---
version: 1.0.0
name: Tuner
current_as_of: "2026-12-15"
description: >
  DRVN's design system. Black is what you have chosen, grey is everything else,
  and one red needle shows where you are.
reference: "The Tuner mockup, design-mockups/tuner/ on Neil's Mac (kit.html shows every piece). It is not in the repo"
source_of_truth: "src/app/styles/00-tokens-base.css for values, src/components/registry.ts for components"
themes: [light, dark]

colors:
  canvas:    "#ECECEA"  # the page
  canvas-2:  "#E0E0DD"  # grey buttons, fields, quiet blocks
  canvas-3:  "#D2D2CF"  # hover on canvas-2, and the space a photo loads into. No small text on it
  raised:    "#F8F8F7"  # blocks and cards
  ink:       "#0B0B0B"  # text, and anything chosen
  ink-2:     "#3E3E3C"  # secondary text
  ink-3:     "#636361"  # labels and small grey text
  tone:      "#858582"  # the second tone of a statement. 24px and up only
  on-ink:    "#F8F8F7"
  hair:      "rgba(11,11,11,0.10)"
  signal:    "#EE3124"  # the needle, an unread dot, the wordmark's dot
  danger:    "#B02318"  # an error, in words
  ok:        "#1F5F39"  # done, paid, delivered
  warn:      "#7A4F00"  # held money, work that is due
  info:      "#1D5C8A"  # on its way, a neutral note
  panel:     "#0B0B0B"
  panel-ink: "#F8F8F7"
  panel-tone: "#8E8E8B"

colors-dark:
  canvas:    "#0A0A0A"
  canvas-2:  "#191919"
  canvas-3:  "#262625"
  raised:    "#131313"
  ink:       "#F3F3F1"
  ink-2:     "#BDBDBA"
  ink-3:     "#949491"
  tone:      "#767673"
  on-ink:    "#0A0A0A"
  hair:      "rgba(243,243,241,0.12)"
  signal:    "#FF4A3D"
  danger:    "#FF7A6E"
  ok:        "#7CC79A"
  warn:      "#E0B252"
  info:      "#7DB8E0"
  panel:     "#E9E9E6"  # the panel turns over: the one white block on a black page
  panel-ink: "#0A0A0A"
  panel-tone: "#666663"

typography:
  family: "Inter Tight"
  statement-xl: { fontSize: "64px", fontWeight: 600, lineHeight: 1.0,  letterSpacing: "-0.035em" }
  statement-l:  { fontSize: "48px", fontWeight: 600, lineHeight: 1.0,  letterSpacing: "-0.035em" }
  statement:    { fontSize: "40px", fontWeight: 600, lineHeight: 1.0,  letterSpacing: "-0.035em" }
  statement-s:  { fontSize: "32px", fontWeight: 600, lineHeight: 1.05, letterSpacing: "-0.035em" }  # a page title on a phone
  title:        { fontSize: "24px", fontWeight: 600, lineHeight: 1.15, letterSpacing: "-0.025em" }
  section:      { fontSize: "20px", fontWeight: 600, lineHeight: 1.2,  letterSpacing: "-0.025em" }
  price:        { fontSize: "18px", fontWeight: 600, lineHeight: 1.2,  letterSpacing: "-0.025em" }
  lead:         { fontSize: "18px, 20px from 768px", fontWeight: 500, lineHeight: 1.3, letterSpacing: "-0.02em" }  # a page's few sentences after its statement (Lead): never more than 20
  body:         { fontSize: "16px", fontWeight: 400, lineHeight: 1.45, letterSpacing: "-0.006em" }
  control:      { fontSize: "16px", fontWeight: 600, lineHeight: 1.2,  letterSpacing: "-0.012em" }
  small:        { fontSize: "14px", fontWeight: 400, lineHeight: 1.4 }
  label:        { fontSize: "12px", fontWeight: 500, lineHeight: 1.35 }

spacing: [4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96]
touch: { minimum: "40px", control: "44px", small: "32px pill, 40px reach", large: "56px pill" }

rounded:
  pill:  "999px"  # anything you press
  stage: "28px"   # dialogs, sheets, the largest photos
  block: "24px"   # blocks, cards, the panel
  photo: "16px"   # a photo inside a block: 24 less the block's 8 of padding, so the corners run parallel
  field: "12px"   # fields, thumbnails

motion:
  press:  "80ms down, 180ms back, spring"
  small:  "spring: goes 4% past and returns"
  large:  "settle: no overshoot, 520 to 640ms; the large photo at a page's head, 900ms"
  fade:   "140 to 260ms"
---

# Tuner, the DRVN design system

> **Approved by Neil, 15 December 2026.** The app is on this system. Where `docs/site/` and this file disagree about design, this file wins.

**Black is what you have chosen. Grey is everything else. One red needle shows where you are.**

Someone tunes DRVN to their car. A page starts as everything, in grey, and each choice turns its words and its pill black. You read a page by reading the black.

## The thesis

**DRVN is tuned to the member's car, not browsed.** A choice changes the words, the controls and the parts where the person is looking, so they never lose where they were. Six choices follow from it:

1. **The page says what it shows, in a sentence.** Not a title and a row of filters, but one statement in two tones. Once something is chosen, its black words are exactly what was chosen. With nothing chosen, the sentence's lead carries it ("Parts for sale").
2. **Black is emphasis, and it is kept for a few things.** It marks the chosen control, the one thing to press next, and the strongest facts, such as a seller-stated fit. Grey holds the supporting words. No bold for decoration. Red marks one place only: where you are.
3. **Words outweigh controls.** A control beside a statement is small and quiet. Clear is a 32px pill with a 40px reach, beside words up to 66px. It follows the sentence's last word and wraps with it, so it has room however long a car's name is, and it is never lost among the filters. The sentence is one size at each width and wraps as it needs to: Home's is 30px on a phone and grows from 44px to 66px wide, a little tighter than a statement (its drawing's own sizes), so a car's long name takes a line less. Only its opening sentence has a line break of its own, "Shop all parts" then "for sale". The head keeps the height of two lines at every width, the usual sentence's, so the cars below stay put between most choices; a sentence that needs a third line takes it, and what is below slides once. On a phone Home's search is a field of its own above the sentence, the page's full width, 28px clear of it. The statement leads; the control serves it.
4. **Space says what belongs together.** Tight inside a thing: the text in a Home card is 4px apart. Wide between things: 24px between Home's sentence and the tabs under it on a phone, 40px on a wide screen. Nothing is separated by a line when space can do it.
5. **Photographs carry most of the colour.** The interface is grey and black, so the parts and the cars are the colour on the page. The red needle marks the chosen place. Other colour follows "Colour" below.
6. **Name things short where room is short.** A part type's pill on a phone has a short name you still know ("Turbos", "Big brake kits"). The six categories are the exception: their pills say the full name at every width ("Brakes & Suspension"). The sentence and wide screens say the full name ("Turbos & Superchargers").

**Movement is the page answering.** Every movement says one of three things:

- *this is what you touched*: it gives under the finger;
- *this is what changed*: the black piece slides, the needle swings, the words fade up;
- *this is where it went*: parts that stay glide to their new places, and a chosen pill's row unfolds out of it.

Movement confirms a press, explains a change, or helps someone follow an arrival: a page's first screen coming in, an ending's marks as it comes into view. Nothing moves to decorate, and nothing rises as it is scrolled to.

Small things spring, because they are touched; large things settle, because they are looked at. What leaves goes first and fast. What arrives comes after, one piece at a time in reading order, so the eye follows the change instead of being shown a new page.

The answer starts in the same frame as the tap: the pill turns black at once. A person can always tap again before it finishes. With less movement asked for, every change is a cut.

## What is fixed and what is not

**Fixed, and checked by a machine:**

1. **Spacing is on the 4 and 8 pixel grid.** The steps are in the block above. Nothing between them.
2. **Screens are built from the shared components.** See [Using components](#using-components).
3. **Text can be read.** 4.5 to 1 against what it sits on, in both themes. Type of 24px and up may go to 3 to 1 on the page or on a block.

**Everything else in this file is the house style, not a law.** It is how DRVN looks when nobody has a reason to do otherwise. With a good reason, change it here first, then everywhere at once by changing the value or the component. Never as a one-off on one page.

What a page contains, and what it may claim about a part, is in [`docs/PRD.md`](docs/PRD.md), not here.

## Using components

**If a component exists for it, use it.** Do not rebuild it, copy its markup, or type its style names onto a page.

The order to work in:

1. **Look.** Read the component map (`docs/component-map.md`): every component, what it is built from, and which pages use it. Then look at it at `/docs/components`.
2. **Use it.** If it nearly fits, add an option to it, so every page can have that option.
3. **Only if nothing fits, make one.** Build it from existing components and the values in this file. Add it to the registry with an example, in the same change. Then use it.

A change to how something looks or is built is made in one place: the value, or the component. If a change needs the same edit on two pages, something is missing from the system. Add the missing piece.

What the checks refuse:

| Refused | Use instead |
|---|---|
| A bare `<button>`, `<input>`, `<select>` or `<textarea>` on a page | The button and field components |
| A component's style name typed onto a page | The component |
| A colour, text size, corner or shadow typed as a number | A value from this file |
| A new shared component with no registry entry or no example | Add both in the same change |
| An example on `/docs/components` that copies markup | Draw it with the real component |
| A shared component that nothing uses | Use it or delete it |

There are three layers, and each is built only from the one above it: **components** (a button, a card), **shells** (the menus, a page's frame, a list beside a detail), **pages** (data and words placed in a shell).

> The map is generated from the registry and the imports by `npm run docs:components`, and a check fails when it is out of date. The checks for a bare control and a style name typed onto a page are still being built in the plan's "Gaps" phase.

## Type

One typeface, **Inter Tight**. Nothing in capitals, no second typeface.

- **A statement is the largest thing on a page and has two tones.** It is grey, with the words that carry it in black: "Nothing listed for your **2019 Alfa Romeo Giulia Quadrifoglio** yet". Where the person has chosen something, the black words are what they chose and nothing more: "**Performance** parts for sale", "**9** parts in **Exhaust & Downpipes** for your **2022 BMW M4**". With no words picked out, it is all black.
- A car's name is ordinary text that wraps. Try every layout with a long one.
- **A lead** is the few sentences a page leads with after its statement, such as the owner's words about their car: a size above body, 18px on a phone and 20 from 768px, never more (Neil, 18 December 2026). Its first sentence is black and the rest dark grey.
- A label is a short grey line above what it names, in sentence case.
- Figures that line up or change use equal-width digits.
- **Typed money is read the way a person writes it.** "$1,250", "1250" and "1,250.50" mean the same in every field, and "12,50" is refused with the reason. A form has one large amount at most, its main one (an asking price, an offer, a counter-offer); a smaller amount beside it uses the small field (`docs/decisions/interaction-consistency.md`).

## Colour

Greys, one black, and red as a signal.

- **Black means chosen, or the next thing to press.** The current menu row, the chosen tab, a chosen filter. One black button to a view; the rest are grey.
- **Red is a mark, never a surface.** The needle, an unread dot, the dot in the wordmark. Not a button, a count or a word.
- **Order states use four quiet colours**, on a small mark only: the dot before the state's word, which stays in ink (an amber word comes out brown). Green: done, paid, delivered. Amber: money held, something due. Blue: on its way. Deep red: failed, or an error. A tag in the amber state is ink words on the amber tint: the tint carries the state. The word always says it too, so colour is never the only sign.
- Blocks are told from the page by their colour, not by outlines or shadows. Only things that float (menus, dialogs) have a shadow.

### Dark

The same names with other values. No component has a dark rule of its own. The black panel turns over and becomes the one white block on the page.

The moon icon is the only theme control for members: in the top bar on a wide screen, and at the foot of the phone menu, always in view, beside Sign out. Settings has none.

## Layout

- Content is at most 1240px wide, 720px for reading. The side menu is 232px, or 72px folded. The top bar is 64px.
- Cards sit 20px apart sideways and 24px down on a wide screen, 8px apart on a phone. Home's wall is 12px apart on a phone, as its drawing has it.
- The phone is judged first, at 390px. Then 1440px, as its own arrangement and not a stretched phone.
- Rows may scroll sideways on a phone where that suits what is in them. Show part of the next item so it is plain there is more.
- The phone's top bar is the same on every page: the wordmark, then notifications, saved, the cart and the menu button. Signed out it is the wordmark, the cart and the menu button. No page adds an icon to it or takes one away.
- The phone's bottom bar is icons only, with a dot under the current one. The Marketplace's icon is the magnifier and its name in every menu is Search: this bar, the phone's menu and the side menu.
- The phone's bottom bar is on every page but checkout and the sell form (editing a listing is the sell form). It holds the bottom edge. A page's own bottom surface sits above it: a part page's buy bar and the cart's checkout bar float 12px over it, and a conversation's reply box is pinned to its top. When the bar slides away on a scroll down they come down to the edge with it; while the keyboard is up the bar is gone and the reply box has the edge. A part page's buy bar is up only while the page's own Buy now is not whole on screen, and while it is up that button is not drawn: one Buy now at a time, never a slice of a second.
- The Marketplace with nothing chosen is a front: the car's card and two notes, categories, part types, three more ways to shop, then the newest parts. A phone starts with the search field, 16px under the top bar as Home's is. Its first row and its part types slide on a phone, the next card plainly cut by the edge; only the part types have a Ruler, so there is never a second needle in view.
- A list on the Marketplace has a title and one row of controls, and no column beside the parts. On a phone the space over the title and under it is the same, 40px on every category; the car's pill is 8px over the row, and the parts 24px under it. A part card there may be as narrow as 192px from 1024px (224px everywhere else), so five fit at 1440 with the side menu open.
- Do not build a layout around how many parts exist. It has to look right with one and with a thousand.

## Shape

Anything you press is a pill, 44px tall. A page's one main action (Buy now, an offer's Accept, the front door's first button) may be the large pill, 56px with its words at 17px. A small pill, 32px in the small type, sits beside larger words it must not outweigh (Clear beside Home's sentence); an invisible edge round it keeps its reach at 40px. A chip, a pill you choose with (a filter, a category, a grade), is a step under a button: the small type at the control's weight, 40px tall. A segmented pair is a page's tabs and keeps the control type. Anything that holds things is a block with soft corners. A photo inside a block has corners that run parallel to the block's.

Parts are photographed at **4:3 or square**, never taller than wide. A car is the member's own photo. In Home's band it is small, 3:2 with round ends, and never a circle, which cuts off too much of the car. When there is none, the space is held by a plain grey block with the garage mark. Nothing is written over a photo of a car.

Where a member puts their photos in order, a part's or a car's, the first photo is the cover and says so with a small Cover label. A photo there has one control, a round More on its corner that opens its menu. It is dragged to reorder it, and the menu makes the same moves. No arrows, star, pencil or cross sit on a photo. This is the one place a word and a control are on a photo of a car (`EditablePhotos`).

The six categories each have one solid shape, and they are the only solid icons; every other icon is a line, drawn 2px thick. On the phone's bottom bar the icons are 26px and the current one's line is 2.5px, so it reads heavier as well as darker; List a part's plus is 22px inside its pill.

| Category | Shape |
|---|---|
| Performance | A cross |
| Engine | An eight-sided nut |
| Exterior and body | A square |
| Interior and lighting | A seat back: round at the top, flat at the bottom |
| Brakes and suspension | Three bars, a little thicker than the gaps between them |
| Wheels and tires | A disc |

## Dialogs and sheets

- **A dialog opens in the centre of the screen. A sheet rises from the bottom.** A dialog is a question or a short form, at every width. A sheet is a phone's picker or set of filters, such as the Marketplace's Filters, Part type and the car's. The same choices are a panel under their pill on a wide screen (`Popover`).
- **Every sheet has its name and a round × at the top. A dialog has one Close, in its corner.** Nothing under a form only closes it. A question's two answers ("Keep it" beside "Delete") are not a second Close. The ×, the scrim and Escape close a sheet the same way, and what was not applied is dropped. The Marketplace's Filters applies each choice as it is pressed, so there is nothing to drop: its foot is Reset and Show parts.
- **An action asks first when money moves or the step cannot be taken back, and only then.** Accepting an offer, accepting a refund, refunding a buyer on a return and closing a dispute ask, as marking an order dispatched does. The question says what will happen, with the amount and the other person's name. Its button repeats the verb and the amount, and the other button leaves things as they are. Passing, withdrawing and countering are one tap (`docs/decisions/interaction-consistency.md`).

## Validation

- **A missing or wrong field says so on DRVN's own line, under the field, in red words.** The field takes a thin red ring. The browser's own bubble is never used: it looks different in Chrome, Safari and Firefox.
- **It shows when the form is sent, and not before.** Every problem shows at once, each under its own field. The page moves to the first one and puts the cursor in it. Nothing is sent.
- **A field's line goes when that field is changed.** The others stay until they are changed or the form is sent again.
- **One sentence per problem, in plain words that say what to do**: "Enter your email address.", "ZIP code is required.". Where the server already has a sentence for the same problem, the field says the same one. When the server refuses and names a field, its reason shows on that field's line; otherwise it shows by the button.
- **A field keeps what it is.** `required`, `type`, `inputMode` and `autoComplete` stay on the field, so a screen reader hears "required", a phone shows the right keyboard and autofill works. The form is `noValidate` and `useFieldErrors` (`src/components/ui/use-field-errors.ts`) reads the same rules. Every form uses it; `src/app/browser-bubble.test.ts` refuses a form that is left to the browser.
- **A refused save keeps what was typed.**

## Saying it worked

"It worked" has two looks, and one rule chooses between them: where you are when it is said.

- **You stay on the page: a tick beside the button.** A green chip with a tick that draws itself, and the words ("Profile saved", "Counter sent"). `ActionFooter` shows it in a save row; `ResultNote` shows it beside any other button. It stops being shown when what it says is no longer true: a form that is changed again loses its "Saved".
- **You land on another page: one line at the top of that page.** `Alert` with `tone="ok"` and a ✓, above the page's content: "Listing deleted", "Car deleted", "Draft saved", "Order placed". The action sends a flag in the address (`?deleted=1`) and the page it lands on draws the line. A sentence under it is for what happens next, and only when the person needs it.
- **No third look.** No toast, no green words without a tick, no plain grey line. A switch that saves as you change it is the one exception: it has no button to stand beside, so it says "Saved" in the line under its group. Not yet moved: the staff console's dialogs still say it in a toast.
- **A busy button keeps its fill.** While its work is in flight a button says what it is doing ("Saving…") in its own colour: black stays black, grey stays grey. `Button` does this with `loading` and `pendingLabel`. Only a button that cannot be pressed is grey or faded, so never switch a button off to show that it is working.

## Movement

DRVN should feel good to use, so things move when you touch them. Movement answers the person: it shows what changed and where it went.

| When | What happens |
|---|---|
| You press something | It gives to about 96% and springs back. A row gives to 98.5% |
| You choose something | The black piece slides to it. The needle swings to its place |
| A list is narrowed | It answers the choice at once. When matching parts are already there, the list narrows in place; otherwise it dims while the answer arrives. Parts that go leave first, parts that stay glide, and new parts rise. The server confirms the result ([decision](docs/decisions/home-narrows-in-place.md); built: the dim while the answer arrives, leaving first, the glide in a wave, the rise and, on Home, the eased height, the rolling count and narrowing in place: the parts on screen that belong to the new wall show at the tap (for fifteen minutes after they reached the page), under that wall's words with no count or ending, and the server's wall glides from them. A car's heading changes twice, the words at the tap and then the count; with nothing to show, the old words stay over the dimmed wall). Chosen from down Home's wall, the page goes back to its top: a smooth scroll within a screen and a half, otherwise a cut, and the wall arrives there afresh |
| A status or a count changes | Its new words fade up as the old ones fade |
| A figure changes | Its digits roll. A figure never rolls up from zero as a page opens, except Home's count, which rolls up from 0 as Home opens, as its drawing does (never after a Back) |
| Something is done | A tick draws itself where you pressed, in place of a message that floats up |
| You send a message | It lifts into its place in the thread |
| You open a part | Its photo grows into the part page's photo, and goes back the same way |
| A car's large photo lands | It comes up from its grey block, as a print develops |
| You choose a tab | Its panel rises into place |
| You change page | A short cross-fade. The black pill travels down the menu |
| You come from another section | The first screen rises into place, top first |
| You change theme | A red line crosses the screen with the other theme behind it |

### The patterns, with their times

Each movement above is one of these, so the same thing moves the same way on every page. They come from Tuner's Home drawing. The last column says what the app has today, not what is planned. The times are named values (`--t-say`, `--t-deal` and the rest, in the tokens), so a page that uses a pattern takes its time from there. `spring` and `settle` are the shared curves (`--ease-spring`, `--ease-settle`), `fade` is `--ease-fade`.

| Pattern | What moves | Time | In the app |
|---|---|---|---|
| **Give** | A pressed control shrinks: a pill to 96%, a round icon button to 88%, a photo to 97.5%, a row to 98.5%. A mark turned on (Save, Like) springs in from 70% | 80ms down, back on spring; mark 320ms spring | Pills, round icons, photos, every row that is one link (ObjectRow, offers, messages, cars), a switch's knob, Save and Like |
| **Choose** | The black piece slides to the chosen pill. A category's shape answers its own way: <ul><li>the cross turns a quarter;</li><li>the nut turns 135°;</li><li>the square springs from half its size;</li><li>the seat back flips;</li><li>the bars grow from 30% of their height;</li><li>the disc slides in and grows.</li></ul>A × grows in after the word | piece 520ms spring; shape 420ms spring; × 320ms settle | Yes: any chosen pill with a shape turns it (CategoryShape); the × on Home, on a chosen category and a chosen part type; the band's tabs and cars; in the car picker, the make or model slides into the field from where it was pressed |
| **Unfold** | A chosen pill's own row opens below it. Its pills are dealt out from the chosen one: from its place, 12px up and at 86%, one after another. A turn arrow draws itself before them. What a Disclosure opens comes down from 8px under its words | row 420ms settle; pills 480ms spring, 28ms apart from 50ms; arrow 300ms after 40ms | FilterGroup and ChoiceGroup `deal`: Home, the Marketplace's part types, Sell's part types; every Disclosure; the band's cars, whose row opens under My cars with nothing dealt; the car picker's list, which comes down from under its field |
| **Appear beside** | A small control that comes with a choice (Clear) springs in from 70%, after what it belongs to | 420ms spring, 140ms after | Yes, Home |
| **Say** | Words change once, when the answer is in: the new words fade up from 8px below as the old fade | new 360ms settle; old 200ms fade | Home's statement; `Said` for status words and changing lines: StatusChip, DealChip, the Marketplace's results line, Offers' and Orders' waiting counts |
| **Swing** | The needle swings to the chosen word, and a row wider than the screen slides with it. Where the ruler can be slid (the band), the needle comes to the finger and follows it, the ticks rise in a wave round it, wider the faster it goes, and the choice it passes is lit; let go, it swings to that choice | 520ms spring; on arrival 640ms settle; the wave up and down 420ms spring | Yes; slid on Home |
| **Narrow** | <ul><li>While the new list loads, the old one dims to 40% (Home's wall, 50%).</li><li>Parts that go shrink to 94% and fade, first.</li><li>Parts that stay glide to their places, in a wave down the screen.</li><li>New parts rise after them, one after another: 24px for cards, 12px for rows, at most six steps.</li><li>Home's wall moves as the drawing: the wave follows how far down the screen each part stands, the new parts in view rise top row first then left to right, at most twelve steps, and the wall's height eases, so its end slides up.</li></ul> | leave 180ms; glide 580ms settle, waved up to 70ms; rise from 90ms, 30ms apart. Home's wall: glide and height `--t-wall` 460ms settle (`--t-wall-wide` 560ms from 901px); rise 24px from 90ms, 30ms apart, fading in over `--t-rise-fade` 300ms | The Marketplace (PartGrid `narrows`) and `Narrowing` around every list a row of filters narrows: Saved, My listings, Offers, Orders, Notifications, the staff queues; Home's wall (ColumnWall `glide`). A new page of the list, a Back or a refresh is still. Only Home's height is eased. Home's wall narrows in place at the tap where it has the parts, and dims only where it has none (`docs/plans/2026-12-home-narrows-in-place.md`). The drawing rises 26px; the app rises 24, on the grid |
| **Roll** | A figure's digits roll to the new figure, units first. A price, a total or an offer rolls only when it changes, and is drawn still as its page opens. Home's count rolls up from 0 as Home opens (as the drawing does; never after a Back), from the old count when the sentence had one (its words then change with no fade), and up from 0 as its words fade up when it had none | 2.2's roll, digits apart by `--t-roll-step` | Readout: the cart and checkout totals, the offer. RollingFigure: the count in Home's sentence |
| **Tick** | Something done says so where it was pressed: a tick draws itself along its stroke before the words. A step done while watched draws its tick over its numeral | 300ms settle | Button `done`, ActionFooter's done status, the worded Save and Follow, the cart square, Save search, Stepper |
| **Send** | The member's own message, just sent, lifts into its place from 8px below and 96% | 360ms spring | The Messages thread. A thread opened is still |
| **Arrive** | Coming to a section from another one (a link, not Back, a refresh, a tab or a filter), the first screen rises 8px into place, top first. Home has its own: its rows come in in reading order, the band's tabs fade up where they stand and its cars come from 16px to the right, a row of pills from 10px below | 520ms settle, 40ms apart, at most six steps; Home's 520 to 560ms settle, 34 to 50ms apart | Every page (PageFade), but the staff console, signing in, the legal pages and a part opened from its card. Home its own way |
| **Develop** | The one large photo at the head of a page fades in from 3% larger as it lands; until then its grey block shows. A photo reached by Back, or whose link was only renewed, is still. Thumbnails, faces and photos in a list never develop | `--t-develop` 900ms settle | Media `develops`: CarHead (the Garage, a car's own page), ProfileHeader (the main car's photo). Not Manage, whose photo is small |
| **Turn to** | The panel of the tab just chosen fades in and rises 8px into place. The panel a page opens on does not | `--t-turn-to` 420ms settle | SheetTabs: the Garage, a car's page, profiles, the agent. Not the staff console. The drawing rises 10px; the app rises 8, on the grid |
| **Close** | An ending's marks (Home's six category shapes) rise 16px and turn from -24° into place as it comes into view | 720ms spring, 50ms apart (970ms for all six) | Yes: CategoryShapeRow `reveal`, on Home's end |

- The first answer comes at once. Nothing a person waits on takes longer than about 700ms. An ending's marks and a photo developing may run longer, because nothing waits on them.
- Things that arrive together come one after another, 28 to 50ms apart, in reading order, never more than six steps. Home's wall takes twelve, as the drawing does.
- Rises are on the grid: 8px for words, rows and a tab's panel, 12px for a row of a list, 16px for a band, 24px for a card.
- The staff console moves only to press, choose, narrow, say and tick.
- Small things spring. Large things settle without bouncing.
- What leaves goes first and fast. What arrives comes after.
- The next tap can always interrupt. Nothing makes a person wait to act.
- When a person has asked their device for less movement, every one of these is a plain cut.

The curves and times live in `src/lib/motion` and the CSS values, and are shared like any other value.

## Signature pieces

| Piece | What it is | Where it belongs |
|---|---|---|
| **Statement** | The two-tone sentence | The top of a page |
| **Panel** | Black, with fine vertical lines. White in dark | At most one to a page: what the page leads with or ends on |
| **Ruler** | A row of ticks with the red needle | Under a row of choices, marking the chosen one; under a row of cards that slides on a phone, showing how far along it is (`SlidingRow`). Never two in view |
| **Readout** | A very large figure whose digits roll | A price, an offer, "2 days". Never a number of parts: a count is a word in a sentence (RollingFigure) |
| **Band** | All parts, My cars and Following as three equal tabs in one grey pill on a Ruler, which can be slid from one to the next. Your cars open in a row under it only while My cars is chosen: each a grey pill with its own photo, 3:2 with round ends, and its full name, the year and make, small, over the model. The chosen tab and the chosen car are black. The bar is 56px tall, the whole width on a phone and 480px on a wide screen; a car is 64px tall, 72px on a wide screen. Why it is this way: `docs/decisions/home-whose-tabs.md` | Home |
| **Part card** | Photo first, then price and title | Anywhere a part is for sale |

## Checking a page

- 390 and 1440 wide, light and dark, against its drawing.
- A long car name ("2019 Alfa Romeo Giulia Quadrifoglio"), a car with no photo.
- Nothing to show, one thing, and very many.
- By keyboard: every control can be reached, and the ring that shows where you are follows the control's own corners.
- Text and boxes that only a script focuses (a failure message, a heading a panel opens on) are not controls and draw no ring; focus still goes there for screen readers.
- With reduced movement switched on.
- Nothing a thumb has to hit is smaller than 40px.
