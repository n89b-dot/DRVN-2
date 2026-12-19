/**
 * Arrive (DESIGN.md, Movement): you come to a section from another one,
 * and what is on the first screen rises into place, top first, at most six
 * steps, 40ms apart (`--t-arrive`, `--t-arrive-step`, `--rise-s`).
 *
 * Whether a page arrives is settled once for each visit, the first time a
 * block asks:
 *
 * - only a move made inside the app (a link, a redirect), never the first
 *   load of the document, a refresh or a Back/Forward;
 * - only from another section (`/orders` to `/offers`, not `/orders` to
 *   `/orders/12`, and never a tab, a filter or a search, which keep the
 *   page);
 * - never the staff console, signing in or up, or the legal pages;
 * - never a part reached from its card, whose photo is already moving
 *   (SharedPhoto).
 *
 * With reduce motion on, nothing arrives: the page is a plain cut.
 *
 * Blocks that ask during the same commit are gathered, put in document
 * order, and the ones on the first screen rise; a block inside another that
 * rises goes with it. Anything that mounts later on the same visit (a sheet,
 * a page of results) is still.
 */

import { lessMovement } from "./less-movement";

/** Sections that never arrive: the staff console, auth and the legal pages. */
const STILL =
  /^\/(admin|login|signup|callback|confirm|logout|onboarding|account-deletion|admin-verify|email-change|terms|privacy|fees|protection|copyright|docs)(\/|$)/;

/** The staff console moves only to press, choose, narrow, say and tick
 *  (DESIGN.md): a shared piece that would also rise asks this first. */
export function onStaffConsole(): boolean {
  return /^\/admin(\/|$)/.test(window.location.pathname);
}

/** How long a visit counts as arriving after it is first asked about. */
const WINDOW = 400;

type Visit = { path: string; arrives: boolean; at: number };

let visit: Visit | null = null;
let poppedAt = -Infinity;
let fromCardAt = -Infinity;
let listening = false;

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  // Back and Forward are history moves: they never arrive.
  window.addEventListener("popstate", () => {
    poppedAt = performance.now();
  });
  // A part opened from its card: its photo already moves (SharedPhoto).
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target as Element | null;
      if (target?.closest?.(".partcard")) fromCardAt = performance.now();
    },
    true,
  );
}

/** Whether the page now drawn was reached by Back or Forward, which is
 *  always still: the person is returning to what they have already seen. */
export function cameBack(): boolean {
  if (typeof window === "undefined") return false;
  listen();
  return performance.now() - poppedAt < 1000;
}

/** The first part of a path: the section. */
export function sectionOf(path: string | null): string | null {
  if (path == null) return null;
  return path.split("/")[1] ?? "";
}

/** The decision for one move, from what is known about it. Pure, for tests. */
export function arrivesOn({
  path,
  from,
  history,
  fromCard,
}: {
  path: string;
  /** The path of the visit before, or null on the document's first load. */
  from: string | null;
  /** The move was Back or Forward. */
  history: boolean;
  /** A part card was pressed to get here. */
  fromCard: boolean;
}): boolean {
  if (from == null || history) return false;
  if (STILL.test(path)) return false;
  if (fromCard && sectionOf(path) === "listings") return false;
  return sectionOf(path) !== sectionOf(from);
}

/** Whether the page now drawn is arriving. Asked by each block as it mounts. */
export function visitArrives(): boolean {
  if (typeof window === "undefined") return false;
  listen();
  const path = window.location.pathname;
  const now = performance.now();
  if (visit && visit.path === path) return visit.arrives && now - visit.at < WINDOW && !lessMovement();
  const arrives = arrivesOn({
    path,
    from: visit?.path ?? null,
    history: now - poppedAt < 1000,
    fromCard: now - fromCardAt < 5000,
  });
  visit = { path, arrives, at: now };
  return arrives && !lessMovement();
}

const waiting = new Set<HTMLElement>();
let queued = false;

function cssTime(name: string, fallback: number): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return fallback;
  return raw.endsWith("ms") ? value : raw.endsWith("s") ? value * 1000 : value;
}

/** What is drawn pinned to the screen (`position: fixed`) inside a page. */
const PINNED = ".buybar, .sheetwrap, .bsheet, .sidepanel, .menu__list, .toast";

/** Rise the gathered blocks: those on the first screen, top first. */
function play() {
  queued = false;
  const blocks = [...waiting].filter((el) => el.isConnected);
  waiting.clear();
  const inside = (el: HTMLElement) => blocks.some((other) => other !== el && other.contains(el));
  const height = window.innerHeight;
  const firstScreen = blocks
    .filter((el) => !inside(el))
    .filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.top < height && rect.bottom > 0;
    })
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  if (!firstScreen.length) return;
  const root = getComputedStyle(document.documentElement);
  const easing = root.getPropertyValue("--ease-settle").trim() || "ease-out";
  const rise = root.getPropertyValue("--rise-s").trim() || "8px";
  const duration = cssTime("--t-arrive", 520);
  const step = cssTime("--t-arrive-step", 40);
  firstScreen.forEach((el, i) => {
    // A step that holds something pinned to the screen (the part page's buy
    // bar, a sheet) only fades: a translate would pin it to the step instead.
    const from = el.querySelector(PINNED) ? { opacity: 0 } : { opacity: 0, translate: `0 ${rise}` };
    const to = "translate" in from ? { opacity: 1, translate: "0 0" } : { opacity: 1 };
    el.animate?.([from, to], {
      duration,
      delay: step * Math.min(i, 5),
      easing,
      fill: "backwards",
    });
  });
}

/** Pages with their own arrival: Home and the landing. */
const OWN = /^\/(home)?$/;

/**
 * The page's own steps: below `#main`, past the wrappers that hold one
 * thing, the pieces the page is made of (its head, its blocks, its list).
 */
export function pageSteps(main: HTMLElement): HTMLElement[] {
  let el: Element = main;
  while (el.children.length === 1) el = el.children[0];
  return [...el.children].filter((child): child is HTMLElement => child instanceof HTMLElement);
}

/** A page has just been drawn: if this visit arrives, its first screen rises. */
export function arrivePage(): void {
  if (typeof window === "undefined") return;
  // Asked first, so Home and the landing are recorded as a visit: the move
  // out of them is then known for what it is.
  const arrives = visitArrives();
  if (OWN.test(window.location.pathname)) return;
  const main = document.getElementById("main");
  if (!main || !arrives) return;
  // The route's loading file is drawn first: the page, not its skeleton,
  // arrives, the moment it takes the skeleton's place (an observer's answer
  // comes before that paint). A page that takes too long is still.
  const ghosts = [...main.querySelectorAll(LOADING)];
  if (!ghosts.length) {
    gather(pageSteps(main));
    return;
  }
  const watch = new MutationObserver(() => {
    if (ghosts.some((ghost) => ghost.isConnected)) return;
    stop();
    gather(pageSteps(main));
  });
  const giveUp = setTimeout(() => stop(), PAGE_WAIT);
  function stop() {
    watch.disconnect();
    clearTimeout(giveUp);
  }
  watch.observe(main, { childList: true, subtree: true });
}

/** A route's loading skeleton (SkeletonPage and its kin). */
const LOADING = ".is-loading";
/** How long a page may take to replace its skeleton and still arrive. */
const PAGE_WAIT = 1200;

/** Rise these steps, as the blocks of one commit. */
function gather(steps: HTMLElement[]) {
  for (const step of steps) waiting.add(step);
  if (queued || !waiting.size) return;
  queued = true;
  queueMicrotask(play);
}

/**
 * Ask for a block to arrive. Call from a layout effect, so the first frame
 * the browser paints is already the start of the rise; the blocks of one
 * commit are gathered in a microtask, which runs before that paint.
 */
export function arrive(el: HTMLElement | null): void {
  if (!el || !visitArrives()) return;
  waiting.add(el);
  if (queued) return;
  queued = true;
  queueMicrotask(play);
}

/** For tests: forget the visit. */
export function resetArrive(): void {
  visit = null;
  poppedAt = -Infinity;
  fromCardAt = -Infinity;
  waiting.clear();
  queued = false;
}
