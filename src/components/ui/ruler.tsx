"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";

import { cx } from "@/lib/format";
import { durations } from "@/lib/motion";
import { createMovement, type Movement } from "@/lib/motion/movement";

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
 * When the row is wider than the screen it scrolls sideways, and the Ruler
 * keeps the chosen choice in view: centred when it fits, its start lined up
 * when it is wider than the row, and the needle always in view. Only the row
 * scrolls, never the page. On the first draw it is placed without movement;
 * on a change it slides with the shared spring, a cut with reduce motion on.
 * It is scrolled there at once and drawn sliding in, as the needle is, so the
 * page being busy (a wall changing under it) cannot make either stutter.
 * The row has room on every side for a choice's focus ring.
 *
 * `pace="swell"`: both move at a growing photo's pace instead of the spring
 * (`--t-swell`, `--ease-swell`), for a row whose choices change size (CarBand).
 *
 * The ticks and the needle are drawn for the eye only: the choices carry
 * their own state for a screen reader.
 *
 * `sweep`: with no choices, the needle runs along the ticks and back while
 * something is being read (Import), the ticks by it standing taller. Drawn
 * for the eye only: say what is happening in words beside it. With reduced
 * movement it stands still in the middle.
 *
 * `at`: with no choices, a gauge between two ends (an offer against the
 * asking price): the needle stands at that fraction of the way along, 0 the
 * start and 1 the end, and swings when it changes (a cut with reduce motion
 * on, and on the first draw). null draws the ticks with no needle. Drawn for
 * the eye only: say the two ends in words beside it.
 */
const CHOSEN = '[aria-pressed="true"], [aria-selected="true"], [aria-checked="true"], [aria-current]:not([aria-current="false"])';
/** How far from the row's edge the needle must stay, so it is seen. */
const NEEDLE_ROOM = 24;

/** Where the row should be scrolled to show the chosen choice. */
export function rulerScrollFor({
  start,
  width,
  view,
  scrollWidth,
  inset = 0,
}: {
  /** The chosen choice's left edge, measured from the start of the scrolled content. */
  start: number;
  width: number;
  /** The row's visible width. */
  view: number;
  scrollWidth: number;
  /** The row's own padding, kept clear before a lined-up start so its focus ring shows. */
  inset?: number;
}): number {
  const centre = start + width / 2;
  const wanted =
    width <= view
      ? centre - view / 2
      : // Wider than the row: line up its start, unless that leaves the needle out of view.
        Math.max(start - inset, centre - view + NEEDLE_ROOM);
  return Math.round(Math.min(Math.max(0, wanted), Math.max(0, scrollWidth - view)));
}

/**
 * Where the row should be scrolled so a focused choice shows whole, with the
 * row's padding clear for its ring: the least movement that does it, and its
 * start lined up when it is wider than the row.
 */
export function rulerScrollToShow({
  start,
  width,
  view,
  scrollWidth,
  inset = 0,
  scrollLeft,
}: {
  start: number;
  width: number;
  view: number;
  scrollWidth: number;
  inset?: number;
  scrollLeft: number;
}): number {
  let to = scrollLeft;
  if (start + width + inset > scrollLeft + view) to = start + width + inset - view;
  if (start - inset < to) to = start - inset;
  return Math.round(Math.min(Math.max(0, to), Math.max(0, scrollWidth - view)));
}

/**
 * How far a choice stands from the start of the Ruler's own box, once
 * everything is at rest: a choice still gliding to its place (CarBand) or
 * sliding in (Home's arrival) is measured where it will stand, so the needle
 * and the row set off for the right spot at once.
 */
function restingLeft(el: HTMLElement, box: HTMLElement): number {
  let left = 0;
  for (let at: HTMLElement | null = el; at && at !== box; at = at.offsetParent as HTMLElement | null) left += at.offsetLeft;
  return left;
}

export function Ruler({
  sweep = false,
  at,
  pace = "spring",
  className,
  children,
}: {
  /** The needle runs along the ticks and back: something is being read. */
  sweep?: boolean;
  /** A gauge: the needle at this fraction of the way along (0 to 1), or no
   *  needle when null. */
  at?: number | null;
  /** How the needle and the row move to a new choice: on the shared spring,
   *  or at a growing photo's pace (`swell`), so they land as one (CarBand). */
  pace?: "spring" | "swell";
  className?: string;
  children?: ReactNode;
}) {
  const inner = useRef<HTMLDivElement>(null);

  const gauge = at !== undefined;
  const gaugeRef = useRef<HTMLDivElement>(null);
  // A gauge swings only once it has stood somewhere: the first placing is a cut.
  useLayoutEffect(() => {
    if (!gauge) return;
    const frame = requestAnimationFrame(() => gaugeRef.current?.setAttribute("data-live", ""));
    return () => cancelAnimationFrame(frame);
  }, [gauge]);

  useLayoutEffect(() => {
    if (sweep || gauge) return;
    const box = inner.current;
    const row = box?.parentElement;
    if (!box || !row) return;
    let frame = 0;
    let slide: Movement | null = null;
    let shown: Element | null = null;

    // Which ends have more to scroll to: the row fades out there.
    const edges = () => {
      row.toggleAttribute("data-more-start", row.scrollLeft > 1);
      row.toggleAttribute("data-more-end", row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
    };
    const place = () => {
      edges();
      const chosen = box.querySelector<HTMLElement>(CHOSEN);
      if (!chosen) {
        box.removeAttribute("data-at");
        shown = null;
        return;
      }
      box.style.setProperty("--nx", `${Math.round(restingLeft(chosen, box) + chosen.offsetWidth / 2)}px`);
      box.setAttribute("data-at", "");

      // Keep the chosen one in view by scrolling the row alone: on the first
      // draw and when the choice changes, never when something only changes
      // size, so a choice someone has tabbed to stays where they took it.
      if (shown !== chosen) bringIntoView(chosen, box.hasAttribute("data-live"));
      shown = chosen;
      // Swing only once it has stood somewhere: the first placing is a cut.
      if (!box.hasAttribute("data-live")) frame = requestAnimationFrame(() => box.setAttribute("data-live", ""));
    };
    // Where a choice sits in the row's scrolled content, and the row's size.
    const measure = (el: HTMLElement) => {
      return {
        start: box.getBoundingClientRect().left - row.getBoundingClientRect().left + row.scrollLeft + restingLeft(el, box),
        width: el.offsetWidth,
        view: row.clientWidth,
        scrollWidth: row.scrollWidth,
        inset: parseFloat(getComputedStyle(row).paddingLeft) || 0,
      };
    };
    const bringIntoView = (chosen: HTMLElement, live: boolean) => {
      // Where the row is seen now, part way through the last slide or not.
      const seen = row.scrollLeft - (Number.parseFloat(getComputedStyle(box).translate) || 0);
      slide?.stop();
      row.scrollLeft = rulerScrollFor(measure(chosen));
      const by = row.scrollLeft - seen;
      if (!live || !by) return; // the first draw: no movement
      const swell = pace === "swell";
      const easing = getComputedStyle(document.documentElement).getPropertyValue(swell ? "--ease-swell" : "--ease-spring").trim() || "ease-out";
      slide = createMovement(); // reduce motion: a cut
      slide.play(box, [{ translate: `${by}px 0` }, { translate: "0 0" }], { duration: (swell ? durations.swell : durations.slide) * 1000, easing }, edges);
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
    resize.observe(row);
    // A browser leaves a choice that is partly in view where it is when it
    // takes focus, with its ring cut by the row's edge: bring it all in.
    const focused = (event: FocusEvent) => {
      // Keyboard focus only: a click is followed by the chosen one sliding into view.
      if (!(event.target instanceof HTMLElement) || event.target === row || !event.target.matches(":focus-visible")) return;
      slide?.stop();
      row.scrollLeft = rulerScrollToShow({
        ...measure(event.target),
        scrollLeft: row.scrollLeft,
      });
    };
    row.addEventListener("focusin", focused);
    row.addEventListener("scroll", edges, { passive: true });
    return () => {
      row.removeEventListener("scroll", edges);
      cancelAnimationFrame(frame);
      slide?.stop();
      watch.disconnect();
      resize.disconnect();
      row.removeEventListener("focusin", focused);
    };
  }, [sweep, gauge, pace]);

  if (gauge) {
    const placed = at == null || !Number.isFinite(at) ? null : Math.min(1, Math.max(0, at));
    return (
      <div className={cx("ruler ruler--gauge", className)} aria-hidden="true">
        <div
          ref={gaugeRef}
          className="ruler__in"
          {...(placed == null ? {} : { "data-at": "" })}
          style={placed == null ? undefined : ({ "--at": placed } as CSSProperties)}
        >
          <span className="ruler__ticks">
            <span className="ruler__needle" />
          </span>
        </div>
      </div>
    );
  }
  if (sweep) {
    return (
      <div className={cx("ruler ruler--sweep", className)} aria-hidden="true">
        <div className="ruler__in" data-at="">
          <span className="ruler__ticks">
            <span className="ruler__needle" />
          </span>
        </div>
      </div>
    );
  }
  if (children == null || children === false) return null;
  return (
    <div className={cx("ruler", pace === "swell" && "ruler--swell", className)}>
      <div ref={inner} className="ruler__in">
        {children}
        <span className="ruler__ticks" aria-hidden="true">
          <span className="ruler__needle" />
        </span>
      </div>
    </div>
  );
}
