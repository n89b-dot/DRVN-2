import { cx } from "@/lib/format";

/**
 * The wordmark (DESIGN.md "Colour"; PRD F-2): the name alone, DRVN, with a
 * small round red dot after it. The one way the name is drawn wherever it
 * appears: the side menu, the top bar, the phone menu, the sign-in page and
 * the docs. It is text, so it takes the size of where it sits; the dot is a
 * mark, not a full stop, and a screen reader hears only "DRVN".
 */
export function Wordmark({ className }: { className?: string }) {
  return <span className={cx("wordmark", className)}>DRVN</span>;
}
