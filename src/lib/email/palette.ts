/**
 * Tuner's colours for email (7.3d), written in as values: mail apps don't
 * read CSS variables, so the template can't use the tokens themselves. Each
 * is the token of the same name in src/app/styles/00-tokens-base.css, light
 * from `:root` and dark from `[data-theme="dark"]`; palette.test.ts fails
 * when one drifts from its token.
 */
export type MailPalette = {
  /** The page around the block (`--canvas-2`). */
  "canvas-2": string;
  /** The space a photo loads into (`--canvas-3`). */
  "canvas-3": string;
  /** The block (`--raised`). */
  raised: string;
  ink: string;
  "ink-2": string;
  "ink-3": string;
  /** The second tone of a statement: 24px and up only. */
  tone: string;
  /** Words on the black button. */
  "on-ink": string;
  hair: string;
  /** The wordmark's dot. */
  signal: string;
};

export const MAIL_LIGHT: MailPalette = {
  "canvas-2": "#e0e0dd",
  "canvas-3": "#d2d2cf",
  raised: "#f8f8f7",
  ink: "#0b0b0b",
  "ink-2": "#3e3e3c",
  "ink-3": "#636361",
  tone: "#858582",
  "on-ink": "#f8f8f7",
  hair: "rgba(11, 11, 11, 0.1)",
  signal: "#ee3124",
};

export const MAIL_DARK: MailPalette = {
  "canvas-2": "#191919",
  "canvas-3": "#262625",
  raised: "#131313",
  ink: "#f3f3f1",
  "ink-2": "#bdbdba",
  "ink-3": "#949491",
  tone: "#767673",
  "on-ink": "#0a0a0a",
  hair: "rgba(243, 243, 241, 0.12)",
  signal: "#ff4a3d",
};

/** Inter Tight where the reader has it, the system's own sans behind it. No font is fetched: a mail app that loads one tells the sender the email was opened. */
export const MAIL_FONT = "'Inter Tight', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
