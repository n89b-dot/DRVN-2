# Decision: movement across the whole app

**Status: decided 18 December 2026.** The patterns are described in
[`../../DESIGN.md`](../../DESIGN.md), "Movement". The proposal they were
ruled on is the movement-site proposal (December 2026), kept as a private
artifact.

The proposal's recommendations were accepted and built. The app keeps
following the device's own "reduce motion" setting: the switch that was
ruled out was the one on the proposal's demo page, not the device's.

## Rulings of 18 December 2026

| Subject | Ruling |
|---|---|
| Reduce motion | The app follows the device's "reduce motion" setting, and has no setting of its own. With it on, every pattern below is a plain cut: CSS movement by the one rule in `10-unlayered-motion.css`, Motion's by MotionPolicy, and movement drawn with `element.animate` (Narrow, Arrive) by asking `lessMovement()` first. |
| The patterns | Home's nine (Give, Choose, Unfold, Appear beside, Say, Swing, Narrow, Arrive, Close) are used on every page, plus three: Roll, Tick and Send. |
| Arrive | On every forward visit to a page from another section: the first screen only, at most six steps, never on Back, a refresh, a tab or a filter. The staff console, sign-in and the legal pages do not arrive. A part opened by its photo does not either: the photo is the arrival. |
| Scroll reveal | Gone. Nothing below the first screen waits to be scrolled to. |
| Money | A price never rolls up from zero when a page opens. A figure rolls only when it changes in front of the person. |
| Tick | Where the thing pressed stays on screen, it answers in place ("Saved" with a tick) instead of a toast. A toast stays for news about something that is not on screen. |
| Close | Home's end only, for now. The end of Marketplace's results does not close. |
| Staff console | Press, choose, narrow, status words and ticks. No arrivals, no close, no dealt pills. |
| Car photos | Shown as they are. They do not "develop" or fade in from grey. |
