"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { onStaffConsole } from "@/lib/motion/arrive";

import { ChosenPiece } from "./chosen-piece";

export type SheetTab = {
  key: string;
  label: string;
  /** Rendered after the label. `live` keeps the meaning only: a count is never red. */
  count?: number | null;
  live?: boolean;
  panel: React.ReactNode;
};

/**
 * Real tabs — panel switching, not scroll anchoring. Tuner draws them as one
 * grey segmented pill whose black piece slides to the chosen tab.
 *
 * Why URL-backed (`?view=…`) rather than plain client state: these are public,
 * server-rendered pages whose whole purpose is to be linked to. "Look at the
 * activity on this car" has to survive being pasted into a message, linked from
 * a notification, or bookmarked, and the back button has to behave. The server
 * reads the same parameter and renders the right panel unhidden, so a deep link
 * is correct on first paint with no flash and no JS.
 *
 * Switching uses `history.replaceState`, which the App Router reads back
 * natively — `router.replace` would round-trip the server on every tab click
 * because the App Router has no shallow routing, and `router.push` would fill
 * the back stack with tab changes.
 *
 * Every panel is rendered into the HTML regardless of which is active, so
 * crawlers and in-page find see the whole sheet. Inactive panels use the
 * `hidden` attribute, which makes them properly inert for assistive tech.
 *
 * A chosen tab's panel rises into place (DESIGN.md, Movement: Turn to).
 * The panel a page opens on does not (the page itself arrives), and neither
 * does one on the staff console, which keeps still.
 *
 * Note on the pre-tab `#about` / `#activity` anchors: a fragment is never sent
 * to the server, so it cannot select a panel during SSR, and reading it on the
 * client to correct the selection would mean a cascading re-render on every
 * mount. Those anchors were in-page jump links rather than shared URLs, so
 * callers should accept an alias on `?view=` instead (see the car sheet).
 */
export function SheetTabs({
  tabs,
  initialTab,
  defaultTab,
  paramName = "view",
  label,
  onChange,
}: {
  tabs: SheetTab[];
  initialTab?: string;
  /** The tab the page opens on when its address names none (the first, unless
   *  given). Choosing it drops the parameter; any other tab is kept in the
   *  address, so a refresh or a shared link opens the tab that was chosen. */
  defaultTab?: string;
  paramName?: string;
  label: string;
  /** Told the new key on every switch — for a page whose surroundings
   *  change with the tab (a rail that hides what the panel already shows). */
  onChange?: (key: string) => void;
}) {
  const keys = tabs.map((t) => t.key);
  const fallback = defaultTab && keys.includes(defaultTab) ? defaultTab : keys[0];
  const [active, setActive] = useState(() =>
    initialTab && keys.includes(initialTab) ? initialTab : fallback
  );
  /** The panel a press has turned to, which rises. */
  const [turned, setTurned] = useState<string | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const select = useCallback(
    (key: string, { focus = false }: { focus?: boolean } = {}) => {
      setActive(key);
      if (key !== active) setTurned(onStaffConsole() ? null : key);
      onChange?.(key);

      const url = new URL(window.location.href);
      if (key === fallback) url.searchParams.delete(paramName);
      else url.searchParams.set(paramName, key);
      url.hash = "";
      window.history.replaceState(null, "", url);

      const el = tabRefs.current[key];
      if (focus) el?.focus();
      // On a phone the strip is one scrolling line, so arrowing past the
      // visible edge would otherwise select a tab the user can't see. `nearest`
      // is a no-op when the tab is already in view — which is every click, and
      // every width wide enough not to scroll. Left at the default instant
      // behaviour deliberately: a motion-reduced user still needs the tab.
      el?.scrollIntoView({ block: "nearest", inline: "nearest" });
      // On a phone a tall header can leave the strip near the foot of the
      // screen, so a tapped panel opened entirely below the fold. Bring the
      // strip up under the bar (its scroll-margin clears the sticky bar).
      const strip = el?.parentElement;
      if (strip && window.matchMedia("(max-width: 640px)").matches) {
        const top = strip.getBoundingClientRect().top;
        if (top > window.innerHeight * 0.4) strip.scrollIntoView({ block: "start" });
      }
    },
    [active, fallback, paramName, onChange]
  );

  // Initial render can land with the active tab past the strip's clipped
  // edge (deep-linked ?view=…) — bring it into view once on mount, same
  // `nearest` no-op behaviour as selection.
  useEffect(() => {
    tabRefs.current[active]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const index = keys.indexOf(active);
    let next: number | null = null;

    if (event.key === "ArrowRight") next = (index + 1) % keys.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + keys.length) % keys.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = keys.length - 1;
    else return;

    event.preventDefault();
    select(keys[next], { focus: true });
  }

  return (
    <>
      <div className="tabstrip" role="tablist" aria-label={label}>
        <ChosenPiece />
        {tabs.map((tab) => {
          const isActive = tab.key === active;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`tab-${tab.key}`}
              aria-controls={`panel-${tab.key}`}
              aria-selected={isActive}
              // Roving tabindex: the whole strip is one tab stop.
              tabIndex={isActive ? 0 : -1}
              ref={(el) => {
                tabRefs.current[tab.key] = el;
              }}
              onClick={() => select(tab.key)}
              onKeyDown={onKeyDown}
            >
              {tab.label}
              {tab.count != null && tab.count > 0 && (
                <span className={tab.live ? "n n--live" : "n"}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {tabs.map((tab) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`panel-${tab.key}`}
          aria-labelledby={`tab-${tab.key}`}
          tabIndex={0}
          hidden={tab.key !== active}
          className={tab.key === active && tab.key === turned ? "tabpanel--turned" : undefined}
        >
          {tab.panel}
        </div>
      ))}
    </>
  );
}

/** Validates a `?view=` value server-side so the right panel renders on first paint. */
export function resolveTab(value: unknown, keys: string[]): string {
  return typeof value === "string" && keys.includes(value) ? value : keys[0];
}
