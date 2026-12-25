"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { StreamedShellCounts, type ShellCounts } from "./streamed-shell-counts";

import { cx } from "@/lib/format";
import { BottomNav, type BottomNavItem } from "./bottom-nav";
import { Icon } from "./icons";
import { ButtonLink } from "./button";
import { Avatar } from "./primitives";
import { ChosenPiece } from "./chosen-piece";
import { Wordmark } from "./wordmark";
import { LivesheetBar, type ShellMember } from "./livesheet-bar";
import { SidePanelProvider } from "./side-panel";
import {
  BOTTOM_NAV,
  BOTTOM_NAV_PUBLIC,
  bottomNavActive,
  bottomNavHiddenOn,
  FAMILY_HREFS,
  isSellingFamily,
  matchesFamily,
  PRIMARY_NAV,
  SELL_HREF,
  type NavEntry,
} from "./nav-routes";

/**
 * The side menu (PRD 2026-12 N-1; DESIGN.md "Layout": 232px, or 72 folded).
 * Signed in, from 901px; a phone has the bottom bar and the phone menu
 * instead. From 901 to 1180px it is always folded; wider, it is open unless
 * the member folded it (the `ls-rail` cookie).
 *
 * Every row is a pill and the page you are on is the black one. The black is
 * one piece (ChosenPiece) that travels to the new row when you change page.
 *
 * Selling is a section: the row is a real link to /selling, with a chevron
 * beside it for the management rows (My listings, Offers, Orders, Payouts).
 * They unfold on the selling pages and fold elsewhere; a tap overrides that
 * until the reader moves between selling and other pages. Folded (or in the
 * 72px menu) the Selling row stands in for them, black while you are on one,
 * and carries the Offers count.
 *
 * There is no Agent row (PRD 2026-12 N-1, AG-8): the agent is opened from
 * the Selling page.
 */
function AppRail({
  open,
  onToggle,
  offersCount = 0,
  messagesCount = 0,
  me = null,
}: {
  open: boolean;
  onToggle: () => void;
  /** Offers waiting on this user, on the Offers row (and on Selling, folded). */
  offersCount?: number;
  /** Conversations with something unread (N-5). A count, not a dot. */
  messagesCount?: number;
  /** Who is signed in, named at the foot. */
  me?: ShellMember | null;
}) {
  const pathname = usePathname();
  const familyHere = isSellingFamily(pathname);
  // null = follow the route (unfolded on selling pages, folded elsewhere);
  // a tap overrides that until the reader crosses into or out of the family.
  const [mktChoice, setMktChoice] = useState<boolean | null>(null);
  const [choiceFamily, setChoiceFamily] = useState(familyHere);
  if (choiceFamily !== familyHere) {
    setChoiceFamily(familyHere);
    setMktChoice(null);
  }
  const mktOpen = mktChoice ?? familyHere;
  const isActive = (href: string) => {
    // Family members overlap on prefix (/listings vs /listings/<id>), so they
    // resolve through the family matcher rather than a bare startsWith.
    const familyKey = FAMILY_HREFS[href];
    if (familyKey) return matchesFamily(pathname, familyKey);
    return pathname === href || pathname.startsWith(`${href}/`);
  };
  const kids = PRIMARY_NAV.filter(
    (e): e is Extract<NavEntry, { kind: "route" }> => e.kind === "route" && Boolean(e.child) && e.href !== "/selling"
  );
  const count = (n: number) => (n > 9 ? "9+" : String(n));

  const row = (entry: Extract<NavEntry, { kind: "route" }>, extra?: string, badge = 0, badgeLabel?: string) => {
    const here = isActive(entry.href);
    return (
      <Link
        key={entry.href}
        href={entry.href}
        className={cx("railrow", extra)}
        aria-current={here ? "page" : undefined}
        title={open ? undefined : entry.label}
        aria-label={badge > 0 ? badgeLabel : undefined}
      >
        <span className="railrow__ico" aria-hidden="true">
          <Icon name={entry.icon} className="h-5 w-5" />
          {/* The folded menu has no room for a count, so it keeps the dot. */}
          {badge > 0 && <span className="railrow__dot" />}
        </span>
        <span className="railrow__label">{entry.label}</span>
        {badge > 0 && (
          <span className="railrow__count" aria-hidden="true">
            {count(badge)}
          </span>
        )}
      </Link>
    );
  };

  return (
    <aside className="rail" aria-label="Sections">
      <div className="rail__head">
        <Link href="/home" className="rail__logo" aria-label="DRVN home">
          <Wordmark />
        </Link>
        <button
          type="button"
          className="railtoggle"
          onClick={onToggle}
          aria-pressed={!open}
          aria-label={open ? "Fold the menu" : "Unfold the menu"}
          title={open ? "Fold the menu" : "Unfold the menu"}
        >
          <Icon name="rail" className="h-5 w-5" />
        </button>
      </div>

      <nav className={cx("rail__rows", mktOpen && "is-unfolded")}>
        <ChosenPiece remember="rail" />
        {PRIMARY_NAV.flatMap((entry) => {
          if (entry.kind === "group") {
            const held = !mktOpen ? offersCount : 0;
            const parent = PRIMARY_NAV.find(
              (e): e is Extract<NavEntry, { kind: "route" }> => e.kind === "route" && e.href === "/selling"
            )!;
            return [
              row(
                parent,
                cx("railrow--family", familyHere && !matchesFamily(pathname, "selling") && "is-holding"),
                held,
                `Selling, ${held} needing your attention`
              ),
              <button
                key="selling-fold"
                type="button"
                className={cx("railfold", mktOpen && "is-open")}
                onClick={() => setMktChoice(!mktOpen)}
                aria-expanded={mktOpen}
                aria-label={mktOpen ? "Fold the Selling section" : "Unfold the Selling section"}
              >
                <Icon name="back" className="h-4 w-4" />
              </button>,
              ...kids.map((kid) =>
                row(kid, "railrow--child", kid.href === "/offers" ? offersCount : 0, `${kid.label}, ${offersCount} needing your attention`)
              ),
            ];
          }
          // Family children are drawn with their section above.
          if (entry.child) return [];
          return [
            row(
              entry,
              undefined,
              entry.href === "/messages" ? messagesCount : 0,
              `${entry.label}, ${messagesCount} conversation${messagesCount === 1 ? "" : "s"} with unread messages`
            ),
          ];
        })}
      </nav>

      <div className="rail__foot">
        {me && (
          <Link href="/profile" className="rail__me" aria-label={`Your profile, ${me.name}`} title={open ? undefined : me.name}>
            <Avatar size="s" src={me.avatarUrl} name={me.name} />
            <span className="rail__me-name">{me.name}</span>
          </Link>
        )}
        {/* Sign out on a computer, under who is signed in, as the phone's
            menu has it at its foot (walk-through 12). Settings says the
            same words. */}
        <form action="/logout" method="post">
          <button type="submit" className="railrow rail__out" title={open ? undefined : "Sign out"}>
            <span className="railrow__ico" aria-hidden="true">
              <Icon name="sign-out" className="h-5 w-5" />
            </span>
            <span className="railrow__label">Sign out</span>
          </button>
        </form>
        {/* The frame's one filled action (PRD 2026-12 N-3). On a phone the
            bottom bar's centre item is the same action. */}
        <ButtonLink href={SELL_HREF} variant="live" className="rail__cta" title="List a part">
          <Icon name="plus" className="h-5 w-5" />
          <span className="rail__cta-full">List a part</span>
        </ButtonLink>
      </div>
    </aside>
  );
}

/**
 * The bottom bar's items for a viewer (PRD 2026-12 N-7). Signed in: Home ·
 * Search (the Marketplace) · List a part · Garage · Messages, with the
 * unread count on Messages. Signed out: Search · Sell · Join. Exported for
 * its test.
 */
export function bottomNavItems({
  signedIn,
  pathname,
  messagesCount = 0,
}: {
  signedIn: boolean;
  pathname: string;
  messagesCount?: number;
}): BottomNavItem[] {
  return (signedIn ? BOTTOM_NAV : BOTTOM_NAV_PUBLIC).map((route) => {
    const unread = route.href === "/messages" ? messagesCount : 0;
    return {
      href: route.href,
      label: route.label,
      icon: route.icon,
      primary: route.primary,
      active: bottomNavActive(pathname, route.match ?? route.href),
      // A dot, not a count (N-4): the Messages page and the rail say how many.
      badge: unread,
      badgeLabel:
        unread > 0 ? `${route.label}, ${unread} conversation${unread === 1 ? "" : "s"} with unread messages` : undefined,
    };
  });
}

function ShellBottomNav({ signedIn, messagesCount = 0 }: { signedIn: boolean; messagesCount?: number }) {
  const pathname = usePathname();
  return (
    <BottomNav
      items={bottomNavItems({ signedIn, pathname, messagesCount })}
      hidden={bottomNavHiddenOn(pathname)}
    />
  );
}

export function AppShell({
  signedIn,
  initialNight,
  initialRailOpen,
  initialMktOpen = true,
  me = null,
  cartCount = 0,
  unreadCount = 0,
  offersCount = 0,
  messagesCount = 0,
  children,
  counts,
  aside,
  initialPanel = null,
}: {
  signedIn: boolean;
  initialNight: boolean;
  initialRailOpen: boolean;
  /** Deprecated and unread: the Selling section follows the page (AppRail). */
  initialMktOpen?: boolean;
  /** Who is signed in: named at the side menu's foot and the phone menu's head. */
  me?: ShellMember | null;
  cartCount?: number;
  unreadCount?: number;
  /** Offers waiting on this user — badges the Offers row in the rail and index. */
  offersCount?: number;
  /** Conversations with something unread — badges Messages (N-5). */
  messagesCount?: number;
  children: ReactNode;
  counts?: Promise<ShellCounts>;
  /** Side panels beside the page on desktop (SidePanel), e.g. the agent. */
  aside?: ReactNode;
  /** The panel open before this render (the `ls-panel` cookie), so it renders open. */
  initialPanel?: string | null;
}) {
  void initialMktOpen;
  const [railOpen, setRailOpen] = useState(initialRailOpen);

  const toggleRail = () => {
    const next = !railOpen;
    setRailOpen(next);
    document.cookie = `ls-rail=${next ? "open" : "closed"}; path=/; max-age=31536000; SameSite=Lax`;
  };

  const renderRail = (values: ShellCounts) => (
    <AppRail open={railOpen} onToggle={toggleRail} offersCount={values.offersCount} messagesCount={values.messagesCount} me={values.me ?? me} />
  );
  const renderBar = (values: ShellCounts) => (
    <LivesheetBar initialNight={initialNight} signedIn={signedIn} {...values} me={values.me ?? me} />
  );
  const initialCounts = { cartCount, unreadCount, offersCount, messagesCount };

  return (
    <SidePanelProvider initialOpen={aside ? initialPanel : null}>
    <div
      className="shell"
      data-signed-in={signedIn ? "true" : "false"}
      data-rail={railOpen ? "open" : "closed"}
    >
      {/* First tab stop: keyboard users skip the rail and bar entirely. */}
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      {signedIn && (
        counts ? <Suspense fallback={renderRail(initialCounts)}>
          <StreamedShellCounts counts={counts}>{renderRail}</StreamedShellCounts>
        </Suspense> : renderRail(initialCounts)
      )}
      <div className="shell__body">
        {counts ? <Suspense fallback={renderBar(initialCounts)}>
          <StreamedShellCounts counts={counts}>{renderBar}</StreamedShellCounts>
        </Suspense> : renderBar(initialCounts)}
        <main id="main" className="min-w-0">{children}</main>
      </div>
      {/* Its own boundary, for the reason below: a panel that reads the
          pathname (the agent's stands down on /agent) must not make the
          shell render twice while the page streams. */}
      {aside && <Suspense fallback={null}>{aside}</Suspense>}
      {/* Its own boundary: reading the pathname here, at the shell's top,
          made the whole shell render twice while the page streamed (two
          copies of the bar's search before hydration). The rail reads it
          inside the counts boundary for the same reason. */}
      <Suspense fallback={null}>
        {counts ? (
          <Suspense fallback={<ShellBottomNav signedIn={signedIn} messagesCount={messagesCount} />}>
            <StreamedShellCounts counts={counts}>
              {(values) => <ShellBottomNav signedIn={signedIn} messagesCount={values.messagesCount} />}
            </StreamedShellCounts>
          </Suspense>
        ) : (
          <ShellBottomNav signedIn={signedIn} messagesCount={messagesCount} />
        )}
      </Suspense>
    </div>
    </SidePanelProvider>
  );
}
