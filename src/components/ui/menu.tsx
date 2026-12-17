"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";

import { cx } from "@/lib/format";

import { Icon } from "./icons";
import { usePopover } from "./use-popover";

/** One row of a Menu: a link or an action, with an optional picture. */
export type MenuItem = {
  /** Unique within the menu; in a choice menu, what `chosen` names. */
  key: string;
  label: string;
  /** One grey line under the words: what the row does ("Hide it from the
   *  market, keep everything"). Part of the row's name. */
  hint?: string;
  /** A photo or an icon before the words. Decorative: the label names the row. */
  picture?: ReactNode;
  /** Where the row goes. */
  href?: string;
  /** What the row does, when it does not go anywhere (or as well, before it goes). */
  onSelect?: () => void;
};

/**
 * A button that opens a short list, where one tap chooses and closes.
 *
 * `form="choice"` is one-of-several: each row is a `menuitemradio`, the
 * chosen one checked and drawn black (Home's whose parts). `form="actions"`
 * is a list of things to do: each row is a `menuitem` (a member's Profile,
 * Report and Block in Messages).
 *
 * The opener is whatever the caller draws (a photo, an icon, a chevron);
 * `label` names it. Keys, as a menu button's: Enter, Space or Down open on
 * the chosen row (or the first), Up on the last; in the list, the arrows,
 * Home and End move, Enter and Space choose, Escape closes and returns to
 * the opener, Tab closes and moves on. A press outside closes it. The list
 * is placed under the opener inside the screen, and scrolls inside itself
 * when it is taller than the room below. Not a form control: for a filter
 * with fields and Apply, FilterPopover.
 */
export function Menu({
  label,
  opener,
  picture,
  chevron = false,
  items,
  form,
  chosen,
  round = false,
  pill = false,
  className,
  openerClassName,
}: {
  /** The opener's name for a screen reader ("Showing 2018 BMW 330i. Change whose parts"). */
  label: string;
  /** What the opener shows, after its picture. */
  opener?: ReactNode;
  /** A photo or an icon at the opener's start, framed as a row's picture is. */
  picture?: ReactNode;
  /** A chevron at the opener's end that turns while the list is open. */
  chevron?: boolean;
  items: MenuItem[];
  form: "choice" | "actions";
  /** In a choice menu, the key of the row that is chosen. */
  chosen?: string;
  /** The opener is a grey round icon button, as tall as the touch floor
   *  (a member's More in Messages). Its `opener` is the icon alone. */
  round?: boolean;
  /** The opener is a grey pill with its words and chevron (a list's Sort). */
  pill?: boolean;
  className?: string;
  openerClassName?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const focusOpener = useCallback(() => triggerRef.current?.focus(), []);
  const { open, setOpen } = usePopover({ root: rootRef, trigger: triggerRef, panel: panelRef, placement: "fixed", onEscape: focusOpener });
  const menuId = useId();
  // Which row takes focus when the list opens.
  const startAt = useRef<"chosen" | "last">("chosen");

  const rows = () => Array.from(panelRef.current?.querySelectorAll<HTMLElement>("[data-menu-row]") ?? []);

  // Focus moves into the list once, as it opens: a caller drawing again
  // while it is open (a new items array each time) must not pull focus back.
  useEffect(() => {
    if (!open) return;
    const all = rows();
    const chosenAt = Math.max(0, all.findIndex((row) => row.classList.contains("is-chosen")));
    all[startAt.current === "last" ? all.length - 1 : chosenAt]?.focus();
  }, [open]);

  const openAt = (where: "chosen" | "last") => {
    startAt.current = where;
    setOpen(true);
  };

  const onOpenerKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openAt(event.key === "ArrowUp" ? "last" : "chosen");
    }
  };

  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = rows();
    const at = all.indexOf(document.activeElement as HTMLElement);
    const go = (to: number) => {
      event.preventDefault();
      all[(to + all.length) % all.length]?.focus();
    };
    if (event.key === "ArrowDown") go(at + 1);
    else if (event.key === "ArrowUp") go(at - 1);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(all.length - 1);
    else if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      focusOpener();
    } else if (event.key === "Tab") setOpen(false);
    else if (event.key === " " && at >= 0) {
      // A link does not follow on Space of its own.
      event.preventDefault();
      all[at].click();
    }
  };

  const choose = (item: MenuItem) => {
    item.onSelect?.();
    setOpen(false);
    focusOpener();
  };

  const role = form === "choice" ? "menuitemradio" : "menuitem";

  return (
    <div ref={rootRef} className={cx("menu", className)}>
      <button
        ref={triggerRef}
        type="button"
        className={cx("menu__opener", round && "menu__opener--round", pill && "menu__opener--pill", openerClassName)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? setOpen(false) : openAt("chosen"))}
        onKeyDown={onOpenerKey}
      >
        {picture && (
          <span className="menu__pic" aria-hidden="true">
            {picture}
          </span>
        )}
        {opener}
        {chevron && <Icon name="chevron-down" className="menu__chev" />}
      </button>
      {open && (
        <div ref={panelRef} id={menuId} popover="manual" className="menu__list" role="menu" aria-label={label} onKeyDown={onListKey}>
          {items.map((item) => {
            const checked = form === "choice" ? item.key === chosen : undefined;
            const inner = (
              <>
                {item.picture && (
                  <span className="menu__pic" aria-hidden="true">
                    {item.picture}
                  </span>
                )}
                {item.hint ? (
                  <span className="menu__label">
                    {item.label}
                    <span className="menu__hint">{item.hint}</span>
                  </span>
                ) : (
                  <span className="menu__label">{item.label}</span>
                )}
              </>
            );
            const shared = {
              role,
              "aria-checked": checked,
              tabIndex: -1,
              className: cx("menu__row", checked && "is-chosen"),
              "data-menu-row": "",
              onClick: () => choose(item),
            };
            return item.href ? (
              <Link key={item.key} href={item.href} {...shared}>
                {inner}
              </Link>
            ) : (
              <button key={item.key} type="button" {...shared}>
                {inner}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
