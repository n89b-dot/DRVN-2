"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";

import { cx } from "@/lib/format";
import { Icon, type IconName } from "./icons";
import { PHONE_FRAME_QUERY } from "./nav-routes";

export type BottomNavItem = {
  href: string;
  label: string;
  icon: IconName;
  active?: boolean;
  /** Shown as the rail's dot: a count has no room at this size. */
  badge?: number;
  /** What the dot means, for a screen reader: the link's whole name while
   *  `badge` is above zero ("Messages, 2 conversations with unread messages"). */
  badgeLabel?: string;
  /** The bar's one filled item (PRD 2026-12 N-4): its icon rides a filled
   *  plate. One per bar. */
  primary?: boolean;
};

/** A field that raises the on-screen keyboard. */
function isTextEntry(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  return (
    el instanceof HTMLInputElement &&
    !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image"].includes(el.type)
  );
}

/**
 * True while a touch device is typing: the keyboard is up and a tab bar
 * would ride on top of it, covering the field.
 */
function useTyping(): boolean {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)");
    const onIn = (e: FocusEvent) => setTyping(coarse.matches && isTextEntry(e.target));
    const onOut = (e: FocusEvent) => {
      if (!isTextEntry(e.relatedTarget)) setTyping(false);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);
  return typing;
}

/** How far the page must travel before the bar reacts, so a small nudge
 *  does not make it flicker: down to slide it away, up to bring it back. */
const AWAY_AFTER = 24;
const BACK_AFTER = 6;

/** What tells the bar the reader is scrolling the page themselves. */
const ENGAGES = ["touchstart", "wheel", "keydown", "pointerdown"] as const;

/** Something is laid over the page (a sheet, a dialog, the phone menu):
 *  the page behind it is not what the reader is scrolling. */
function overlayOpen(): boolean {
  if (document.querySelector(".navdrawer.is-open")) return true;
  return [...document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"][aria-modal="true"]')].some(
    (el) =>
      !el.closest('[aria-hidden="true"], [inert], [hidden]') &&
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== "hidden",
  );
}

/**
 * True while the bar has slid away (glasshouse.js, "the bottom bar on a
 * phone"): scrolling down 24px slides it off, scrolling up 6px brings it
 * back. It is always there at the top of the page, when focus enters it and
 * after changing page; nothing moves while a sheet or menu is open, and with
 * less movement asked for it stays put.
 *
 * Only the reader's own scrolling moves it. A page that lands somewhere
 * other than its top (a conversation opens on its newest message, going back
 * restores where you were) has scrolled itself, and keeps the bar until the
 * reader touches the page.
 */
function useSlideAway(bar: RefObject<HTMLElement | null>): boolean {
  const pathname = usePathname();
  const [away, setAway] = useState(false);
  const [shownFor, setShownFor] = useState(pathname);
  if (shownFor !== pathname) {
    setShownFor(pathname);
    setAway(false);
  }
  // Has the reader touched this page yet (a finger, the wheel, a key)?
  const engaged = useRef(false);
  useEffect(() => {
    engaged.current = false;
  }, [pathname]);
  useEffect(() => {
    const phone = window.matchMedia(PHONE_FRAME_QUERY);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let last = window.scrollY;
    let turn = last;
    let dir = 0;
    let queued = false;
    const read = () => {
      queued = false;
      const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = Math.min(max, Math.max(0, window.scrollY));
      if (!phone.matches || calm.matches || !engaged.current || overlayOpen()) {
        if (!phone.matches || calm.matches) setAway(false);
        last = turn = y;
        return;
      }
      const d = y > last ? 1 : y < last ? -1 : 0;
      if (d && d !== dir) {
        dir = d;
        turn = last;
      }
      if (y < 8) setAway(false);
      else if (d > 0 && y - turn > AWAY_AFTER) setAway(true);
      else if (d < 0 && turn - y > BACK_AFTER) setAway(false);
      last = y;
    };
    const onScroll = () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(read);
      }
    };
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof Node && bar.current?.contains(e.target)) setAway(false);
    };
    const onShow = () => {
      last = turn = window.scrollY;
      setAway(false);
    };
    const onEngage = () => {
      engaged.current = true;
    };
    for (const type of ENGAGES) window.addEventListener(type, onEngage, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("focusin", onFocus);
    window.addEventListener("pageshow", onShow);
    return () => {
      for (const type of ENGAGES) window.removeEventListener(type, onEngage);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("focusin", onFocus);
      window.removeEventListener("pageshow", onShow);
    };
  }, [bar]);
  return away;
}

/**
 * The phone's bar of icons (PRD 2026-12 N-7; DESIGN.md "Layout"): the few
 * top-level places, fixed to the bottom edge at 900px and down, where the
 * side menu goes away. Icons only: each link's name is its label, read by a
 * screen reader, and the place you are on has a dot under its icon. It
 * clears the phone's own safe area at the bottom. It stands down on its
 * own while the keyboard is up. Callers hide it on the two screens that are
 * the whole task, checkout and the sell form, with `hidden`; on every other
 * page it holds the bottom edge. Scrolling down slides it away and scrolling
 * up brings it back (`data-away`); what sits just above it (a purchase bar,
 * a conversation's reply box, the agent's pinned composer, a toast) follows
 * it down: see `.bnav` in 02-shell.css.
 *
 * One item may be `primary`: the centre action ("List a part"), drawn with a
 * filled plate behind its icon. Every other item is a place.
 */
export function BottomNav({
  items,
  label = "Main",
  hidden = false,
}: {
  items: BottomNavItem[];
  /** Accessible name for the navigation landmark. */
  label?: string;
  /** Focused screens (checkout, editors) where the page is the whole task. */
  hidden?: boolean;
}) {
  const typing = useTyping();
  const ref = useRef<HTMLElement>(null);
  const away = useSlideAway(ref);
  return (
    <nav ref={ref} className="bnav" aria-label={label} hidden={hidden || typing} data-away={away ? "true" : undefined}>
      <ul className="bnav__rows">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className={cx("bnav__item", item.primary && "bnav__item--primary", item.active && "is-here")}
              aria-current={item.active ? "page" : undefined}
              aria-label={(item.badge ?? 0) > 0 ? item.badgeLabel : undefined}
            >
              <span className="bnav__ico" aria-hidden="true">
                <Icon name={item.icon} className="bnav__glyph" />
                {(item.badge ?? 0) > 0 && <span className="railrow__dot" />}
              </span>
              <span className="bnav__label sr-only">{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
