"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * Ruler — DESIGN.md, "Signature pieces": a row of ticks with the red needle,
 * under a row of choices, marking the chosen one. Wrap the row in it:
 *
 *   <Ruler><FilterButton pressed>All parts</FilterButton>…</Ruler>
 *
 * The needle stands under the centre of whichever choice inside is chosen
 * (`aria-pressed`, `aria-selected`, `aria-checked` or `aria-current`), and
 * the ticks beside it stand taller. When the choice changes the needle
 * swings to it on 2.2's spring (`--t-slide`, `--ease-spring`); with reduce
 * motion on it is a cut. The first placing does not swing. With nothing
 * chosen there is no needle; with no choices it draws nothing.
 *
 * The ticks and the needle are drawn for the eye only: the choices carry
 * their own state for a screen reader. When the row is wider than the
 * screen, the ruler scrolls sideways with it.
 */
const CHOSEN = '[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current]:not([aria-current="false"])';

export function Ruler({ className, children }: { className?: string; children?: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = inner.current;
    if (!box) return;
    const outer = box.parentElement;
    let frame = 0;
    const place = () => {
      const chosen = box.querySelector<HTMLElement>(CHOSEN);
      if (!chosen) {
        box.removeAttribute("data-at");
        return;
      }
      const a = box.getBoundingClientRect();
      const b = chosen.getBoundingClientRect();
      box.style.setProperty("--nx", `${Math.round(b.left - a.left + b.width / 2)}px`);
      box.setAttribute("data-at", "");
      // Swing only once it has stood somewhere: the first placing is a cut.
      if (!box.hasAttribute("data-live")) frame = requestAnimationFrame(() => box.setAttribute("data-live", ""));
    };
    place();
    const watch = new MutationObserver(place);
    watch.observe(box, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-pressed", "aria-selected", "aria-checked", "aria-current", "hidden"],
    });
    const resize = new ResizeObserver(place);
    resize.observe(box);
    if (outer) resize.observe(outer);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      resize.disconnect();
    };
  }, []);

  if (children == null || children === false) return null;
  return (
    <div className={cx("ruler", className)}>
      <div ref={inner} className="ruler__in">
        {children}
        <span className="ruler__ticks" aria-hidden="true">
          <span className="ruler__needle" />
        </span>
      </div>
    </div>
  );
}
