import { isSessionCookie } from "@/lib/http/page-cache";

/**
 * The session this browser holds now, as its cookies have it, to compare
 * with an earlier one: the same, or not. Read at once and with nothing
 * loaded, so it is true at the moment of a tap, however the account changed:
 * in another tab, in a window beside this one, by a sign-in on the server.
 * A renewed session is another one too, which costs what was kept, no more.
 * Never who it is: only the server says that. Null when there is none, or
 * the browser shows none.
 */
export function sessionMark(): string | null {
  if (typeof document === "undefined") return null;
  const held = document.cookie
    .split("; ")
    .filter((pair) => isSessionCookie(pair.slice(0, pair.indexOf("="))) && pair.indexOf("=") < pair.length - 1);
  return held.length ? held.sort().join("; ") : null;
}
