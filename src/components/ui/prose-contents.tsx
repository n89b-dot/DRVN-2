"use client";

import { useEffect, useState, type MouseEvent } from "react";

import { cx } from "@/lib/format";

export type ContentsItem = { id: string; label: string };

/** How far under the window's top a heading counts as being read: the top bar and a little air. */
const READING_LINE = 120;

/**
 * Prose's contents list (only Prose draws it). A wide screen gets the list
 * beside the text, held in view, the section being read as a black pill; a
 * phone gets it folded at the top of the text. Each is hidden from the other
 * size by the stylesheet, so a reader meets one list.
 */
export function ProseContents({ items }: { items: ContentsItem[] }) {
  const [current, setCurrent] = useState(items[0]?.id ?? "");

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      let reading = items[0]?.id ?? "";
      for (const item of items) {
        const heading = document.getElementById(item.id);
        if (heading && heading.getBoundingClientRect().top <= READING_LINE) reading = item.id;
      }
      setCurrent(reading);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [items]);

  const links = (onPick?: (event: MouseEvent<HTMLAnchorElement>) => void) =>
    items.map((item) => (
      <li key={item.id}>
        <a
          href={`#${item.id}`}
          className={cx("toc__link", item.id === current && "is-on")}
          aria-current={item.id === current ? "location" : undefined}
          onClick={onPick}
        >
          {item.label}
        </a>
      </li>
    ));

  return (
    <>
      <nav className="toc toc--side" aria-label="Contents">
        <p className="toc__label">Contents</p>
        <ul className="toc__list">{links()}</ul>
      </nav>
      <details className="toc toc--fold">
        <summary className="toc__summary">
          <span>Contents</span>
          <span className="toc__count">
            {items.length} {items.length === 1 ? "section" : "sections"}
          </span>
        </summary>
        <ul className="toc__list">{links((event) => event.currentTarget.closest("details")?.removeAttribute("open"))}</ul>
      </details>
    </>
  );
}
