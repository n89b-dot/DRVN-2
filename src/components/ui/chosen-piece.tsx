"use client";

import { useLayoutEffect, useRef } from "react";

/** What counts as the chosen one among a row's children. */
const CHOSEN =
  ':scope > [aria-selected="true"], :scope > [aria-current]:not([aria-current="false"]), :scope > [aria-pressed="true"], :scope > .is-on, :scope > .is-here';

/** Where each remembered row's piece last stood, so a row drawn again on the next page slides from there. */
const lastPlace = new Map<string, { x: number; y: number; w: number; h: number; at: number }>();

/** How long a remembered place counts: long enough for a page change, not for a later visit. */
const REMEMBER_MS = 1500;

/**
 * The black piece under the chosen one in a row of chips or tabs (DESIGN.md,
 * "Movement": you choose something, the black piece slides to it). Placed as
 * the first child of the row; it finds the chosen sibling by its state
 * (`aria-selected`, `aria-current`, `aria-pressed`, `.is-on`), draws the black
 * behind it, and slides there with the shared spring when the choice moves,
 * whether the row wraps onto several lines or scrolls sideways.
 *
 * With no chosen sibling, or more than one (a row of toggles), it stands down
 * and each chosen sibling draws its own black, as it does before this runs.
 * It is decoration only: hidden from assistive technology and never under the
 * pointer. Reduced movement makes the slide a cut (the stylesheet).
 *
 * `remember` names a row that each page draws afresh (the Selling sections),
 * so the piece starts where it stood on the page before and slides on.
 */
export function ChosenPiece({ remember }: { remember?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const piece = ref.current;
    const row = piece?.parentElement;
    if (!piece || !row) return;

    let frame = 0;
    let first = true;
    // The row's own width changed (a window narrowed, a phone turned): the
    // piece moves to the chosen one's new place at once. Only a new choice
    // slides; a slide across a shrinking row also left the page wider than
    // the screen (Chrome kept the slide's path as scrollable width).
    let resized = false;
    let rowWidth = row.clientWidth;

    const place = () => {
      frame = 0;
      const chosen = [...row.querySelectorAll<HTMLElement>(CHOSEN)].filter((el) => el !== piece);
      const on = chosen.length === 1 ? chosen[0] : null;
      if (!on || !on.offsetWidth) {
        if (row.classList.contains("has-piece")) row.classList.remove("has-piece");
        return;
      }
      const to = { x: on.offsetLeft, y: on.offsetTop, w: on.offsetWidth, h: on.offsetHeight };
      if (first) {
        first = false;
        // A row that scrolls sideways (a phone) opens at its start, which can
        // leave the chosen one off screen: bring it into view, at once.
        if (row.scrollWidth > row.clientWidth && (to.x < row.scrollLeft || to.x + to.w > row.scrollLeft + row.clientWidth)) {
          row.scrollTo({ left: to.x - (row.clientWidth - to.w) / 2, behavior: "instant" });
        }
        const from = remember ? lastPlace.get(remember) : undefined;
        if (from && Date.now() - from.at < REMEMBER_MS) {
          setPlace(piece, from);
          // Read once so the browser takes the old place before the slide begins.
          void piece.offsetWidth;
          piece.classList.add("is-live");
        }
      } else if (resized) {
        piece.classList.remove("is-live");
      } else if (!piece.classList.contains("is-live")) {
        piece.classList.add("is-live");
      }
      setPlace(piece, to);
      if (resized) {
        resized = false;
        // Read once so the new place is taken without a slide, then the
        // next choice slides again.
        void piece.offsetWidth;
        piece.classList.add("is-live");
      }
      // The piece takes the chosen one's corners: a pill in a row of pills,
      // a rounded tile in a grid of tiles (FilterGroup `tiles`).
      const corners = getComputedStyle(on).borderRadius;
      if (piece.style.borderRadius !== corners) piece.style.borderRadius = corners;
      if (remember) lastPlace.set(remember, { ...to, at: Date.now() });
      if (!row.classList.contains("has-piece")) row.classList.add("has-piece");
    };

    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };

    place();

    const changes = new MutationObserver((records) => {
      if (records.some((r) => r.target !== piece && r.target !== row)) soon();
      else if (records.some((r) => r.type === "childList")) soon();
    });
    changes.observe(row, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-selected", "aria-current", "aria-pressed", "class"],
    });
    // Absent in some test environments; the piece still follows the choice.
    const sizes =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => {
            if (row.clientWidth !== rowWidth) {
              rowWidth = row.clientWidth;
              resized = true;
            }
            soon();
          });
    sizes?.observe(row);
    for (const child of row.children) if (child !== piece) sizes?.observe(child);

    // A row that scrolls sideways: a chip or tab reached by keyboard is
    // brought wholly into view (Chrome leaves a half-hidden one where it is),
    // so its focus ring isn't cut at the row's edge. The row's
    // scroll-padding keeps it inside the padding.
    const reveal = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.parentElement !== row || row.scrollWidth <= row.clientWidth) return;
      // Keyboard focus only: a press that moved the row between down and up
      // could lose its click at the row's edge.
      if (!target.matches(":focus-visible")) return;
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    row.addEventListener("focusin", reveal);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      row.removeEventListener("focusin", reveal);
      changes.disconnect();
      sizes?.disconnect();
      row.classList.remove("has-piece");
    };
  }, [remember]);

  return <span ref={ref} className="chosen-piece" aria-hidden="true" />;
}

function setPlace(piece: HTMLElement, p: { x: number; y: number; w: number; h: number }) {
  piece.style.width = `${p.w}px`;
  piece.style.height = `${p.h}px`;
  piece.style.transform = `translate(${p.x}px, ${p.y}px)`;
}
