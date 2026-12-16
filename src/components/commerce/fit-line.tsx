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
 */
export function FitLine({
  fit,
  className,
}: {
  /** What `fitLine` returned, or a why-line ("You follow …") as `{ text }`. */
  fit: { text: string; stated?: boolean } | null | undefined;
  /** Layout only. */
  className?: string;
}) {
  if (!fit?.text) return null;
  return (
    <p className={cx("fitline", fit.stated && "is-stated", className)}>
      {fit.stated ? <Icon name="check" className="fitline__tick" /> : null}
      <span>{fit.text}</span>
    </p>
  );
}
