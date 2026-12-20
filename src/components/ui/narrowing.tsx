"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { distances } from "@/lib/motion";

import { measure, playNarrow, sameListElsewhere, takeAsked, useNarrowAsk } from "./narrow";

/** The items of a list of rows: what stands in a list, a RowList or an OfferList. */
function rowsIn(root: HTMLElement): HTMLElement[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>(":is(ul, ol, .rowlist) > *"));
  // A row's own inner list is not more rows.
  return all.filter((item) => !all.some((other) => other !== item && other.contains(item)));
}

/**
 * Narrowing — DESIGN.md, Movement, "Narrow", for lists of rows: wrap the
 * part of a page a row of filters narrows (a RowList, an OfferList, a day's
 * notices). When the page asks for other filters (a link or a GET form to
 * this same page with another query), the list dims while it loads; when the
 * new list is in, rows that went leave first, rows that stayed glide to
 * their new places, and new rows rise after them, 12px. A new page of the
 * same list (only `page` changed), a Back, a refresh or a link elsewhere
 * draws it still.
 *
 * A row is known by its `data-key` or else by where its first link goes, so
 * the rows need nothing of their own. Around a PartGrid, `cards`: new
 * cards rise 24px, as on the Marketplace (whose PartGrid `narrows` itself).
 *
 *   <Narrowing keep="orders"><RowList>{rows}</RowList></Narrowing>
 */
export function Narrowing({
  keep,
  cards = false,
  className,
  children,
}: {
  /** The list's name: the next list of this name moves from this one's rows. */
  keep: string;
  /** Part cards rather than rows: new ones rise further. */
  cards?: boolean;
  /** Layout only: margins. */
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // The new list came in: the dim goes, and the rows move.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const before = takeAsked(keep);
    root.removeAttribute("data-waiting");
    if (!before) return;
    const rows = rowsIn(root);
    const list = rows[0]?.parentElement ?? root;
    playNarrow(rows, before, { ghostIn: list, rise: cards ? distances.xlarge : distances.medium });
  }, [keep, cards, children]);

  useNarrowAsk({
    keep,
    narrows: sameListElsewhere,
    snapshot: () => (ref.current ? measure(rowsIn(ref.current), true) : null),
    wait: (on) => ref.current?.toggleAttribute("data-waiting", on),
  });

  return (
    <div ref={ref} className={className ? `narrowing ${className}` : "narrowing"}>
      {children}
    </div>
  );
}
