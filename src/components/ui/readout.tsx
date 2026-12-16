import type { CSSProperties } from "react";

import { cx } from "@/lib/format";

/**
 * Readout — DESIGN.md, "Signature pieces": a very large figure whose digits
 * roll. Kept for figures that are always there and never grow: a price, an
 * offer, "2 days", "30 days". Never a number of parts.
 *
 * - `value` is a whole number; `null` draws nothing.
 * - `digits` pads the figure with leading zeros in the second tone, so 2
 *   with `digits={2}` reads "02".
 * - `prefix` is a mark before it, such as "$", in the second tone.
 *
 * When `value` changes, each digit rolls to its new figure, units first,
 * with 2.2's shared roll (`--t-roll`, `--ease-settle`, `--t-roll-step`);
 * with reduce motion on it is a cut. The first draw does not roll.
 *
 * A screen reader hears the figure once, as one piece of text ("$1,250"),
 * never the strips of digits. `announce` makes it say the new figure when
 * it changes, once.
 */
export function Readout({
  value,
  digits = 1,
  prefix,
  announce = false,
  className,
}: {
  value: number | null | undefined;
  /** The least number of digits; the padding zeros are in the second tone. */
  digits?: number;
  /** A mark before the figure, such as "$". */
  prefix?: string;
  /** Say the new figure when it changes (a live offer, a countdown). */
  announce?: boolean;
  /** Layout only. */
  className?: string;
}) {
  if (value == null || !Number.isFinite(value)) return null;
  const n = Math.max(0, Math.round(value));
  const grouped = n.toLocaleString("en-US");
  const raw = String(n);
  const pad = Math.max(0, digits - raw.length);
  // The figure as drawn: padding zeros, then the grouped number.
  const chars = [...Array(pad).fill("0"), ...grouped];
  const total = chars.filter((c) => /\d/.test(c)).length;
  let place = total; // digits counted from the right, so a column keeps its key as the figure grows

  return (
    <span className={cx("readout", className)}>
      <span className="sr-only" {...(announce ? { "aria-live": "polite" as const, "aria-atomic": true } : {})}>
        {`${prefix ?? ""}${grouped}`}
      </span>
      <span className="readout__fig" aria-hidden="true">
        {prefix ? <span className="readout__mark">{prefix}</span> : null}
        {chars.map((c, i) => {
          if (!/\d/.test(c)) {
            return (
              <span key={`s${place}`} className="readout__sep">
                {c}
              </span>
            );
          }
          place -= 1;
          const col = { "--d": Number(c), "--i": place } as CSSProperties;
          return (
            <span key={`d${place}`} className={cx("readout__d", i < pad && "is-lead")} style={col}>
              <span className="readout__strip">
                {"0123456789".split("").map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
