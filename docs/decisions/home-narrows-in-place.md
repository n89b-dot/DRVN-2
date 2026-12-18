# Decision: Home's wall narrows in place

**Status: decided 17 December 2026 (Neil).**

The plan is [`../plans/2026-12-home-narrows-in-place.md`](../plans/2026-12-home-narrows-in-place.md).

## The ruling

A list that is narrowed answers in the same frame as the tap:

- the parts that go leave;
- the parts that stay glide to their new places;
- new parts rise as they arrive.

It dims while it loads only when none of the new list is there yet. This replaces `DESIGN.md`'s "It dims while the new one loads".

## Why

- Tuner's Home moves in the same frame as the tap, and that is what makes it feel tuned rather than browsed. That is DESIGN.md's thesis: movement is the page answering.
- A wall that dims, waits and then redraws cannot answer in that frame. Its movement starts a server round trip late, on every tap.

## What it costs, and why that is acceptable

- **The parts must be loaded before the tap.** Home reads each wall the member can choose ahead of time, after the page has drawn: all parts, each of their cars (at most six), and the sellers they follow.
- **Neil's condition (17 December 2026): it must hold for millions of car models, with an individual car for every member.**
  - The read ahead starts from the member's own cars, read from their session, never from the catalogue.
  - Each car's page is an indexed fit read. Measured on 17 December 2026 at two million parts, the fit reads do not yet walk their index: a popular car costs up to 151 ms, and six popular cars cost 656 ms. Walking it newest first took 8 to 18 ms for all six, so that fix comes first.
  - Nothing is computed or kept per catalogue model.
  - The cost is at most eight small pages a visit, whatever the catalogue's size.
  - Counts that would grow with the catalogue are capped, or wait for the server.
- **The server stays the truth.** Every tap still asks the server, and the wall is reconciled with its answer. The local answer is a head start, never a claim. The sentence's figure is never guessed.

## Not chosen

- **Reading the whole catalogue, or a model's whole list, into the browser.** It does not scale to millions of parts.
- **Keeping walls ready on the server per model.** It costs work for models no one is looking at, and goes stale.
- **Reading only on intent** (when a finger lands). It gains about a tenth of a second, not the frame.
