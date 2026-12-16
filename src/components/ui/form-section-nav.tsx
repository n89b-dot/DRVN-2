"use client";

import { useEffect, useState } from "react";

import { cx } from "@/lib/format";
import { Ruler } from "./ruler";

export type FormSectionNavItem = {
  /** The FormSection's `id`. */
  id: string;
  label: string;
  /** This part of the form is filled in: its name turns black, and says so. */
  done: boolean;
};

/** Of the sections' tops, the last one above the reading line is the one on screen. */
export function sectionInView(tops: number[], line: number, atEnd: boolean): number {
  if (!tops.length) return -1;
  if (atEnd) return tops.length - 1;
  let at = 0;
  tops.forEach((top, index) => {
    if (top < line) at = index;
  });
  return at;
}

/**
 * A long form's sections as a band under the top bar: each section's name
 * is a link to it, and a Ruler's needle stands under the one on screen
 * (`aria-current`). A name turns black once its section is done, and its
 * link says so in words ("Photos, done"), so colour is not the only sign.
 *
 * It sticks under the top bar; on a short screen (a phone on its side, or
 * with the keyboard up) it scrolls with the page instead. On a phone it
 * scrolls sideways and keeps the current name in view (the Ruler does).
 *
 * Which section is on screen is watched here, on scroll only, from the
 * sections' own places; what counts as done is the form's to say.
 */
export function FormSectionNav({
  sections,
  label = "Sections",
  className,
}: {
  sections: FormSectionNavItem[];
  /** The band's name for a screen reader. */
  label?: string;
  /** Layout only. */
  className?: string;
}) {
  const ids = sections.map((section) => section.id).join(" ");
  const [current, setCurrent] = useState<string | null>(sections[0]?.id ?? null);

  useEffect(() => {
    const list = ids.split(" ");
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const found = list.map((id) => document.getElementById(id));
        const tops = found.map((el) => (el ? el.getBoundingClientRect().top : Number.POSITIVE_INFINITY));
        const root = document.documentElement;
        const atEnd = window.scrollY > 0 && window.scrollY + window.innerHeight >= root.scrollHeight - 2;
        const at = sectionInView(tops, window.innerHeight * 0.4, atEnd);
        if (at >= 0) setCurrent(list[at]);
      });
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [ids]);

  if (!sections.length) return null;
  return (
    <nav aria-label={label} className={cx("secnav", className)}>
      <Ruler>
        <span className="secnav__row">
          {sections.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="secnav__link"
              data-done={section.done ? "" : undefined}
              aria-current={section.id === current ? "location" : undefined}
            >
              {section.label}
              {section.done && <span className="sr-only">, done</span>}
            </a>
          ))}
        </span>
      </Ruler>
    </nav>
  );
}
