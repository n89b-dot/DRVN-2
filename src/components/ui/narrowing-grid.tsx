"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

import { glideFrom, where, type Spot } from "./column-wall";

/**
 * A list narrowed by its page's search and filters (DESIGN.md, "Movement":
 * the list dims while the new one loads; parts that stay glide to their new
 * places, new ones rise after them). The Marketplace's results.
 *
 * A search or a filter asked for on the page (a form sent, or a link to
 * `within` at another address) dims the list and notes where its tiles
 * stand. The next list of the same `keep` name, whether this one drawn again
 * or a new one after the page's loading state, glides from those places, and
 * the dim goes as soon as any list comes in, the same parts or not. A Back,
 * a fresh visit or a link elsewhere draws it still. With reduce motion on
 * there is no glide.
 *
 * It listens in the capture phase: Next's links and forms call
 * preventDefault in React's own listener, which runs before any listener on
 * the document in the bubble phase.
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

  // A list came in (new props from the server, even the same parts in the
  // same order): the dim goes, and the parts glide from where the asked-for
  // change left them.
  useLayoutEffect(() => {
    const list = listRef.current;
    const before = asked.get(keep);
    if (!list || !before) return;
    asked.delete(keep);
    list.removeAttribute("data-waiting");
    if (Date.now() - before.at < WAIT_MOST) glideFrom(list, before.spots);
  }, [keep, items]);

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
    const letGo = () => {
      clearTimeout(timer);
      asked.delete(keep);
      listRef.current?.removeAttribute("data-waiting");
    };
    const narrows = (to: URL) =>
      to.origin === window.location.origin && (to.pathname === within || to.pathname.startsWith(`${within}/`));
    // Where the page already is: nothing will be drawn again, so nothing dims.
    const here = (to: URL) => to.pathname === window.location.pathname && to.search === window.location.search;
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== "_self")) return;
      const to = new URL(link.href, window.location.href);
      if (narrows(to) && !here(to)) ask();
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (form.method.toLowerCase() !== "get") return;
      // Where it goes: its address with its fields as the query, as a GET
      // form sends them.
      const to = new URL(form.action, window.location.href);
      const fields = new FormData(form, event.submitter);
      to.search = new URLSearchParams(
        [...fields].flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : []))
      ).toString();
      if (narrows(to) && !here(to)) ask();
    };
    // After the page's own handlers: a form that refused to send (it marked a
    // field invalid, as the price range does) brings nothing, so let go.
    const onSent = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (asked.has(keep) && form.matches(":invalid")) letGo();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("submit", onSent);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("submit", onSent);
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
