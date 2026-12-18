"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { measure, playNarrow, takeAsked, useNarrowAsk } from "./narrow";

/**
 * A list narrowed by its page's search and filters (DESIGN.md, Movement,
 * "Narrow"): the list dims while the new one loads; parts that go leave
 * first, parts that stay glide to their new places, new ones rise after
 * them. The Marketplace's results. Rows use `Narrowing`; both move by
 * `./narrow`.
 *
 * A search or a filter asked for on the page (a form sent, or a link to
 * `within` at another address) dims the list and notes where its tiles
 * stand. The next list of the same `keep` name, whether this one drawn again
 * or a new one after the page's loading state, moves from those places, and
 * the dim goes as soon as any list comes in, the same parts or not. A Back,
 * a fresh visit or a link elsewhere draws it still. With reduce motion on
 * the list changes as a plain cut.
 */
export function NarrowingGrid({
  keep,
  within,
  className,
  label,
  items,
}: {
  keep: string;
  /** The path the page's narrowing links and forms go to ("/marketplace"). */
  within: string;
  className: string;
  label: string;
  items: Array<{ key: string; content: ReactNode }>;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const tiles = () => Array.from(listRef.current?.children ?? []) as HTMLElement[];

  // A list came in (new props from the server, even the same parts in the
  // same order): the dim goes, and the parts move from where the asked-for
  // change left them.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const before = takeAsked(keep);
    list.removeAttribute("data-waiting");
    if (before) playNarrow(Array.from(list.children) as HTMLElement[], before, { ghostIn: list });
  }, [keep, items]);

  useNarrowAsk({
    keep,
    narrows: (to) => to.pathname === within || to.pathname.startsWith(`${within}/`),
    snapshot: () => (listRef.current ? measure(tiles(), true) : null),
    wait: (on) => listRef.current?.toggleAttribute("data-waiting", on),
  });

  return (
    <ul ref={listRef} className={className} aria-label={label}>
      {items.map((item) => (
        <li key={item.key} className="partgrid__item" data-key={item.key}>
          {item.content}
        </li>
      ))}
    </ul>
  );
}
