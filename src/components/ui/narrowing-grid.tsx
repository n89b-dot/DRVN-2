"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

import { glideFrom, where, type Spot } from "./column-wall";

/**
 * A list narrowed by its page's search and filters (DESIGN.md, "Movement":
 * the list dims while the new one loads; parts that stay glide to their new
 * places, new ones rise after them). The Marketplace's results.
 *
 * A search or a filter asked for on the page (a form sent, or a link to
 * `within`) dims the list and notes where its tiles stand. The next list of
 * the same `keep` name, whether this one drawn again or a new one after the
 * page's loading state, glides from those places. A Back, a fresh visit or a
 * link elsewhere draws it still. With reduce motion on there is no glide.
 */
const asked = new Map<string, { spots: Map<string, Spot>; at: number }>();
/** A change that has not come in this long (a failed load) is let go. */
const WAIT_MOST = 10_000;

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
  const keys = items.map((item) => item.key).join(" ");

  // The new list is drawn: glide from where the asked-for change left it.
  useLayoutEffect(() => {
    const list = listRef.current;
    const before = asked.get(keep);
    if (!list || !before) return;
    asked.delete(keep);
    list.removeAttribute("data-waiting");
    if (Date.now() - before.at < WAIT_MOST) glideFrom(list, before.spots);
  }, [keep, keys]);

  // A search or a filter asked for on this page.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      const list = listRef.current;
      if (!list) return;
      asked.set(keep, { spots: where(list), at: Date.now() });
      list.setAttribute("data-waiting", "");
      // A change that never comes (a failed load) leaves the list as it was.
      clearTimeout(timer);
      timer = setTimeout(() => {
        asked.delete(keep);
        listRef.current?.removeAttribute("data-waiting");
      }, WAIT_MOST);
    };
    const narrows = (url: string) => {
      const to = new URL(url, window.location.href);
      return to.origin === window.location.origin && (to.pathname === within || to.pathname.startsWith(`${within}/`));
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (link && !link.target && narrows(link.href)) ask();
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (!event.defaultPrevented && form.method.toLowerCase() === "get" && narrows(form.action)) ask();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
    };
  }, [keep, within]);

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
