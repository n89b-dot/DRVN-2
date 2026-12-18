import { createElement, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * Lead — DESIGN.md, "Type": a few sentences a page leads with after its
 * statement, a size above body text (18px on a phone, 20 from 768px, weight
 * 500). The words in `<strong>` are black and the rest dark grey; with
 * `firstSentence`, a string's first sentence is black and the rest grey, as
 * the owner's words about their car are drawn.
 *
 *   <Lead firstSentence>{car.about}</Lead>
 *
 * Line breaks the member typed are kept. With nothing to say it draws
 * nothing.
 */
export function Lead({
  as = "p",
  firstSentence = false,
  className,
  children,
}: {
  as?: "p" | "div";
  /** A string's first sentence in black, the rest grey. */
  firstSentence?: boolean;
  /** Layout only: margins, width. */
  className?: string;
  children?: ReactNode;
}) {
  if (children == null || children === false || children === "") return null;
  const body = firstSentence && typeof children === "string" ? splitFirstSentence(children) : children;
  return createElement(as, { className: cx("lead", className) }, body);
}

/** The first sentence (up to its full stop, question or exclamation mark,
 *  or the end of its line) in `<strong>`, the rest after it. */
function splitFirstSentence(text: string): ReactNode {
  const match = /^([\s\S]*?[.!?](?=\s|$)|[^\n]*)([\s\S]*)$/.exec(text.trim());
  if (!match || !match[2].trim()) return <strong>{text.trim()}</strong>;
  return (
    <>
      <strong>{match[1]}</strong>
      {match[2]}
    </>
  );
}
