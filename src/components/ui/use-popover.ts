"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Opening and closing one floating panel, shared by Popover and Menu
 * so the behaviour is written once.
 *
 * - Closes on a press outside `root`, when the keyboard's focus goes to
 *   something outside it (so two are never open), and on Escape (`onEscape`
 *   runs first, for a caller that returns focus).
 * - Places the panel under its trigger while it is open, through scroll and
 *   resize: inside the screen, and no taller than the screen leaves below it
 *   (the panel then scrolls inside itself). A panel marked
 *   `popover="manual"` is shown in the browser's top layer.
 */
export function usePopover({
  root,
  trigger,
  panel,
  across,
  onEscape,
}: {
  root: RefObject<HTMLElement | null>;
  trigger: RefObject<HTMLElement | null>;
  panel: RefObject<HTMLElement | null>;
  /** A selector for something the trigger is inside (its bar).
   *  The panel then starts where that starts and is as wide as it is. */
  across?: string;
  onEscape?: () => void;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const el = panel.current;
      const from = trigger.current;
      if (!el || !from) return;
      const box = from.getBoundingClientRect();
      // In the browser's top layer (a manual popover), above everything on
      // the page whatever its parents do: a parent with its own stacking
      // order (a sticky bar's z-index, a row's isolation) otherwise holds the
      // panel inside it, under the top bar and a phone's bottom bar. Where
      // there is no top layer it is drawn as before, fixed on its z-index.
      if (typeof el.showPopover === "function" && el.hasAttribute("popover") && !el.matches(":popover-open")) el.showPopover();
      const edge = 16;
      const top = Math.round(box.bottom + 8);
      const span = across ? from.closest(across)?.getBoundingClientRect() : null;
      if (span) el.style.setProperty("width", `${Math.round(span.width)}px`);
      const width = el.offsetWidth;
      el.style.setProperty("top", `${top}px`);
      el.style.setProperty("left", `${Math.round(span ? span.left : Math.max(edge, Math.min(box.left, window.innerWidth - width - edge)))}px`);
      el.style.setProperty("max-height", `${Math.max(120, window.innerHeight - top - edge)}px`);
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [open, panel, trigger, across]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onFocus = (event: FocusEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onEscape?.();
      setOpen(false);
    };
    // Capture phase: the containment check must read the DOM before React's
    // own pointerdown handlers run — a nested control (e.g. a CarPicker
    // option) can unmount its target during the same event, and a bubble-
    // phase check would then see "outside" and wrongly close the panel.
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, root, onEscape]);

  return { open, setOpen };
}
