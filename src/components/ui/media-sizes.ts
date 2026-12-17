// A plain module, not a client one, so a part drawn on the server can name
// its sizes too.

/** Documented `sizes` presets, matched to how this component is actually used
 *  around the app — a full-bleed hero, a card in a 2-4 col grid, a small
 *  fixed-size thumbnail, or a fixed-size avatar/monogram-scale crop. Callers
 *  can still pass any raw `sizes` string; these just name the common cases so
 *  a caller isn't guessing at a viewport-width formula. */
export const MEDIA_SIZES = {
  /** Page hero. Heroes sit inside `.wrap` (max 1200px less the 40px
   *  gutters), so past that width they never render wider than 1120px —
   *  a bare `100vw` made 2× desktops fetch the 3840px variant, the slowest
   *  encode the optimizer does. */
  hero: "(min-width: 1200px) 1120px, 100vw",
  /** Large in-column feature image (e.g. a PDP gallery hero at desktop). */
  feature: "(min-width: 981px) 60vw, 100vw",
  /** Garage/Home vehicle presentation — a leading section image, larger than
   *  a card but never a hero. */
  vehicle: "(min-width: 981px) 420px, (min-width: 640px) 50vw, 100vw",
  /** A card in a 2–4 column grid. */
  card: "(min-width: 768px) 33vw, 50vw",
  /** Compact row media in a ledger/list line (~56–90px box). */
  row: "96px",
  /** Small fixed-size thumbnail (~84–120px box). */
  thumb: "120px",
  /** Monogram-scale crop. */
  avatar: "88px",
} as const;
