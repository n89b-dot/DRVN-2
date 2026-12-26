/**
 * The register — one description of DRVN's navigation, read by the desktop
 * rail, the mobile index, the phone's bottom bar and the Selling family
 * subnav.
 *
 * The IA (brief §J, decision recorded in /docs/implementation): Marketplace
 * is where people discover and buy — one top-level surface. Selling is where
 * sellers operate — a family of five (Overview → what I'm selling → what's
 * being negotiated → what actually sold → where the money stands). Orders
 * carries purchases too; it lives with Selling because that's where its
 * operational weight is, while buyers keep reaching their orders from Home,
 * notifications and receipts. The family is a grouping in the navigation,
 * not a tab component.
 */

import { authHref, authReturnTo } from "@/lib/auth-intent";

import type { IconName } from "./icons";

export type NavRoute = { href: string; label: string; note: string; icon: IconName };

/** The Marketplace's name in the navigation (Neil, 24 Dec 2026): the side
 *  menu, the phone's bar of icons and the phone's menu call it "Search",
 *  under a magnifier, because searching is what you go there to do. The
 *  page, its address, the browser tab and the links back to it are still
 *  the Marketplace. */
export const MARKETPLACE_NAV_LABEL = "Search";

/** The Selling family, in operating order. Index 0 is the family's home. */
export const SELLING_FAMILY: NavRoute[] = [
  { href: "/selling", label: "Selling", note: "Your shop at a glance — what needs you first", icon: "sell" },
  // "My listings", not "Listings": the register sits beside a public
  // Marketplace full of listings, and the possessive is what tells a seller
  // this is *their* stock. The route stays /listings.
  { href: "/listings", label: "My listings", note: "Views, watchers and offers on what you're selling", icon: "box" },
  { href: "/offers", label: "Offers", note: "Offers you've received and made, and their threads", icon: "scale" },
  { href: "/orders", label: "Orders", note: "Purchases and sales, tracked to delivery", icon: "gauge" },
  { href: "/payouts", label: "Payouts", note: "What you've earned and where it stands", icon: "card" },
];

export type FamilyKey = "selling" | "marketplace" | "listings" | "offers" | "orders" | "payouts";

export const FAMILY_KEYS: FamilyKey[] = [
  "selling",
  "marketplace",
  "listings",
  "offers",
  "orders",
  "payouts",
];

/** Family member for a top-level href, for nav surfaces that walk the register. */
export const FAMILY_HREFS: Record<string, FamilyKey> = {
  "/selling": "selling",
  "/marketplace": "marketplace",
  "/listings": "listings",
  "/offers": "offers",
  "/orders": "orders",
  "/payouts": "payouts",
};

/**
 * Whether a pathname belongs to one family member. `/listings` (the seller's
 * register) and `/listings/<id>` (a public part sheet) share a prefix but are
 * different surfaces, so they're separated explicitly rather than by
 * `startsWith`: a part sheet is where an offer starts, so it reads as
 * Marketplace, while the seller's edit view reads as Listings.
 */
export function matchesFamily(pathname: string, key: FamilyKey): boolean {
  switch (key) {
    case "listings":
      return pathname === "/listings" || /^\/listings\/[^/]+\/edit$/.test(pathname);
    case "marketplace":
      return (
        pathname === "/marketplace" ||
        pathname.startsWith("/marketplace/") ||
        /^\/listings\/[^/]+$/.test(pathname)
      );
    default: {
      const base = `/${key}`;
      return pathname === base || pathname.startsWith(`${base}/`);
    }
  }
}

/** True when `pathname` sits anywhere inside the Selling family. */
export function isSellingFamily(pathname: string): boolean {
  return SELLING_FAMILY.some((route) => matchesFamily(pathname, FAMILY_HREFS[route.href]));
}

/** True when `pathname` is a marketplace (discovery) surface. */
export function isMarketplaceFamily(pathname: string): boolean {
  return matchesFamily(pathname, "marketplace");
}

/**
 * A rail/index entry. `group` rows are section headings for the routes that
 * follow them — never links, so a child is always one interaction away.
 */
export type NavEntry =
  | ({ kind: "route" } & NavRoute & { child?: boolean })
  | { kind: "group"; label: string; note: string };

/**
 * Signed-in register, in rail/index order (PRD 2026-12 N-1): Home,
 * Search (the Marketplace), Garage, then Selling, Messages, Profile — then Settings, which
 * is account plumbing rather than a place you go. There is no Explore and no
 * Agent row: the agent is opened from Selling (AG-8).
 *
 * Garage sits above the Selling family because the car is the middle of the
 * product: your cars are a daily destination, while Selling is a workspace
 * you enter when you have something to run. The five Selling children stay
 * expanded beneath their group heading so none of them costs a second click.
 */
export const PRIMARY_NAV: NavEntry[] = [
  { kind: "route", href: "/home", label: "Home", note: "Parts for your cars and from sellers you follow", icon: "home" },
  { kind: "route", href: "/marketplace", label: MARKETPLACE_NAV_LABEL, note: "Used parts off modified cars", icon: "search" },
  { kind: "route", href: "/garage", label: "Garage", note: "Your cars and their builds", icon: "garage" },
  {
    kind: "group",
    label: "Selling",
    note: "Your shop: stock, offers, orders, payouts",
  },
  ...SELLING_FAMILY.map((route) => ({ kind: "route" as const, ...route, child: true })),
  { kind: "route", href: "/messages", label: "Messages", note: "Every order and offer thread, in one list", icon: "comment" },
  { kind: "route", href: "/profile", label: "Profile", note: "How buyers and sellers see you", icon: "user" },
  { kind: "route", href: "/settings", label: "Settings", note: "Account, notifications and payments", icon: "settings" },
];

/**
 * Flat register — kept because the docs site and older call sites describe
 * navigation as a single ordered list of routes.
 */
export const BAR_ROUTES: NavRoute[] = PRIMARY_NAV.filter(
  (entry): entry is Extract<NavEntry, { kind: "route" }> => entry.kind === "route"
);

/**
 * Signed-out visitors get the one public surface. Selling surfaces are
 * account management, not pages with a signed-out reading, so they are never
 * advertised here.
 */
export const PUBLIC_ROUTES: NavRoute[] = [
  { href: "/marketplace", label: "Marketplace", note: "Parts for modified cars", icon: "search" },
];

/** Where "List a part" goes: the sell form. */
export const SELL_HREF = "/sell";

/**
 * Where a signed-out "Sell" goes: sign-up, coming back to the sell form with
 * the intent on it (src/lib/auth-intent.ts, the same return path every other
 * signed-out action uses).
 */
export const SELL_SIGNUP_HREF = authHref("/signup", authReturnTo(SELL_HREF, "sell"));

/**
 * A bottom-bar item. `primary` marks the bar's one filled item (N-3, N-4);
 * `match` is the address the item lights up on when that is not its `href`.
 */
export type BottomNavRoute = NavRoute & { primary?: boolean; match?: string };

/**
 * The phone tab bar (BottomNav, 900px and down; PRD 2026-12 N-7): Home ·
 * Search (the Marketplace) · List a part · Garage · Messages. "List a part" sits in the
 * centre and is the one filled item; Messages carries a dot when something is
 * unread. Profile, notifications and the cart stay in the top bar; the rest of
 * the register stays in the index menu. There is no Agent tab: the agent is
 * opened from Selling.
 */
export const BOTTOM_NAV: BottomNavRoute[] = [
  { href: "/home", label: "Home", note: "Parts for your cars and from sellers you follow", icon: "home" },
  { href: "/marketplace", label: MARKETPLACE_NAV_LABEL, note: "Used parts off modified cars", icon: "search" },
  { href: SELL_HREF, label: "List a part", note: "Put a part up for sale", icon: "plus", primary: true },
  { href: "/garage", label: "Garage", note: "Your cars and their builds", icon: "garage" },
  { href: "/messages", label: "Messages", note: "Every order and offer thread, in one list", icon: "comment" },
];

/**
 * Signed out (N-4): Search (the Marketplace) · Sell · Join. Sell opens sign-up and comes
 * back to the sell form; it is the filled item here too.
 */
export const BOTTOM_NAV_PUBLIC: BottomNavRoute[] = [
  { href: "/marketplace", label: MARKETPLACE_NAV_LABEL, note: "Used parts off modified cars", icon: "search" },
  { href: SELL_SIGNUP_HREF, label: "Sell", note: "Join, then list a part", icon: "plus", primary: true, match: SELL_HREF },
  { href: "/signup", label: "Join", note: "Create an account", icon: "user" },
];

/**
 * The only screens without the bar (PRD N-7): checkout and the sell form.
 * Each is the whole task, and the bar would be one tap away from abandoning
 * it. Editing a listing is the sell form on a part that exists. Everywhere
 * else the bar stays, and a page's own bottom surface (a purchase bar, a
 * conversation's reply box) sits above it: see `.bnav` in 02-shell.css.
 */
export function bottomNavHiddenOn(pathname: string): boolean {
  return (
    pathname.startsWith("/checkout") ||
    // Paying for an accepted offer is a checkout too.
    /^\/orders\/[^/]+\/checkout(\/|$)/.test(pathname) ||
    pathname === "/sell" ||
    pathname.startsWith("/sell/") ||
    /^\/listings\/[^/]+\/edit$/.test(pathname)
  );
}

/** Which bar item a pathname belongs to. `href` is the item's `match ?? href`. */
export function bottomNavActive(pathname: string, href: string): boolean {
  if (href === "/marketplace") return matchesFamily(pathname, "marketplace");
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The widest screen that gets the phone's frame (the top bar's icons, the
 * phone menu and the bar of icons at the bottom); one pixel wider the side
 * menu appears, folded. The stylesheet's frame rules (02-shell.css, and the
 * three page rules that switch with it) are held to this number by
 * `src/app/styles/frame-width.test.ts`.
 */
export const PHONE_FRAME_MAX = 900;
export const PHONE_FRAME_QUERY = `(max-width: ${PHONE_FRAME_MAX}px)`;
