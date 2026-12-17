"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useRef, useSyncExternalStore, type ReactNode } from "react";

import { ChosenPiece, FilterCount, FilterGroup, FilterLink, Pressable, Wordmark } from "@/components/ui";
import { Icon, type IconName } from "@/components/ui/icons";
import type { NavCounts } from "@/lib/admin/queries";

const CanAct = createContext(true);

/** Whether this login can act. A view-only login sees no controls; every
 *  action still checks the role on the server (src/lib/admin/actions.ts). */
export function useCanAct() {
  return useContext(CanAct);
}

/** Sets whether the pages inside can act (ConsoleFrame does, from the role). */
export function CanActScope({ canAct, children }: { canAct: boolean; children: ReactNode }) {
  return <CanAct.Provider value={canAct}>{children}</CanAct.Provider>;
}

type ConsoleRoute = { href: string; label: string; icon: IconName; waits?: keyof NavCounts };

const LINKS: ConsoleRoute[] = [
  { href: "/admin", label: "Overview", icon: "gauge" },
  { href: "/admin/cases", label: "Cases", icon: "book" },
  { href: "/admin/disputes", label: "Disputes", icon: "scale", waits: "disputes" },
  { href: "/admin/orders", label: "Orders", icon: "box" },
  { href: "/admin/listings", label: "Listings", icon: "sell" },
  { href: "/admin/users", label: "Users", icon: "user" },
  { href: "/admin/reports", label: "Reports", icon: "flag", waits: "reports" },
  { href: "/admin/copyright", label: "Copyright", icon: "flag" },
  { href: "/admin/payments", label: "Payments", icon: "card", waits: "money" },
  { href: "/admin/agent", label: "Agent", icon: "gauge" },
  { href: "/admin/products", label: "Products", icon: "box", waits: "products" },
  { href: "/admin/audit", label: "Audit", icon: "book" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

/** The console section a path is in ("Disputes" for /admin/disputes/x), for
 *  a page that has no head of its own to name it (the error page). */
export function consoleSection(pathname: string): string {
  const match = LINKS.filter((link) => pathname === link.href || pathname.startsWith(`${link.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  return match?.label ?? "Console";
}

/**
 * The console's frame: the member app's, with the console's sections. Wide,
 * the side menu (the page you are on the black pill, a count on the four
 * sections that wait for someone, the name and role, Back to DRVN and Sign
 * out at its foot). On a phone the wordmark and "Console" stay at the top
 * and only the row of pills beside them scrolls; the name, the theme, Back to
 * DRVN and Sign out sit at the foot of the page. A count is only ever the
 * number of things waiting on a person, so no count means a clear queue.
 */
export function ConsoleFrame({
  counts,
  who,
  role,
  email,
  initialNight = false,
  children,
}: {
  counts: NavCounts;
  who: string;
  role: "admin" | "viewer";
  email?: string;
  initialNight?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const here = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  // The root layout stamps data-theme from the cookie before first paint, so
  // the DOM is the truth; the cookie is the one the member app reads.
  const listeners = useRef(new Set<() => void>());
  const subscribe = useCallback((cb: () => void) => {
    const set = listeners.current;
    set.add(cb);
    return () => set.delete(cb);
  }, []);
  const night = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === "dark", () => initialNight);
  const toggleTheme = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "day" : "night";
    if (next === "night") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    document.cookie = `ls-theme=${next}; path=/; max-age=31536000; SameSite=Lax`;
    listeners.current.forEach((cb) => cb());
  };

  const waiting = (route: ConsoleRoute) => (route.waits ? counts[route.waits] : 0);
  const roleSaid = role === "viewer" ? "view only" : "admin";
  const theme = (
    <Pressable
      type="button"
      className="railtoggle"
      onClick={toggleTheme}
      aria-pressed={night}
      aria-label={night ? "Switch to light theme" : "Switch to dark theme"}
      title={night ? "Dark theme" : "Light theme"}
    >
      <Icon name={night ? "moon" : "sun"} className="h-5 w-5" />
    </Pressable>
  );
  const leave = (
    <>
      <Link href="/home" className="railrow">
        <span className="railrow__ico" aria-hidden="true">
          <Icon name="back" className="h-5 w-5" />
        </span>
        <span className="railrow__label">Back to DRVN</span>
      </Link>
      {/* The member app's sign-out: a form POST to /logout. */}
      <form action="/logout" method="post">
        <Pressable type="submit" className="railrow w-full">
          <span className="railrow__ico" aria-hidden="true" />
          <span className="railrow__label">Sign out</span>
        </Pressable>
      </form>
    </>
  );

  return (
    <div className="console">
      <aside className="rail" aria-label="Console">
        <div className="rail__head">
          <Link href="/admin" className="rail__logo">
            <Wordmark />
            <span className="console__name">Console</span>
          </Link>
          {theme}
        </div>
        <nav className="rail__rows" aria-label="Console sections">
          <ChosenPiece remember="console" />
          {LINKS.map((route) => {
            const n = waiting(route);
            return (
              <Link
                key={route.href}
                href={route.href}
                className="railrow"
                aria-current={here(route.href) ? "page" : undefined}
                aria-label={n === null ? `${route.label}, count unavailable` : n > 0 ? `${route.label}, ${n} waiting` : undefined}
              >
                <span className="railrow__ico" aria-hidden="true">
                  <Icon name={route.icon} className="h-5 w-5" />
                </span>
                <span className="railrow__label">{route.label}</span>
                {n === null ? (
                  <span className="railrow__count" aria-hidden="true">?</span>
                ) : n > 0 ? (
                  <span className="railrow__count" aria-hidden="true">{n > 99 ? "99+" : n}</span>
                ) : null}
              </Link>
            );
          })}
        </nav>
        <div className="rail__foot">
          <p className="console__who" title={email}>
            <b>{who}</b> · {roleSaid}
          </p>
          {leave}
        </div>
      </aside>

      <div className="console__top">
        <Link href="/admin" className="console__mark">
          <Wordmark />
          <span className="console__name">Console</span>
        </Link>
        <FilterGroup as="nav" ariaLabel="Console sections" scroll className="console__pills">
          {LINKS.map((route) => {
            const n = waiting(route);
            const on = here(route.href);
            return (
              <FilterLink key={route.href} href={route.href} selected={on} aria-current={on ? "page" : undefined}>
                {route.label}
                {n === null ? (
                  <FilterCount live role="img" aria-label="Count unavailable">?</FilterCount>
                ) : n > 0 ? (
                  <FilterCount live role="img" aria-label={`${n} waiting`}>{n}</FilterCount>
                ) : null}
              </FilterLink>
            );
          })}
        </FilterGroup>
      </div>

      <div className="console__body">
        <CanActScope canAct={role === "admin"}>{children}</CanActScope>
        <div className="console__foot">
          <p className="console__who" title={email}>
            <b>{who}</b> · {roleSaid}
          </p>
          {theme}
          {leave}
        </div>
      </div>
    </div>
  );
}
