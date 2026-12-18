# Decision: movement across the whole app, with no reduce-motion setting

**Status: decided 18 December 2026 (Neil).** The patterns are described in
[`../../DESIGN.md`](../../DESIGN.md), "Movement". The proposal they were
ruled on is the movement-site proposal (December 2026), kept as a private
artifact and in `.claude/tuner-build/movement-site/`.

Neil read the proposal and said to go with its recommendations and build
them. In the same message he ruled that the app has no reduce-motion
setting, and that the code which had one is removed as bloat.

## Rulings of 18 December 2026

| Subject | Ruling |
|---|---|
| Reduce motion | The app does not follow the device's "reduce motion" setting. Every movement runs for everyone. The stylesheet cuts, MotionPolicy, `useReducedMotion` and the checks for them are removed. |
| The patterns | Home's nine (Give, Choose, Unfold, Appear beside, Say, Swing, Narrow, Arrive, Close) are used on every page, plus three: Roll, Tick and Send. |
| Arrive | On every forward visit to a page from another section: the first screen only, at most six steps, never on Back, a refresh, a tab or a filter. The staff console, sign-in and the legal pages do not arrive. A part opened by its photo does not either: the photo is the arrival. |
| Scroll reveal | Gone. Nothing below the first screen waits to be scrolled to. |
| Money | A price never rolls up from zero when a page opens. A figure rolls only when it changes in front of the person. |
| Tick | Where the thing pressed stays on screen, it answers in place ("Saved" with a tick) instead of a toast. A toast stays for news about something that is not on screen. |
| Close | Home's end only, for now. The end of Marketplace's results does not close. |
| Staff console | Press, choose, narrow, status words and ticks. No arrivals, no close, no dealt pills. |
| Car photos | Shown as they are. They do not "develop" or fade in from grey. |

## What this gives up

People with vestibular disorders, migraine or motion sensitivity turn on
"reduce motion" so pages stop sliding and growing. They now get the same
movement as everyone. The movement is kept short (nothing anyone waits on
runs longer than about 700ms) and small (rises of 8 to 24px, no parallax,
no zoom of the whole page), which is what makes it bearable. If a member asks for less movement, this record
is where to start.
