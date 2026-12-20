# Decision: one way to say which car

**Status: decided 19 December 2026 (Neil).**

## The ruling

**Wherever a car is named, it is chosen the same way, from one list.** Garage, a listing's fitment, the Marketplace's vehicle and the front door use `CarPicker` (`src/components/commerce/car-picker.tsx`).

- When a car isn't in the list, the member can still type it. It is marked as not listed, and staff get it in a queue to add.
- The list is good, accurate and holds older and rarer cars, but it doesn't try to hold every car ever made.
- **A performance model with its own badge and its own parts is a car of its own in the list** (Focus RS, WRX STI, Elantra N). A part listed for the Focus is not shown as fitting the Focus RS, nor the other way round. A seller whose part fits both names both.
- **Names that aren't cars are left out of the picker, and never deleted.** A car or a link that already uses one keeps working.
- **Popular cars come first and the rest is behind one line.** A long list of models hardly anybody chooses is not shown to everybody (Neil, 19 December 2026, on seeing the full lists). Choosing Volkswagen shows about a dozen models and "Show every Volkswagen model". Typing finds every car either way.

## Why

- There were two lists that didn't agree: one for the garage, one for a listing's fitment. A part and a car could name the same model differently and never meet. The second list (`vehicle_makes`, `vehicle_models`, filled from a US government file as sellers typed) is gone: the app stopped reading it, then its two tables were dropped.
- Two fields, Make then Model, made somebody who knows they want "Golf R" say Volkswagen first.

## What was wrong with the list

It came from a US government file and from VehiclesDB, which reads vehicle registers. Migration 20261229100000 puts right what a person choosing a car would meet:

| Was | Now |
|---|---|
| Cars people modify were missing, such as the BMW 2002, Pontiac Trans Am and Citroën 2CV, and nearly every performance model | 9 makes and 193 models added by hand |
| 1,171 rows that aren't a car's name: motorhome builders under Fiat and Ford, body codes under Volkswagen, words such as "Sport", trims ("Accord EX"), one model spelled two ways | Hidden from the picker |
| Names written as nobody writes them ("Brz", "Nsx") | 135 models and 2 makes with their capitals put right. Only capitals change, and every match ignores capitals |
| "Miata", "Evo" and "Crown Vic" found nothing | 110 models answer to the other names people type |

Audi's 80, 90, 100, 200, 4000, 5000 and V8 look like mistakes and aren't: they are what Audi called its cars until the 1990s, so they stay, behind "Show every Audi model".

## Every place a car is named

| Where | Today | With this work |
|---|---|---|
| Marketplace, "Choose a vehicle" | Make and Model fields | The picker, with a year. A make alone is enough |
| Front door, "What do you drive?" | Make and Model fields | The picker, with no year field; a year typed with the car goes along |
| Garage, Add a car | Year, Make and Model fields, or a VIN, or typed | The picker, with a year. The VIN stays and fills it in |
| Sign-up, "What do you drive?" | The same fields as Garage | The same picker as Garage |
| Garage, edit a car | Typed words | The picker, with a year |
| Sell, and editing a listing: what it fits | Typed words with suggestions from a second list | The picker as rows, each with a first and last year |
| Sell, after importing a listing | The same rows, filled from the advert | The same rows. A car the list doesn't have by exactly that name stays in the notes, in the advert's words |
| Staff console, cars not listed | Nothing | A queue at `/admin/cars`: staff choose the car it is with the same picker, add it to the list, or leave it as typed |
| Home, and "Your garage" in the Marketplace | The member's own cars as buttons | Nothing: these choose among cars already named |
| A saved search | Takes the Marketplace's vehicle as it is | Nothing: there is no car field in it |
| Search | Words | Nothing: it finds parts, not cars |
| The car on a part being sold (the source car) | The member's own cars | Nothing: the same |

## One pattern, two layouts

The picker may change its size and its year, and nothing else (Neil, 19 December 2026: as much consistency as possible, so people don't get confused).

| | `form` | `row` |
|---|---|---|
| For | One car | One of up to ten in a longer form |
| Labels | Shown | For screen readers; the fields say what they are |
| Year | One, beside the car, under it on a phone | A first and a last, with Remove, on the same line; on a second line on a phone |
| Typing, what matches, the order, the words, the black pills, the movement, a year typed with the car, "My car isn't listed" as the last line | The same | The same |

The hard cases, and what happens:

- **Ten rows on a phone with the keyboard up.** One list is open at a time. The row goes to the top of the screen and the list is as tall as the room the keyboard leaves.
- **In a sheet.** The list opens in the sheet and the sheet scrolls. Escape closes the list first, then the sheet. Where the list is always open (Add a car), it first clears what was typed, and with nothing typed closes the sheet.
- **A long make and model.** The names wrap inside the field, which grows.
- **By keyboard.** Tab goes field, chosen make and model, clear, year. Arrows move in the list, Enter chooses, Backspace steps back.
- **A slow connection.** The list says "Loading…" or "Looking…", and if it fails, "The list of cars couldn't be loaded" with Try again. "Nothing in the list matches" is said only when the list answered.

## How it was built, and what may be overturned

| Choice | Why |
|---|---|
| The 16 makes and about a dozen models of each long make are written by hand, as data on the catalogue (`picker_order`, migration 20261229090000) | The catalogue's popularity counts ordinary road cars worldwide. It puts Opel above Subaru, and a Nissan Dualis above a 350Z. When DRVN has enough garages and listings, what members own can order them instead |
| Every make with more than 14 models has its own list. A make without one shows everything | Filling in by the catalogue's popularity put junk first: "1937" for De Soto, "Bmw Alpina B3 3" for Alpina |
| What is hidden and what is added is written by hand (migration 20261229100000) | No rule tells a trim from a model, or the Volkswagen 181 from the body code 211. Anything hidden by mistake comes back by changing one value |
| The list opens in the page, under the field, never over what is below | On a phone, the keyboard leaves no room for a floating list |
| Makes with no models are left out | Choosing one led nowhere |
| The Marketplace's vehicle and the front door don't offer typing a car | A car that isn't listed has nothing to match parts with |
| A year typed with the car ("2013 genesis coupe") is kept | People say the car that way |
| Changing a car's make or model in the Garage either picks a listed car or makes it not listed | The old form kept the list's car when the typed words roughly matched, so "M3 Competition" could stay tied to the M3 after being retyped as something else. A fit nobody chose is a claim nobody made |
| A car typed by hand whose words are exactly a listed car's, model and all, is saved as that car | Neil, 20 December 2026: typing is only for a car the picker doesn't have, so a car that is in the list is never left as not listed. "M3 Competition" is still not the M3 |
| The picker shows US cars only: a car sold new in the US at any time, or one people there bring in and own (Japanese home-market cars over 25 years old, classic Minis, a Delta Integrale). The rest of the list is kept and left out of the picker (`catalog_models.outside_us`) | Neil, 20 December 2026: DRVN opens in the US, "Show every make" was long enough to put people off, and most of those cars can have no part listed until DRVN opens elsewhere. 269 makes became 136. `update catalog_models set hidden = false where outside_us` brings them back |
| A member who does have a car left out for not being a US car types it, and it is saved as that row. Staff can choose such a row for a typed car too | The member still gets their car's own identity, with no one having to add it. The row stays out of the picker |
| The VIN fills the picker in and the member checks it, before anything is saved | A wrong model was saved unseen before. Where the VIN names a model another way (328i for a 3 Series), the make is filled in and the model is asked for |
| What a part fits is tied to the list by its words, in the database | A name is unique in the list, so the words say one car or none, and the ids can't be wrong or forged. It also ties a car typed by hand when its words are exactly a listed car's, unlike the Garage, because buyers are already matched by those words |
| A car that isn't listed can be the main car, and Home says no part is matched to it | The member still owns it, and the line says what to do |
| The staff queue is read from the cars and parts themselves, gathered by their words, and only "leave it" is stored | A stored queue can disagree with the rows it is about. A car leaves it by being in the list |
| When staff add or choose a car, the typed words on every car and part that said it become the list's words | Fit is matched by the words, and one spelling is the point. The member's year and everything else stay. The dialog tells staff to choose only the same car: a wider one would make a part claim more fit than its seller wrote |
| A car staff add is in everyone's picker within a minute | Neil, 19 December 2026: it should not take a day. The list was kept by the CDN for a day because it hardly ever changed. A minute still keeps the picker quick, since a copy is refilled from memory, not the database |
| Staff can add a car, and can't hide, rename or reorder one, on the console | Those need care across every car already tied, and are done as data in a migration |
