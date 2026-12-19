# Decision: Home's wall answers a choice at once

**Status: decided 17 December 2026 (Neil); its explanation rewritten 18 December 2026 after review.**

The plan is [`../plans/2026-12-home-narrows-in-place.md`](../plans/2026-12-home-narrows-in-place.md).

## The ruling

**Home answers a choice immediately.**

- The control changes on the tap.
- Parts on screen that belong to the new wall move at once, under words that say what they are. When none are there, the old wall dims under its old words while Home asks for them.
- Parts on screen are used this way for fifteen minutes after they reached the browser, on its own clock. After that Home waits for the server. (The orchestrator's ruling, 18 December 2026, against the review's one minute, which was for parts read ahead and never seen. Neil may overturn it.)
- Reading ahead (a few of the member's other walls, after the first page has drawn) is for later, behind a switch that is off. That work can be interrupted, and a choice always comes first.
- The server decides which parts belong, their order, their fit evidence and their count. A preview never shows that nothing is available. A part missing from a fresh first page may only have moved further down.
- The work starts from the member's garage and follows. No wall is prepared for every catalogue model. The cost of popular, rare and empty results is measured against the whole Home request.
- Back restores the member's place. Private walls live only in that member's tab memory, and are cleared when the account changes.

This replaces `DESIGN.md`'s "It dims while the new one loads".

## Why

- Tuner's Home moves in the same frame as the tap, and that is what makes it feel tuned rather than browsed. That is DESIGN.md's thesis: movement is the page answering.
- A wall that dims, waits and then redraws can't answer in that frame. Its movement starts a server round trip late, on every tap.

## What it costs, and why that is acceptable

- **Parts have to be in the browser before the tap, when they can be.** Today that is the parts on screen. Reading ahead, when it comes, reads at most eight walls: all parts, each car in the band (at most six) and Following. It reuses the page already drawn, and runs two walls at a time to start with.
- **Neil's condition (17 December 2026): it must hold for millions of car models, with an individual car for every member.**
  - Reading ahead starts from the member's own cars, read from their session, never from the catalogue.
  - The number of models doesn't decide how many walls are read. How many rows each read examines depends on how many parts match.
  - Measured on 17 December 2026 at two million parts, the fit reads don't yet walk their index. Six popular cars cost 0.9 to 1.2 s, and 30 or more time out. Making them walk it is a separate database change that lands first.
  - The measurement seed has 400 models. Millions of models are measured with that change.
- **A request to the server is never held behind reading ahead.** Next runs a page's server actions one at a time. So when reading ahead comes, it and taps go through a private Route Handler, which keeps its own origin, session and rate checks.
- **The server stays the truth.** Every tap still asks the server, and the wall is reconciled with its answer. A preview is a head start, never a claim. The sentence's figure is never guessed, and an incomplete page never gives a total or an ending.

## Not chosen

- **Reading the whole catalogue, or a model's whole list, into the browser.** It doesn't scale to millions of parts.
- **Keeping walls ready on the server per model.** It costs work for models no one is looking at, and goes stale.
- **Server actions for reading ahead.** They would queue a tap behind the reading.
- **Treating a card missing from a fresh first page as sold.** A newer listing may only have pushed it down.
- **Reading only on intent** (when a finger lands), on its own. It may be added beside reading ahead when idle, where it helps. How much it gains hasn't been measured.
