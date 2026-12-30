"use client";

import { useLayoutEffect, useRef } from "react";

/** What counts as the chosen one among a row's children. */
const CHOSEN =
  ':scope > [aria-selected="true"], :scope > [aria-current]:not([aria-current="false"]), :scope > [aria-pressed="true"], :scope > .is-on, :scope > .is-here';

/** Where each remembered row's piece last stood, so a row drawn again on the next page slides from there. */
const lastPlace = new Map<string, { x: number; y: number; w: number; h: number; at: number }>();

/** Whether the last thing the member did was press a key (not point or
 *  touch): a focus that follows a key shows its ring. Kept for the page, by
 *  one pair of listeners however many rows there are. */
let keyboardLast = false;
let keysWatched = false;
function watchKeys() {
  if (keysWatched || typeof document === "undefined") return;
  keysWatched = true;
  document.addEventListener("keydown", () => (keyboardLast = true), true);
  document.addEventListener("pointerdown", () => (keyboardLast = false), true);
}

/** How long a remembered place counts, from when its row was left: long
 *  enough for a slow page change, not for a later visit. It is timed from
 *  leaving, not from when the piece was placed, so a long stay on a page
 *  before choosing the next one still slides (round 9). */
const REMEMBER_MS = 6000;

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
 * pointer. Reduced movement makes the slide a cut (the stylesheet), and a
 * remembered row then starts in place.
 *
 * `remember` names a row that each page draws afresh (the Selling sections),
 * so the piece starts where it stood on the page before and slides on.
 *
 * In a dealt row (FilterGroup `deal`, `.filters--deal`) the piece waits for
 * the deal: until the pills have arrived, the chosen one paints its own
 * black and travels with its own pill, and the piece takes over where the
 * pill lands, without a slide. A choice made during the deal ends it at once.
 * `dealFrom` gives the x (in the viewport) of the control that opened the
 * row, and each pill is dealt from that side (DESIGN.md, Unfold). Every
 * other row is as it was.
 */
export function ChosenPiece({ remember, dealFrom }: { remember?: string; dealFrom?: () => number | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Read when the row first appears, not a reason to place it again.
  const origin = useRef(dealFrom);
  useLayoutEffect(() => {
    origin.current = dealFrom;
  });

  useLayoutEffect(() => {
    const piece = ref.current;
    const row = piece?.parentElement;
    if (!piece || !row) return;

    let frame = 0;
    let first = true;

    // A dealt row: the piece waits until its pills have arrived.
    const pills = row.classList.contains("filters--deal") ? [...row.querySelectorAll<HTMLElement>(":scope > .fbtn")] : [];
    const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let dealt = !pills.length || still;
    let dealtFor: Element | null = null;
    let arrived = 0;
    let timer = 0;
    const finish = () => {
      if (dealt) return;
      dealt = true;
      window.clearTimeout(timer);
      row.removeEventListener("animationend", landed);
      row.removeEventListener("animationcancel", landed);
      // Any pill still on its way lands now, where it belongs.
      row.classList.add("is-dealt");
      place();
    };
    const landed = (event: AnimationEvent) => {
      if (event.animationName !== "deal" || (event.target as Element).parentElement !== row) return;
      if (++arrived >= pills.length) finish();
    };
    if (!dealt) {
      row.addEventListener("animationend", landed);
      row.addEventListener("animationcancel", landed);
      // In case a pill never says it has landed (off screen, a hidden tab).
      timer = window.setTimeout(finish, 2000);
      // Each pill from the side of what opened the row: 55% of the way
      // there, at most 140px (Tuner's drawing). Measured untransformed:
      // offsetLeft ignores the deal's own translate.
      const from = origin.current?.();
      if (from != null) {
        const left = row.getBoundingClientRect().left - row.scrollLeft;
        for (const pill of pills) {
          const centre = left + pill.offsetLeft + pill.offsetWidth / 2;
          const dx = Math.max(-140, Math.min(140, (from - centre) * 0.55));
          pill.style.setProperty("--deal-x", `${Math.round(dx)}px`);
        }
      }
    }

    const place = () => {
      frame = 0;
      const chosen = [...row.querySelectorAll<HTMLElement>(CHOSEN)].filter((el) => el !== piece);
      const on = chosen.length === 1 ? chosen[0] : null;
      if (!dealt) {
        // The chosen pill paints its own black while it is dealt. Another
        // choice during the deal ends it, and the piece slides from there.
        if (dealtFor === null) dealtFor = on;
        else if (on !== dealtFor) {
          finish();
          return;
        }
        if (row.classList.contains("has-piece")) row.classList.remove("has-piece");
        return;
      }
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
        // With less movement asked for the piece starts where it belongs.
        // A slide would be cut to 0.01ms, which still leaves the piece at
        // the old place for a frame, under no one, while the chosen words
        // are already light.
        const from = remember && !still ? lastPlace.get(remember) : undefined;
        if (from && Date.now() - from.at < REMEMBER_MS) {
          setPlace(piece, from);
          // Read once so the browser takes the old place before the slide begins.
          void piece.offsetWidth;
          piece.classList.add("is-live");
        }
      } else if (!piece.classList.contains("is-live")) {
        piece.classList.add("is-live");
      }
      setPlace(piece, to);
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
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(soon);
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

    // While a chip of the row's own has a keyboard ring, the row says so
    // (`data-ring`), so a row that fades at its edge can stand the fade down
    // (Home's bar). WebKit does not always re-read a stylesheet's
    // `:has(:focus-visible)` when focus moves, nor always say the focus is
    // seen when asked, so the row also counts a focus that follows a key
    // (heardKeys), and reads again on the next frame and on each key.
    watchKeys();
    let ringFrame = 0;
    const markRing = () => {
      const at = document.activeElement;
      row.toggleAttribute("data-ring", !!at && at.parentElement === row && (keyboardLast || at.matches(":focus-visible")));
    };
    const ring = () => {
      markRing();
      cancelAnimationFrame(ringFrame);
      ringFrame = requestAnimationFrame(markRing);
    };
    row.addEventListener("focusin", ring);
    row.addEventListener("focusout", ring);
    row.addEventListener("keydown", ring);
    row.addEventListener("keyup", ring);

    return () => {
      window.clearTimeout(timer);
      row.removeEventListener("animationend", landed);
      row.removeEventListener("animationcancel", landed);
      // The row is left (a new page): the remembered place counts from now.
      const kept = remember ? lastPlace.get(remember) : undefined;
      if (kept) kept.at = Date.now();
      if (frame) cancelAnimationFrame(frame);
      row.removeEventListener("focusin", reveal);
      row.removeEventListener("focusin", ring);
      row.removeEventListener("focusout", ring);
      row.removeEventListener("keydown", ring);
      row.removeEventListener("keyup", ring);
      cancelAnimationFrame(ringFrame);
      row.removeAttribute("data-ring");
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
