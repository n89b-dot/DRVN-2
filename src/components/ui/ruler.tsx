"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

import { cx } from "@/lib/format";
import { durations } from "@/lib/motion";
import { lessMovement } from "@/lib/motion/less-movement";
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
 *
 * `at` with `onSlide`: the gauge says how far along a row of cards is
 * scrolled, and is a slider for it (SlidingRow, which does the scrolling).
 * Press or slide on the ticks and `onSlide` says how far along the finger is,
 * then null when it lets go. The needle then stands exactly where the row is,
 * with no swing of its own.
 *
 * `slide`: the ticks are a slider too. Press anywhere on them and the needle
 * comes to the finger, the ticks rise in a wave round it, and the row moves
 * so the whole of it can be reached in one stroke: the needle at one end of
 * the screen is the first choice, at the other the last. `onOver` says which
 * choice it is passing, `onEnd` which it was let go on (null: given up). A
 * press without a slide is the choice above it. Up and down still scrolls
 * the page.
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
 * everything is at rest: a choice still sliding in (Home's arrival) is measured where it will stand, so the needle
 * and the row set off for the right spot at once.
 */
function restingLeft(el: HTMLElement, box: HTMLElement): number {
  let left = 0;
  for (let at: HTMLElement | null = el; at && at !== box; at = at.offsetParent as HTMLElement | null) left += at.offsetLeft;
  return left;
}

/** A choice as the slider sees it: its edges and middle in the row's scrolled content. */
type Stop = { el: HTMLElement; left: number; right: number; mid: number };

/**
 * Where a finger at `x` (from the row's left edge) puts a slid Ruler: the
 * needle under it, and the row scrolled as far along as the finger is, so one
 * stroke across the screen passes every choice. `first` and `last` are the
 * end choices' middles in the scrolled content; `max` is how far it scrolls.
 */
export function rulerSlideAt({ x, first, last, max }: { x: number; first: number; last: number; max: number }): { scroll: number; needle: number } {
  const end = last - max; // where the last choice's middle stands, scrolled to the end
  const along = Math.min(1, Math.max(0, (x - first) / Math.max(1, end - first)));
  return { scroll: max * along, needle: first + (end - first) * along };
}

export function Ruler({
  sweep = false,
  at,
  onSlide,
  slide: slider,
  className,
  children,
}: {
  /** The needle runs along the ticks and back: something is being read. */
  sweep?: boolean;
  /** A gauge: the needle at this fraction of the way along (0 to 1), or no
   *  needle when null. */
  at?: number | null;
  /** With `at`: how far along the ticks they are pressed or slid (0 to 1),
   *  then null when let go. */
  onSlide?: (along: number | null) => void;
  /** The ticks can be slid along: which choice is being passed, and which one it ended on. */
  slide?: { onOver: (choice: HTMLElement) => void; onEnd: (choice: HTMLElement | null) => void };
  className?: string;
  children?: ReactNode;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLSpanElement>(null);
  const told = useRef(slider);
  useLayoutEffect(() => {
    told.current = slider;
  });

  const gauge = at !== undefined;
  const slid = onSlide !== undefined;
  const gaugeRef = useRef<HTMLDivElement>(null);
  const [finger, setFinger] = useState<number | null>(null);
  // A gauge swings only once it has stood somewhere: the first placing is a cut.
  useLayoutEffect(() => {
    if (!gauge || slid) return;
    const frame = requestAnimationFrame(() => gaugeRef.current?.setAttribute("data-live", ""));
    return () => cancelAnimationFrame(frame);
  }, [gauge, slid]);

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
      if (box.hasAttribute("data-held")) return; // the finger has it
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
      box.style.translate = "";
      row.scrollLeft = rulerScrollFor(measure(chosen));
      const by = row.scrollLeft - seen;
      if (!live || !by) return; // the first draw: no movement
      const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease-spring").trim() || "ease-out";
      slide = createMovement(); // reduce motion: a cut
      slide.play(box, [{ translate: `${by}px 0` }, { translate: "0 0" }], { duration: durations.slide * 1000, easing }, edges);
    };
    // The slider: while it is held, the needle and the row are written together,
    // once a frame. Every place is in the row's scrolled content.
    const handle = grip.current;
    let held: {
      id: number;
      downX: number;
      x: number;
      moved: boolean;
      back: HTMLElement | null;
      over: HTMLElement | null;
      stops: Stop[];
      /** The ticks' own start, and how far the row scrolls. */
      from: number;
      max: number;
      /** Where the row and the needle are drawn, and how far that still is from the finger. */
      scroll: number;
      needle: number;
      scrollOff: number;
      needleOff: number;
      last: number;
    } | null = null;
    let tick = 0;
    const aim = (by: NonNullable<typeof held>) => rulerSlideAt({ x: by.x, first: by.stops[0].mid, last: by.stops[by.stops.length - 1].mid, max: by.max });
    const nearest = (stops: Stop[], at: number) =>
      stops.reduce((a, b) => (Math.max(b.left - at, at - b.right) < Math.max(a.left - at, at - a.right) ? b : a)).el;
    const follow = (now: number) => {
      if (!held?.moved) return;
      const dt = Math.min(48, now - held.last || 16);
      held.last = now;
      const to = aim(held);
      // How far off it was picked up melts away: it comes to the finger, never jumps.
      const melt = lessMovement() ? 0 : Math.exp(-dt / 70);
      held.scrollOff *= melt;
      held.needleOff *= melt;
      const was = held.needle;
      held.scroll = to.scroll + held.scrollOff;
      held.needle = held.scroll + to.needle + held.needleOff;
      // The faster it goes, the wider the wave.
      const rush = Math.min(1, Math.abs(held.needle - was) / dt / 1.6);
      const before = Number.parseFloat(box.style.getPropertyValue("--rush")) || 0;
      box.style.setProperty("--rush", (before * 0.82 + rush * 0.18).toFixed(3));
      box.style.setProperty("--nx", `${(held.needle - held.from).toFixed(2)}px`);
      box.style.translate = `${(row.scrollLeft - held.scroll).toFixed(2)}px 0`;
      row.toggleAttribute("data-more-start", held.scroll > 1);
      row.toggleAttribute("data-more-end", held.scroll < held.max - 1);
      const over = nearest(held.stops, held.needle);
      if (over !== held.over) {
        held.over = over;
        navigator.vibrate?.(8);
        told.current?.onOver(over);
      }
      tick = requestAnimationFrame(follow);
    };
    const down = (event: PointerEvent) => {
      if (event.button || held) return;
      // Where the row and the needle are seen now, part way through a movement
      // or not; then the row at rest, to measure by: drawn part way along, it
      // is longer than it is.
      const side = row.getBoundingClientRect().left;
      const scroll = row.scrollLeft - (Number.parseFloat(getComputedStyle(box).translate) || 0);
      const mark = box.querySelector(".ruler__needle")?.getBoundingClientRect();
      slide?.stop();
      box.style.translate = "";
      const from = measure(box).start;
      const stops = [...box.querySelectorAll<HTMLElement>("a, button")].map((el) => {
        const left = from + restingLeft(el, box);
        return { el, left, right: left + el.offsetWidth, mid: left + el.offsetWidth / 2 };
      });
      if (stops.length < 2 || !mark) return;
      const max = row.scrollWidth - row.clientWidth;
      const x = event.clientX - side;
      const back = box.querySelector<HTMLElement>(CHOSEN);
      box.style.translate = `${row.scrollLeft - scroll}px 0`;
      held = { id: event.pointerId, downX: x, x, moved: false, back, over: back, stops, from, max, scroll, needle: scroll + mark.left + mark.width / 2 - side, scrollOff: 0, needleOff: 0, last: 0 };
      box.setAttribute("data-held", "");
      handle?.setPointerCapture(event.pointerId);
    };
    const move = (event: PointerEvent) => {
      if (held?.id !== event.pointerId) return;
      held.x = event.clientX - row.getBoundingClientRect().left;
      if (held.moved || Math.abs(held.x - held.downX) < 4) return;
      held.moved = true;
      const to = aim(held);
      held.scrollOff = held.scroll - to.scroll;
      held.needleOff = held.needle - held.scroll - to.needle;
      held.last = performance.now();
      tick = requestAnimationFrame(follow);
    };
    const up = (event: PointerEvent) => {
      if (held?.id !== event.pointerId) return;
      const { moved, back, x, scroll, stops } = held;
      const kept = event.type === "pointerup";
      // Where the finger is, not how far the needle has got: a quick flick counts whole.
      const at = aim(held);
      const to = !kept ? back : nearest(stops, moved ? at.scroll + at.needle : scroll + x);
      cancelAnimationFrame(tick);
      held = null;
      box.removeAttribute("data-held");
      box.style.removeProperty("--rush");
      void box.offsetWidth; // the needle's own movement is back before it is sent home
      if (to) {
        box.style.setProperty("--nx", `${Math.round(restingLeft(to, box) + to.offsetWidth / 2)}px`);
        bringIntoView(to, true);
        shown = to;
      }
      told.current?.onEnd(kept ? to : null);
    };
    handle?.addEventListener("pointerdown", down);
    handle?.addEventListener("pointermove", move);
    handle?.addEventListener("pointerup", up);
    handle?.addEventListener("pointercancel", up);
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
      cancelAnimationFrame(tick);
      handle?.removeEventListener("pointerdown", down);
      handle?.removeEventListener("pointermove", move);
      handle?.removeEventListener("pointerup", up);
      handle?.removeEventListener("pointercancel", up);
      slide?.stop();
      watch.disconnect();
      resize.disconnect();
      row.removeEventListener("focusin", focused);
    };
  }, [sweep, gauge]);

  if (gauge) {
    const placed = at == null || !Number.isFinite(at) ? null : Math.min(1, Math.max(0, at));
    const along = (event: ReactPointerEvent) => {
      const ticks = gaugeRef.current?.getBoundingClientRect();
      if (ticks) onSlide?.(Math.min(1, Math.max(0, (event.clientX - ticks.left) / Math.max(1, ticks.width))));
    };
    const letGo = (event: ReactPointerEvent) => {
      if (finger !== event.pointerId) return;
      setFinger(null);
      onSlide?.(null);
    };
    return (
      <div className={cx("ruler ruler--gauge", className)} aria-hidden="true">
        <div
          ref={gaugeRef}
          className="ruler__in"
          {...(placed == null ? {} : { "data-at": "" })}
          {...(finger === null ? {} : { "data-held": "" })}
          style={placed == null ? undefined : ({ "--at": placed } as CSSProperties)}
        >
          <span className="ruler__ticks">
            {slid && <span className="ruler__wave" />}
            <span className="ruler__needle" />
          </span>
          {slid && (
            <span
              className="ruler__grip"
              onPointerDown={(event) => {
                if (event.button || finger !== null) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                setFinger(event.pointerId);
                along(event);
              }}
              onPointerMove={(event) => {
                if (finger === event.pointerId) along(event);
              }}
              onPointerUp={letGo}
              onPointerCancel={letGo}
            />
          )}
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
    <div className={cx("ruler", className)}>
      <div ref={inner} className="ruler__in">
        {children}
        <span className="ruler__ticks" aria-hidden="true">
          {slider && <span className="ruler__wave" />}
          <span className="ruler__needle" />
        </span>
        {slider && <span ref={grip} className="ruler__grip" aria-hidden="true" />}
      </div>
    </div>
  );
}
