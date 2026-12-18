"use client";

import { useState, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * Said — DESIGN.md, Movement, "Say": words that change in place, once, when
 * the answer is in. The new words fade up from 8px below (`--t-say`) as the
 * old fade out over them, sooner (`--t-say-leave`), each with its own life,
 * so the old leaving never cuts the new arriving short. Both stand in one
 * place, so neither moves the words around them.
 *
 * `words` says when they have changed: the text the children say. The first
 * draw is still, and so is a page that opens with other words: only a change
 * in front of the person is said. The old copy is hidden from screen readers,
 * so the new words are heard once.
 *
 *   <StatusChip status={order.status} />  // says a changed status word
 *   <Said words={heading}>{heading}</Said>
 */
export function Said({
  words,
  block = false,
  className,
  children,
}: {
  /** The text the children say; a change of it is said. */
  words: string;
  /** A line of its own (a heading's words) rather than words in a line. */
  block?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [was, setWas] = useState({ words, children });
  const [leaving, setLeaving] = useState<{ words: string; children: ReactNode } | null>(null);
  const [arriving, setArriving] = useState(false);
  // Derived from the change, during render, so both copies draw at once.
  if (was.words !== words) {
    setLeaving({ words: was.words, children: was.children });
    setWas({ words, children });
    setArriving(true);
  }
  return (
    <span className={cx("said", block && "said--block", className)}>
      <span
        key={words}
        className={cx("said__now", arriving && "is-arriving")}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget && event.animationName === "said-arrive") setArriving(false);
        }}
      >
        {children}
      </span>
      {leaving && (
        <span
          key={`was:${leaving.words}`}
          className="said__was"
          aria-hidden="true"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && event.animationName === "said-leave") setLeaving(null);
          }}
        >
          {leaving.children}
        </span>
      )}
    </span>
  );
}
