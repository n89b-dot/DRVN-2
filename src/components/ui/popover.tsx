"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { BottomSheet } from "./bottom-sheet";
import { PHONE_FRAME_QUERY } from "./nav-routes";
import { usePopover } from "./use-popover";

const WIDTH = { s: "popover--s", m: undefined, l: "popover--l", wide: "popover--wide" } as const;

/** What an opener is given: put them on the button that opens it. */
export type PopoverOpener = { "aria-haspopup": "dialog"; "aria-expanded": boolean; onClick: () => void };
/** What is inside is told how it is drawn, and can close it. */
export type PopoverMenu = { close: () => void; sheet: boolean };

function Choices({ menu, children }: { menu: PopoverMenu; children: (menu: PopoverMenu) => ReactNode }) {
  return children(menu);
}

/** The control focus goes back to, once the page a choice asked for is drawn. */
let owed: { label: string; from: HTMLElement | null; until: number } | null = null;
let listens = false;
const letGo = () => { owed = null; };

/**
 * Keeps the keyboard's place through a choice. Choosing or clearing redraws
 * the control that was pressed (a pill gains its ×, or loses it), and may
 * bring in another page with a control of its own; the focused element goes
 * with it. The Popover of this `label` then takes the focus, as it is drawn
 * next, unless the person has pressed something since or focus is elsewhere.
 * `from` is the Popover it happened in, which comes before others of the name.
 */
export function returnFocusTo(label: string, from: HTMLElement | null = null) {
  if (!listens) {
    document.addEventListener("pointerdown", letGo, true);
    document.addEventListener("keydown", letGo, true);
    listens = true;
  }
  owed = { label, from, until: Date.now() + 10_000 };
}

/** Nothing usable has the focus: it was on something now gone, or closed. */
const focusLost = () => {
  const on = document.activeElement;
  return !on || on === document.body || Boolean(on.closest("[inert]"));
};

/**
 * One control that opens a few choices: a floating panel under it on a wide
 * screen, so what it changes stays in view, and the bottom sheet on a phone
 * (900px and down). One set of choices, drawn once.
 *
 *   <Popover label="Price" opener={(opener) => <FilterButton {...opener}>Price</FilterButton>}>
 *     {({ close }) => …}
 *   </Popover>
 *
 * The choices start afresh each time it opens. It closes on a press outside,
 * when Tab leaves it and its opener, on Escape (focus goes back to the opener) and when the window crosses
 * between the two layouts; the choices close it themselves with `close` when
 * one press is the whole answer, and focus is then on the opener as it is
 * drawn next (`returnFocusTo`). The panel is in the browser's top layer and
 * no taller than the screen has room for, scrolling inside itself.
 *
 * For a pill that names a filter, use FilterPopover, which is this with the
 * pill drawn. For a list of things to do, Menu.
 */
export function Popover({
  label,
  opener,
  width = "m",
  across,
  footer,
  className,
  children,
}: {
  /** The panel's and the sheet's name, drawn as the sheet's head. */
  label: string;
  /** Draws the button that opens it, with these props on it. */
  opener: (props: PopoverOpener) => ReactNode;
  /** The panel's width: `s` 304 · `m` 344 · `l` 384, for a list of cars ·
   *  `wide` as wide as what `across` names. */
  width?: keyof typeof WIDTH;
  /** With `wide`: a selector for the bar the opener sits in. */
  across?: string;
  /** The sheet's one footer, held at its foot: Reset and the way out. */
  footer?: (menu: PopoverMenu) => ReactNode;
  /** Layout only, on the element around the opener. */
  className?: string;
  children: (menu: PopoverMenu) => ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(false);
  // Each opening is a new set of choices; the sheet's stay while it leaves,
  // and none are drawn for a sheet that was never opened.
  const [times, setTimes] = useState(0);
  const focusOpener = useCallback(() => root.current?.querySelector<HTMLElement>('[aria-haspopup="dialog"]')?.focus({ preventScroll: true }), []);
  const { open, setOpen } = usePopover({ root, trigger: root, panel, across: width === "wide" ? across : undefined, onEscape: focusOpener });
  const shown = open || sheet;

  // After every drawing, this one's own or a page's that replaced it.
  useEffect(() => {
    if (owed?.label !== label || Date.now() > owed.until || !focusLost()) return;
    if (owed.from?.isConnected && owed.from !== root.current) return;
    focusOpener();
  });

  useEffect(() => {
    if (!shown) return;
    const phone = window.matchMedia(PHONE_FRAME_QUERY);
    const cross = () => {
      setOpen(false);
      setSheet(false);
    };
    phone.addEventListener("change", cross);
    return () => phone.removeEventListener("change", cross);
  }, [shown, setOpen]);

  const toggle = () => {
    if (shown) {
      setOpen(false);
      setSheet(false);
      return;
    }
    if (window.matchMedia(PHONE_FRAME_QUERY).matches) {
      setTimes((n) => n + 1);
      setSheet(true);
    } else {
      // A sheet opened before the window was widened leaves with its choices.
      setTimes(0);
      setOpen(true);
    }
  };
  const inPanel: PopoverMenu = { sheet: false, close: () => { returnFocusTo(label, root.current); setOpen(false); focusOpener(); } };
  const leaveSheet = () => { returnFocusTo(label, root.current); setSheet(false); };
  const inSheet: PopoverMenu = { sheet: true, close: leaveSheet };

  return (
    <div ref={root} className={cx("popover-at", className)}>
      {opener({ "aria-haspopup": "dialog", "aria-expanded": shown, onClick: toggle })}
      {open && (
        <div ref={panel} popover="manual" role="dialog" aria-label={label} className={cx("popover", WIDTH[width])}>
          <Choices menu={inPanel}>{children}</Choices>
        </div>
      )}
      {times > 0 && (
        <BottomSheet open={sheet} onClose={leaveSheet} label={label} title={label}>
          <div key={times} className="popover__sheet">
            <Choices menu={inSheet}>{children}</Choices>
          </div>
          {footer && <div className="popover__foot finder__actions"><Choices menu={inSheet}>{footer}</Choices></div>}
        </BottomSheet>
      )}
    </div>
  );
}
