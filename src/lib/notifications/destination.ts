/**
 * Where opening a notification leads. A notice stores the address it pointed
 * at when it was written; pages that no longer exist would answer "not
 * found", so a notice for one opens the notifications list instead (PRD
 * 2026-12 W-7: the addresses are not redirected anywhere else).
 */

/** Addresses the product has removed: a post, under its own address or a car's. */
const REMOVED_PAGES = [/^\/posts\/[^/]+/, /^\/cars\/[^/]+\/activity(\/|$)/];

export const NOTIFICATIONS_PATH = "/notifications";

export function notificationDestination(href: string | null | undefined): string {
  // Only a path on this site: never another origin ("//host" is one too).
  if (!href || !href.startsWith("/") || href.startsWith("//")) return NOTIFICATIONS_PATH;
  const path = href.split(/[?#]/, 1)[0];
  if (REMOVED_PAGES.some((pattern) => pattern.test(path))) return NOTIFICATIONS_PATH;
  return href;
}
