import type { CSSProperties } from "react";

import { cx } from "@/lib/format";

export type ReadoutSize = "s" | "m" | "l" | "xl" | "2xl" | "3xl";

/** The fitted display sizes: the listing price (2xl, up to 78px) and an
 *  offer's amount (3xl, up to 148px). They take the width they sit in and
 *  shrink a long amount to fit it. */
const FITTED: ReadonlySet<ReadoutSize> = new Set(["2xl", "3xl"]);
/** From this many characters an amount takes the smaller fitted size. */
const LONG = 8;

type Common = {
  /** Statement's sizes: s 32 · m 32, then 40 · l 40, then 48 · xl 48, then 64 (one step up from 768px wide).
   *  2xl and 3xl are the fitted display sizes: a listing's price and an
   *  offer's amount, as large as the drawings and never wider than their place. */
  size?: ReadoutSize;
  /** Say the new figure when it changes (a live offer, a countdown). */
  announce?: boolean;
  /** Layout only. */
  className?: string;
};

/** A price, in cents, as stored. */
type Money = Common & { cents: number | null | undefined; value?: never; digits?: never; prefix?: never; suffix?: never };

/** A whole figure that is not money: "2" days, "30" days. */
type Whole = Common & {
  value: number | null | undefined;
  /** The least number of digits; the padding zeros are in the second tone ("02"). */
  digits?: number;
  /** A mark before the figure. */
  prefix?: string;
  /** A mark after the figure, in the second tone: "%" for a percentage. */
  suffix?: string;
  cents?: never;
};

export type ReadoutProps = Money | Whole;

/**
 * What a Readout says, or null when it cannot be said exactly.
 *
 * - `text` is what a screen reader hears and what is drawn, less the padding.
 * - `lead` is how many padding zeros are drawn before the number.
 *
 * Cents follow `formatPrice` (`src/lib/marketplace/taxonomy.ts`) to the
 * character: whole dollars without cents ("$130"), cents when they are not
 * zero ("$129.99"), a minus before the mark ("-$5"). `readout.test.tsx`
 * checks the two against each other. Nothing is ever rounded: a fraction of a
 * cent, a fraction of a whole figure, or a number too large to hold exactly
 * draws nothing.
 */
export function readoutText(props: ReadoutProps): { text: string; lead: number } | null {
  if ("cents" in props && props.cents !== undefined) {
    const { cents } = props;
    if (cents == null || !Number.isSafeInteger(cents)) return null;
    const exact = cents + 0; // -0 is 0
    const text = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: exact % 100 === 0 ? 0 : 2,
    }).format(exact / 100);
    return { text, lead: 0 };
  }
  const { value, digits = 1, prefix = "", suffix = "" } = props as Whole;
  if (value == null || !Number.isSafeInteger(value)) return null;
  const whole = value + 0;
  const size = String(Math.abs(whole)).length;
  return {
    text: `${whole < 0 ? "-" : ""}${prefix}${Math.abs(whole).toLocaleString("en-US")}${suffix}`,
    lead: Math.max(0, Math.floor(digits) - size),
  };
}

/**
 * Readout — DESIGN.md, "Signature pieces": a very large figure whose digits
 * roll. Kept for figures that are always there and never grow: a price, an
 * offer, "2 days", "30 days". Never a number of parts.
 *
 * Give a price as `cents` (as stored) and a whole figure as `value`. What it
 * draws is exactly what `readoutText` says, which a screen reader hears once
 * as one piece of text; a figure that cannot be drawn exactly draws nothing.
 * The marks before the figure ("-", "$") and padding zeros are in the second
 * tone.
 *
 * When the figure changes, each digit rolls to its new figure, units (or
 * cents) first, with 2.2's shared roll (`--t-roll`, `--ease-settle`,
 * `--t-roll-step`); with reduce motion on it is a cut. The first draw does
 * not roll. A digit keeps its column by its place from the decimal point, so
 * $130 to $129.99 rolls the dollars it changes and brings in the cents.
 */
export function Readout(props: ReadoutProps) {
  const { size = "xl", announce = false, className } = props;
  const said = readoutText(props);
  if (!said) return null;
  const { text, lead } = said;

  const first = text.search(/\d/);
  const marks = text.slice(0, first);
  // A mark after the figure ("%") is drawn in the second tone, as one before it is.
  const trail = "suffix" in props && props.suffix ? props.suffix : "";
  const number = text.slice(first, text.length - trail.length);
  const point = number.indexOf(".");
  const intPart = point < 0 ? number : number.slice(0, point);
  const intDigits = intPart.replace(/\D/g, "").length + lead;
  const fracDigits = point < 0 ? 0 : number.length - point - 1;
  const total = intDigits + fracDigits;

  const parts: { kind: "digit" | "sep"; char: string; key: string; tone?: boolean; order?: number }[] = [];
  let place = intDigits; // the integer digit's place from the decimal point, counting down
  let seen = 0; // digits drawn so far, left to right
  const digit = (char: string, key: string, tone = false) => {
    parts.push({ kind: "digit", char, key, tone, order: total - 1 - seen });
    seen += 1;
  };
  for (let i = 0; i < lead; i += 1) digit("0", `i${(place -= 1)}`, true);
  let frac = 0;
  let afterPoint = false;
  for (const char of number) {
    if (/\d/.test(char)) {
      if (afterPoint) digit(char, `f${(frac += 1)}`);
      else digit(char, `i${(place -= 1)}`);
    } else {
      if (char === ".") afterPoint = true;
      parts.push({ kind: "sep", char, key: char === "." ? "point" : `s${place}` });
    }
  }

  const fitted = FITTED.has(size);
  const figure = (
    <span className={cx("readout", `readout--${size}`, fitted && text.length >= LONG && "is-long", !fitted && className)}>
      <span className="sr-only" {...(announce ? { "aria-live": "polite" as const, "aria-atomic": true } : {})}>
        {text}
      </span>
      <span className="readout__fig" aria-hidden="true">
        {marks ? <span className="readout__mark">{marks}</span> : null}
        {parts.map((part) =>
          part.kind === "sep" ? (
            <span key={part.key} className="readout__sep">
              {part.char}
            </span>
          ) : (
            <span
              key={part.key}
              className={cx("readout__d", part.tone && "is-lead")}
              style={{ "--d": Number(part.char), "--i": part.order } as CSSProperties}
            >
              <span className="readout__strip">
                {"0123456789".split("").map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          ),
        )}
        {trail ? <span className="readout__mark">{trail}</span> : null}
      </span>
    </span>
  );
  // A fitted size measures itself against its box (cqi), as wide as its place.
  return fitted ? <span className={cx("readout-box", className)}>{figure}</span> : figure;
}
