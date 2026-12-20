import { Icon } from "@/components/ui/icons";
import { cx } from "@/lib/format";

/**
 * The one line that says why a part is shown for a car (PRD FT-1, FT-2), as
 * `fitLine` in `src/lib/marketplace/fitment.ts` words it. "Fits your …",
 * the one line the seller's own listing backs, is in black with a tick; the
 * others ("Same model as yours, check it fits") are grey. With no line it
 * draws nothing: no claim is made from nothing.
 *
 * The part card's line and the part page's line are this one piece, so the
 * words and the look are the same wherever fit is said.
 *
 * `more` adds a grey second fact after a dot, on the same line: where the
 * page has named the car, "Fits · Off a 2003 BMW M3".
 *
 * `held`: a line that may no longer be true and is being read again (Home,
 * after a Back). Its room is kept, so nothing below it moves, but it is not
 * seen and not read out: nothing is said about fit until it is read again.
 */
export function FitLine({
  fit,
  more,
  held = false,
  className,
}: {
  /** What `fitLine` returned, or a why-line ("You follow …") as `{ text }`. */
  fit: { text: string; stated?: boolean } | null | undefined;
  /** A grey fact after the line, after a dot ("Off a 2003 BMW M3"). */
  more?: string | null;
  /** Kept for its room only: not seen, not read out. */
  held?: boolean;
  /** Layout only. */
  className?: string;
}) {
  if (!fit?.text) return null;
  return (
    <p className={cx("fitline", fit.stated && "is-stated", held && "is-held", className)} aria-hidden={held || undefined}>
      {fit.stated ? <Icon name="check" className="fitline__tick" /> : null}
      <span>
        {fit.text}
        {more ? <span className="fitline__more"> · {more}</span> : null}
      </span>
    </p>
  );
}
