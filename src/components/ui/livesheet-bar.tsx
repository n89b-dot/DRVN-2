"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { cx } from "@/lib/format";
import { useHydrated } from "@/lib/hooks/useHydrated";
import { turnTheme, useNight } from "@/lib/theme-turn";
import { ButtonLink } from "./button";
import { Avatar } from "./primitives";
import { Wordmark } from "./wordmark";
import { Icon, type IconName } from "./icons";
import {
  BAR_ROUTES,
  FAMILY_HREFS,
  matchesFamily,
  PRIMARY_NAV,
  SELL_HREF,
  SELL_SIGNUP_HREF,
  type NavRoute,
} from "./nav-routes";
import { SuggestingSearchField } from "./search-suggest";
import { SectionLabel } from "./section-label";

type IconRoute = NavRoute & { icon: IconName };

/** Re-exported so existing call sites keep importing the register from here. */
export { BAR_ROUTES };

/** The member the frame names: in the phone menu's head and at the rail's foot. */
export type ShellMember = { name: string; avatarUrl: string | null };

// Saved is an icon in the bar on a wide screen and a row in the phone menu:
// on a phone the bar gives its room to the search (N-2, N-7).
const SAVED_ROUTE: IconRoute = { href: "/saved", label: "Saved", note: "Parts, builds and sellers you follow", icon: "bookmark" };

// Icon-only in the top bar: the furniture that stays to hand. The cart is
// last, so on a phone it is the one beside the menu button.
const UTILITY_ROUTES: IconRoute[] = [
  { href: "/notifications", label: "Notifications", note: "Offers, sales and activity", icon: "bell" },
  SAVED_ROUTE,
  { href: "/cart", label: "Cart", note: "Parts waiting for checkout", icon: "cart" },
];

// The phone menu's rows, signed in: every section, and Saved after Messages.
const MENU_ROUTES = PRIMARY_NAV.flatMap((entry) =>
  entry.kind !== "route" ? [] : entry.href === "/messages" ? [entry, { kind: "route" as const, ...SAVED_ROUTE }] : [entry],
);

const GUEST_UTILITY_ROUTES = UTILITY_ROUTES.filter((route) => route.href === "/cart");

/** Where every search field sends you, and what suggests under it (PRD
 *  2026-12 N-2): one search, and it finds parts. */
const SEARCH_ACTION = "/marketplace";
const SEARCH_LABEL = "Search parts";
const SEARCH_ENDPOINT = "/api/search/suggest";
const SEARCH_ID = "topbar-search";

const onMarketplace = (pathname: string) => pathname === SEARCH_ACTION || pathname.startsWith(`${SEARCH_ACTION}/`);

/** The search form as it is on every page but the Marketplace: no reading of
 *  the address, so it is in the first HTML of a prerendered page and what a
 *  visitor types before the page's code arrives is kept. */
function SearchForm({ className, action = SEARCH_ACTION }: { className: string; action?: string }) {
  return (
    <form action={action} role="search" className={className} id={SEARCH_ID}>
      <SuggestingSearchField label={SEARCH_LABEL} placeholder={SEARCH_LABEL} endpoint={SEARCH_ENDPOINT} />
    </form>
  );
}

/** On the Marketplace the bar is that page's search (N-2, M-1): it shows the
 *  words being searched, and a new search keeps the category you are in and
 *  the car and filters already chosen, exactly as the page's own field does.
 *  `page` is not carried: a new search starts at page one. Keyed on the
 *  words, so clearing the search on the page clears this field too. */
function MarketplaceSearchForm({ className, pathname }: { className: string; pathname: string }) {
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const carried = [...params.entries()].filter(([key, value]) => key !== "q" && key !== "page" && value);
  return (
    <form action={pathname} role="search" className={className} id={SEARCH_ID}>
      {carried.map(([key, value], index) => (
        <input key={`${key}:${index}`} type="hidden" name={key} value={value} />
      ))}
      <SuggestingSearchField
        key={q}
        label={SEARCH_LABEL}
        placeholder={SEARCH_LABEL}
        defaultValue={q}
        endpoint={SEARCH_ENDPOINT}
        clear={q ? "search" : "text"}
      />
    </form>
  );
}

/** How far a drag has pulled the phone menu back (`dx`, 0 to minus its
 *  width), or `null` when no drag is under way. On the root, so the menu,
 *  the page it pushed and the dimming all read it (02-shell.css). */
function setDrawerPull(dx: number | null, w = 1) {
  const root = document.documentElement;
  if (dx === null) {
    root.classList.remove("drawer-drag");
    root.style.removeProperty("--drawer-pull");
    root.style.removeProperty("--drawer-k");
    return;
  }
  root.classList.add("drawer-drag");
  root.style.setProperty("--drawer-pull", `${dx}px`);
  root.style.setProperty("--drawer-k", String(1 + dx / w));
}

/** The bar's one search field. Reading the address suspends on a prerendered
 *  page, so only the Marketplace's own pages do it, inside a boundary whose
 *  fallback is the plain form. */
function BarSearch({ className, pathname }: { className: string; pathname: string }) {
  if (!onMarketplace(pathname)) return <SearchForm className={className} />;
  return (
    <Suspense fallback={<SearchForm className={className} action={pathname} />}>
      <MarketplaceSearchForm className={className} pathname={pathname} />
    </Suspense>
  );
}

/**
 * The top bar (PRD 2026-12 N-2, DESIGN.md "Layout": 64px, 56 on a phone).
 *
 * Signed in on a wide screen the side menu carries the wordmark, so the bar
 * is the one search and the furniture: cart, notifications, saved, theme.
 * Signed out it is the public header: the wordmark alone (F-2), the search,
 * Marketplace and Sell, the theme, the cart, Sign in and Join DRVN.
 *
 * On a phone (900px and down) the bar is the wordmark, the search, then
 * notifications, the cart and the menu button. The search is a button drawn
 * as the field it opens: it takes the room the icons leave and says "Search
 * parts", "Search" where that is all that fits, and is a round icon where no
 * word fits. A press opens the field over the bar. A page that draws its own
 * search (the Marketplace) has no button, so a page never shows two. Saved
 * is a row in the phone menu, a drawer from the left that the menu button
 * opens.
 */
export function LivesheetBar({
  initialNight = false,
  signedIn = true,
  cartCount = 0,
  unreadCount = 0,
  offersCount = 0,
  messagesCount = 0,
  me = null,
}: {
  initialNight?: boolean;
  signedIn?: boolean;
  /** Rendered as a badge so a filled cart is visible from anywhere. */
  cartCount?: number;
  unreadCount?: number;
  /** Offers waiting on this user: on the Selling rows in the phone menu. */
  offersCount?: number;
  /** Unread conversations: on the Messages row in the phone menu (N-5). */
  messagesCount?: number;
  /** Who is signed in, for the phone menu's head. */
  me?: ShellMember | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // The menu button does nothing until the page is live: it says so, so a
  // press is not lost without a word (round 9).
  const live = useHydrated();
  const [searching, setSearching] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const searchBtnRef = useRef<HTMLButtonElement>(null);
  // Where a drag began, how far it has pulled (dx), and how fast it was
  // last moving (v, px per ms; negative is back towards the edge).
  const drag = useRef<{ x: number; y: number; t: number; on: boolean; dx: number; v: number; w: number } | null>(null);
  const eatClick = useRef(false);
  const FOCUSABLE_SEL =
    'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

  // The root layout's inline script (src/app/layout.tsx) stamps data-theme on
  // <html> from the cookie before first paint, independently of whatever
  // `initialNight` this layout passed in (some layouts, like (legal), pass
  // none at all so they can stay static). useSyncExternalStore reads the DOM
  // truth after hydration (server snapshot = initialNight during SSR); every
  // theme switch on the page shares one store (lib/theme-turn), so the bar's,
  // the menu's and Settings' never disagree.
  const night = useNight(initialNight);

  const isActive = (href: string) => {
    // Family members overlap on prefix (/listings vs /listings/<id>), so they
    // resolve through the family matcher rather than a bare startsWith.
    const familyKey = FAMILY_HREFS[href];
    if (familyKey) return matchesFamily(pathname, familyKey);
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // The red line crosses with the other theme behind it (lib/theme-turn).
  const toggleTheme = () => turnTheme();

  // Close the menu and the phone search on navigation: the page you asked for
  // is now underneath. Adjusted during render (React's reset-on-change
  // pattern) rather than in an effect, so it never costs an extra paint.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
    setSearching(false);
  }

  // The phone search: opening it puts the caret in the field; Escape or
  // Close closes it and gives focus back to the button. The button is hidden
  // while the search is open, so focus goes back once it is shown again,
  // after the close has been drawn, never before (round 9).
  const giveBackSearch = useRef(false);
  const closeSearch = () => {
    giveBackSearch.current = true;
    setSearching(false);
  };
  useEffect(() => {
    if (searching || !giveBackSearch.current) return;
    giveBackSearch.current = false;
    searchBtnRef.current?.focus();
  }, [searching]);
  useEffect(() => {
    if (!searching) return;
    document.querySelector<HTMLInputElement>(`#${SEARCH_ID} input:not([type="hidden"])`)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      closeSearch();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [searching]);

  // Escape closes the menu; the page behind must not scroll while it is
  // over it; Tab is kept inside it; closing gives focus back to the button.
  useEffect(() => {
    if (!open) return;

    const restoreTo = menuBtnRef.current;

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key !== "Tab" || !drawerRef.current) return;

      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SEL)
      ).filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      drag.current = null;
      setDrawerPull(null);
      restoreTo?.focus();
    };
  }, [open]);

  // A drag to the left closes the menu (glasshouse.js, "drag to the left to
  // close"): the menu and the page it pushed follow the finger; past a third
  // of the way, or with a flick, it closes, otherwise it springs back. Only
  // a sideways drag counts, so the menu still scrolls up and down (the
  // drawer is `touch-action: pan-y`, and a scroll cancels the pointer).
  const onDrawerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!open || (e.pointerType === "mouse" && e.button !== 0)) return;
    const w = drawerRef.current?.getBoundingClientRect().width || 1;
    drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, on: false, dx: 0, v: 0, w };
  };
  const onDrawerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.on) {
      // Up or down first: a scroll, never a drag.
      if (Math.abs(dy) >= 8 && Math.abs(dy) > Math.abs(dx)) {
        drag.current = null;
        return;
      }
      if (Math.abs(dx) < 8) return;
      d.on = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    const next = Math.max(-d.w, Math.min(0, dx));
    // Speed from the last move, so a finger that rested before flicking
    // still flicks.
    const dt = e.timeStamp - d.t;
    if (dt > 0) d.v = (next - d.dx) / dt;
    d.t = e.timeStamp;
    d.dx = next;
    setDrawerPull(d.dx, d.w);
  };
  const onDrawerPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    // A flick: back towards the edge, faster than 300px a second, and lifted
    // within a moment of the last move.
    const flick = e.type === "pointerup" && d.dx < -24 && d.v < -0.3 && e.timeStamp - d.t < 100;
    // A drag is not a press on whatever lies under the finger.
    eatClick.current = true;
    setTimeout(() => {
      eatClick.current = false;
    }, 0);
    setDrawerPull(null);
    if (d.dx < -d.w / 3 || flick) setOpen(false);
  };

  const utilities = signedIn ? UTILITY_ROUTES : GUEST_UTILITY_ROUTES;
  const sellHref = signedIn ? SELL_HREF : SELL_SIGNUP_HREF;
  const closed = open ? undefined : -1;

  return (
    <>
      <header className={cx("topbar", searching && "is-searching")} data-signed-in={signedIn ? "true" : "false"}>
        <div className="topbar__in">
          <Link className="bar__logo topbar__brand" href={signedIn ? "/home" : "/"} aria-label="DRVN home">
            <Wordmark />
          </Link>

          {/* N-2: one search, and it finds parts. Wide screens show the
              field; a phone opens it from the button below. */}
          <BarSearch className="topbar__search" pathname={pathname} />

          {!signedIn && (
            <nav className="topbar__links" aria-label="Primary">
              <Link
                href="/marketplace"
                className={cx("topbar__link", isActive("/marketplace") && "is-here")}
                aria-current={isActive("/marketplace") ? "page" : undefined}
              >
                Marketplace
              </Link>
              <Link href={sellHref} className="topbar__link">
                Sell
              </Link>
            </nav>
          )}

          <div className="topbar__acts">
            <button
              ref={searchBtnRef}
              type="button"
              className="topbar__ico topbar__searchbtn"
              onClick={() => setSearching(true)}
              aria-expanded={searching}
              aria-controls={SEARCH_ID}
              aria-label={SEARCH_LABEL}
            >
              {/* What a phone draws: the field's grey pill, its magnifier and
                  its words. The button's name is its label, so the words
                  here are not read twice. */}
              <span className="topbar__searchfield">
                <Icon name="search" className="h-5 w-5" />
                <span className="topbar__searchword" aria-hidden="true">
                  Search<span className="topbar__searchmore"> parts</span>
                </span>
              </span>
            </button>
            {/* Guests can fill a cart and check out, so the cart is theirs
                too; notifications and saved need an account. */}
            {utilities.map((route) => {
              const badge = route.href === "/cart" ? cartCount : route.href === "/notifications" ? unreadCount : 0;
              return (
                <Link
                  key={route.href}
                  href={route.href}
                  className={cx("topbar__ico", route.href === "/saved" && "topbar__saved", isActive(route.href) && "is-here")}
                  aria-label={badge > 0 ? `${route.label} (${badge})` : route.label}
                  title={route.label}
                >
                  <Icon name={route.icon} className="h-6 w-6" />
                  {badge > 0 && (
                    <span className="topbar__count" aria-hidden="true">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  )}
                </Link>
              );
            })}
            <button
              type="button"
              className="topbar__ico topbar__theme"
              onClick={toggleTheme}
              aria-pressed={night}
              aria-label={night ? "Switch to light theme" : "Switch to dark theme"}
              title={night ? "Dark theme" : "Light theme"}
            >
              <Icon name={night ? "sun" : "moon"} className="h-6 w-6" />
            </button>
            {!signedIn && (
              <>
                <Link href="/login" className={cx("topbar__link topbar__signin", isActive("/login") && "is-here")}>
                  Sign in
                </Link>
                {/* Grey here: the page under it has its own black button.
                    Not on /signup itself, whose form is the join (7.2). */}
                {!isActive("/signup") && (
                  <ButtonLink href="/signup" className="topbar__join">
                    Join DRVN
                  </ButtonLink>
                )}
              </>
            )}
            <button
              ref={menuBtnRef}
              type="button"
              className={cx("topbar__ico topbar__menubtn", open && "is-open")}
              onClick={() => setOpen((o) => !o)}
              aria-disabled={live ? undefined : true}
              aria-expanded={open}
              aria-controls="phone-menu"
              aria-haspopup="dialog"
              aria-label={open ? "Close the menu" : "Open the menu"}
            >
              <Icon name="menu" className="h-6 w-6" />
            </button>
          </div>

          <button
            type="button"
            className="topbar__ico topbar__searchclose"
            onClick={closeSearch}
            aria-label="Close search"
          >
            <Icon name="close" className="h-6 w-6" />
          </button>
        </div>
      </header>

      {/* The phone menu: a drawer from the left that pushes the page aside
          and dims it. A press on the page, Escape, a drag to the left or a
          new page closes it. */}
      <div
        className={cx("navdrawer", open && "is-open")}
        aria-hidden={!open}
        inert={!open}
        onPointerDown={onDrawerPointerDown}
        onPointerMove={onDrawerPointerMove}
        onPointerUp={onDrawerPointerEnd}
        onPointerCancel={onDrawerPointerEnd}
        onClickCapture={(e) => {
          if (!eatClick.current) return;
          e.preventDefault();
          e.stopPropagation();
        }}
        onDragStart={(e) => e.preventDefault()}
      >
        <div className="navdrawer__scrim" onClick={() => setOpen(false)} />
        <div
          className="navdrawer__panel"
          id="phone-menu"
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          {/* One row at the top: who you are (or the DRVN mark), then the
              menu's own way out. Close is for a touch screen reader that
              can't reach the bar's button behind the menu; closing gives
              focus back to that button (the effect above). */}
          <div className="navdrawer__head">
            {signedIn && me ? (
              <Link href="/profile" className="navdrawer__me" tabIndex={closed} prefetch={open ? null : false}>
                <Avatar size="sm" src={me.avatarUrl} name={me.name} />
                <b>{me.name}</b>
              </Link>
            ) : (
              <Link href={signedIn ? "/home" : "/"} className="bar__logo navdrawer__brand" tabIndex={closed}>
                <Wordmark />
              </Link>
            )}
            <button type="button" className="topbar__ico navdrawer__ico" onClick={() => setOpen(false)} aria-label="Close the menu" tabIndex={closed}>
              <Icon name="close" className="h-6 w-6" />
            </button>
          </div>

          {!signedIn && (
            <div className="navdrawer__acts">
              <ButtonLink href="/signup" variant="live" tabIndex={closed}>
                Join DRVN
              </ButtonLink>
              <ButtonLink href={SELL_SIGNUP_HREF} tabIndex={closed}>
                Sell my parts
              </ButtonLink>
            </div>
          )}

          <nav className="navdrawer__list" aria-label="All sections">
            {(signedIn
              ? MENU_ROUTES
              : [
                  { kind: "route" as const, href: "/marketplace", label: "Marketplace", note: "", icon: "market" as const },
                  { kind: "route" as const, href: "/cart", label: "Cart", note: "", icon: "cart" as const },
                  { kind: "route" as const, href: "/login", label: "Sign in", note: "", icon: "user" as const },
                ]
            ).map((entry) => {
              const here = isActive(entry.href);
              const child = "child" in entry && entry.child && entry.href !== "/selling";
              const badge = entry.href === "/offers" ? offersCount : entry.href === "/messages" ? messagesCount : 0;
              return (
                <Link
                  key={entry.href}
                  href={entry.href}
                  className={cx("navrow", child && "navrow--child", here && "is-here")}
                  aria-current={here ? "page" : undefined}
                  aria-label={
                    badge > 0
                      ? entry.href === "/messages"
                        ? `${entry.label}, ${badge} conversation${badge === 1 ? "" : "s"} with unread messages`
                        : `${entry.label}, ${badge} needing your attention`
                      : undefined
                  }
                  tabIndex={closed}
                  // The closed menu stays in the document, so its rows would
                  // be prefetched on every page view; they prefetch once open.
                  prefetch={open ? null : false}
                >
                  {!child && <Icon name={entry.icon} className="navrow__ico" />}
                  <span className="navrow__label">{entry.label}</span>
                  {badge > 0 && (
                    <span className="navrow__count" aria-hidden="true">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* The foot never scrolls (the list above it does), so the theme,
              and Sign out when signed in, are always on screen. The moon is
              the members' only theme control (DESIGN.md), the same button as
              the bar's on a desktop. List a part is in the bar at the bottom,
              so it is not here. */}
          <div className="navdrawer__foot">
            {signedIn && (
              <form action="/logout" method="post">
                {/* Settings says the same words. */}
                <button type="submit" className="navrow navrow--quiet" tabIndex={closed}>
                  <span className="navrow__label">Sign out</span>
                </button>
              </form>
            )}
            <button
              type="button"
              className="topbar__ico navdrawer__ico"
              onClick={toggleTheme}
              aria-pressed={night}
              aria-label={night ? "Switch to light theme" : "Switch to dark theme"}
              title={night ? "Dark theme" : "Light theme"}
              tabIndex={closed}
            >
              <Icon name={night ? "sun" : "moon"} className="h-6 w-6" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/** One column of a site footer: a grey label over its links. */
export type FootColumn = { label: string; links: { href: string; label: string }[] };

/**
 * The footer under a page: DRVN, and the links that page needs.
 *
 * With `columns` it is the site's footer (the front door, the legal pages):
 * the columns of links side by side (two across on a phone), then `left`
 * and `right` on the ruled line under them. On a phone each link is a full
 * touch target tall. A link goes only to a page that exists.
 */
export function Foot({
  left,
  right,
  columns,
}: {
  left: string;
  right?: React.ReactNode;
  columns?: FootColumn[];
}) {
  if (columns?.length) {
    return (
      <footer className="foot foot--columns">
        <nav className="foot__cols" aria-label="Site">
          {columns.map((column) => (
            <div key={column.label} className="foot__col">
              <SectionLabel as="p">{column.label}</SectionLabel>
              <ul className="foot__links">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="foot__link" prefetch={false}>
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="foot__base">
          <SectionLabel>{left}</SectionLabel>
          {right ? <SectionLabel>{right}</SectionLabel> : null}
        </div>
      </footer>
    );
  }
  return (
    <footer className="foot">
      <SectionLabel>{left}</SectionLabel>
      {right ? <SectionLabel>{right}</SectionLabel> : null}
    </footer>
  );
}
