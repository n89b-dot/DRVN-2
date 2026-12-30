"use client";

import { useEffect } from "react";

import { arriveMost, distances, durations, leaveScale } from "@/lib/motion";
import { lessMovement } from "@/lib/motion/less-movement";
import { createMovement, type Movement } from "@/lib/motion/movement";

/**
 * Narrow (DESIGN.md, Movement): the one way a list answers a filter, shared
 * by NarrowingGrid (part cards) and Narrowing (rows). Not a component: the
 * two of them draw the list; this asks, measures and moves.
 *
 * - What goes leaves first and fast: it shrinks to 94% and fades where it
 *   stood (`--t-leave`).
 * - What stays glides from its old place to its new one, in a wave down the
 *   screen no longer than `--t-wave`.
 * - What is new rises after them (`--t-rise-start`, `--t-rise-step` apart,
 *   at most six steps).
 *
 * Only position, size and fade move. The list's height is not animated: it
 * is the new list's at once, and only what is in it glides.
 *
 * With reduce motion on the new list is a plain cut: nothing leaves, glides
 * or rises (the dim while it loads is a state, and the stylesheet cuts its
 * fade).
 */

/** Where an item stood, on the page, and a copy of it to leave with. */
export type NarrowSpot = { x: number; y: number; w: number; h: number; copy?: HTMLElement };

/** What a list's page asked for and when: the next list of the name moves from here. */
const asked = new Map<string, { spots: Map<string, NarrowSpot>; at: number; path: string }>();
let backLetsGo = false;
/** A change that has not come in this long (a failed load) is let go. */
const WAIT_MOST = 10_000;

/** An item's name: its `data-key`, or else the path its first link goes to
 *  (without its query, which can carry the filters that are changing). Rows
 *  whose links can share a path (two unpaid orders both go to /checkout)
 *  carry a `data-key`. */
export function itemKey(item: HTMLElement): string | null {
  if (item.dataset.key) return item.dataset.key;
  const link = item.matches("a[href]") ? item : item.querySelector("a[href]");
  const href = link?.getAttribute("href");
  return href ? href.replace(/[?#].*$/, "") : null;
}

/** Where each item stands on the page; with `copies`, a copy of each one in view. */
export function measure(items: HTMLElement[], copies = false): Map<string, NarrowSpot> {
  const spots = new Map<string, NarrowSpot>();
  const fold = typeof window === "undefined" ? 0 : window.innerHeight;
  for (const item of items) {
    const key = itemKey(item);
    if (!key || spots.has(key)) continue;
    const box = item.getBoundingClientRect();
    const spot: NarrowSpot = { x: box.left + window.scrollX, y: box.top + window.scrollY, w: box.width, h: box.height };
    // Only what can be seen leaves: a copy of the rest would move unseen.
    if (copies && !lessMovement() && box.bottom >= 0 && box.top <= fold) spot.copy = item.cloneNode(true) as HTMLElement;
    spots.set(key, spot);
  }
  return spots;
}

/** Which items stay and by how far they move, which are new, which have gone. */
export function planNarrow(before: Map<string, NarrowSpot>, after: Map<string, NarrowSpot>) {
  const glide: Array<{ key: string; dx: number; dy: number }> = [];
  const rise: string[] = [];
  for (const [key, now] of after) {
    const then = before.get(key);
    if (!then) rise.push(key);
    else if (Math.abs(then.x - now.x) > 1 || Math.abs(then.y - now.y) > 1) glide.push({ key, dx: then.x - now.x, dy: then.y - now.y });
  }
  const gone = [...before.keys()].filter((key) => !after.has(key));
  return { glide, rise, gone };
}

export function curve(name: string, fallback: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/**
 * The new list came in: what went leaves from where it stood, what stayed
 * glides, what is new rises. `ghostIn` is where the leaving copies are
 * drawn (the list, so they keep its look); `rise` how far a new item comes.
 */
export function playNarrow(
  items: HTMLElement[],
  before: Map<string, NarrowSpot>,
  { ghostIn, rise = distances.xlarge }: { ghostIn: HTMLElement; rise?: number }
) {
  if (lessMovement()) return;
  const after = measure(items);
  const { glide, rise: risen, gone } = planNarrow(before, after);
  // One movement, ended by less movement, or once its longest part is over.
  const movement = createMovement();
  const longest = (durations.settle + durations.wave + durations.riseStart + durations.riseStep * arriveMost + durations.slide) * 1000 + 100;
  const over = setTimeout(() => movement.stop(), longest);
  movement.own(() => clearTimeout(over));
  // The first item of a name, as `measure` keeps it, so the two agree.
  const byKey = new Map<string | null, HTMLElement>();
  for (const item of items) {
    const key = itemKey(item);
    if (!byKey.has(key)) byKey.set(key, item);
  }
  const settle = curve("--ease-settle", "ease-out");

  // What leaves goes first and fast.
  leaveFrom(gone, before, ghostIn, 12, movement);

  // What stays glides, in a wave down the screen.
  const waved = [...glide].sort((a, b) => after.get(a.key)!.y - after.get(b.key)!.y);
  waved.forEach(({ key, dx, dy }, rank) => {
    const item = byKey.get(key);
    if (!item) return;
    movement.play(item, [{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], {
      duration: durations.settle * 1000,
      delay: Math.min(durations.wave * 1000, rank * 14),
      easing: settle,
      // Held at the old place while it waits its turn in the wave.
      fill: "backwards",
    });
  });

  // What arrives comes after what moves, a step apart, at most six steps.
  risen.forEach((key, i) => {
    const item = byKey.get(key);
    if (!item) return;
    movement.play(item, [{ opacity: 0, translate: `0 ${rise}px` }, { opacity: 1, translate: "0 0" }], {
      duration: durations.slide * 1000,
      delay: (durations.riseStart + durations.riseStep * Math.min(i, arriveMost - 1)) * 1000,
      easing: settle,
      fill: "backwards",
    });
  });
}

/**
 * What went leaves from where it stood: a copy of each one that was in view
 * (taken by `measure` with `copies`) is drawn in `ghostIn` at its old place,
 * shrinks to 94% and fades (`--t-leave`), then is taken away. At most
 * `most` of them; the rest simply go. Never with reduce motion (`measure`
 * takes no copies then).
 */
export function leaveFrom(gone: string[], before: Map<string, NarrowSpot>, ghostIn: HTMLElement, most: number, movement: Movement) {
  const fade = curve("--ease-fade", "ease-out");
  for (const key of gone.slice(0, most)) {
    const spot = before.get(key);
    const copy = spot?.copy;
    if (!spot || !copy) continue;
    copy.classList.add("narrow__gone");
    copy.setAttribute("aria-hidden", "true");
    copy.setAttribute("inert", "");
    copy.removeAttribute("id");
    copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
    Object.assign(copy.style, { left: "0px", top: "0px", width: `${spot.w}px`, height: `${spot.h}px` });
    ghostIn.append(copy);
    const origin = copy.getBoundingClientRect();
    copy.style.left = `${spot.x - (origin.left + window.scrollX)}px`;
    copy.style.top = `${spot.y - (origin.top + window.scrollY)}px`;
    // Gone however it ends: finished, cancelled, or its movement stopped.
    movement.play(
      copy,
      [{ opacity: 1, scale: 1 }, { opacity: 0, scale: leaveScale }],
      { duration: durations.leave * 1000, easing: fade, fill: "forwards" },
      () => copy.remove()
    );
  }
}

const listening = new Set<(to: URL) => void>();
/** Asks for the change a page makes in code (`router.push`), which no link or
 *  form tells of. Called before it goes, so the lists note where they stand. */
export function askNarrow(href: string) {
  const to = new URL(href, window.location.href);
  for (const hear of listening) hear(to);
}

/** Whether a list of this name still holds what it was asked from (for tests). */
export function stillAsked(keep: string): boolean {
  return asked.has(keep);
}

/** The page asked for a list of this name: the spots to move from, if any, now taken. */
export function takeAsked(keep: string): Map<string, NarrowSpot> | null {
  const before = asked.get(keep);
  if (!before) return null;
  asked.delete(keep);
  // Only the list it was asked on, and only while it is still on its way.
  if (typeof window !== "undefined" && window.location.pathname !== before.path) return null;
  return Date.now() - before.at < WAIT_MOST ? before.spots : null;
}

/** Back and Forward ask nothing: a list left before its change came in (and
 *  the copies held to leave with) is let go, so a Back draws it still. The
 *  list itself can't let go when it goes: a loading file draws it again
 *  between the asking and the change. */
function listenForBack() {
  if (backLetsGo || typeof window === "undefined") return;
  backLetsGo = true;
  window.addEventListener("popstate", () => asked.clear());
}

/**
 * Listens for the page asking for a narrower (or wider) list: a link or a
 * GET form whose address `narrows`, or `askNarrow` for one. Then it notes where the items stand
 * (`snapshot`) and marks the list waiting (`wait(true)`), until the new list
 * comes in or `WAIT_MOST` passes. A Back, a refresh or a link elsewhere asks
 * nothing, so the list draws still.
 *
 * It listens in the capture phase: Next's links and forms call
 * preventDefault in React's own listener, which runs before any listener on
 * the document in the bubble phase.
 */
export function useNarrowAsk({
  keep,
  narrows,
  snapshot,
  wait,
}: {
  keep: string;
  /** Whether a change to this address narrows the list. */
  narrows: (to: URL) => boolean;
  snapshot: () => Map<string, NarrowSpot> | null;
  wait: (on: boolean) => void;
}) {
  useEffect(() => {
    listenForBack();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      const spots = snapshot();
      if (!spots) return;
      const entry = { spots, at: Date.now(), path: window.location.pathname };
      asked.set(keep, entry);
      // Its own expiry, which outlives this list: an answer with nothing to
      // draw takes nothing, and the copies held to leave with must not stay
      // (night review, finding 22).
      setTimeout(() => {
        if (asked.get(keep) === entry) asked.delete(keep);
      }, WAIT_MOST);
      wait(true);
      // A change that never comes (a failed load) leaves the list as it was.
      clearTimeout(timer);
      timer = setTimeout(() => {
        asked.delete(keep);
        wait(false);
      }, WAIT_MOST);
    };
    const letGo = () => {
      clearTimeout(timer);
      asked.delete(keep);
      wait(false);
    };
    // Where the page already is: nothing will be drawn again, so nothing dims.
    const here = (to: URL) => to.pathname === window.location.pathname && to.search === window.location.search;
    const hear = (to: URL) => {
      if (to.origin === window.location.origin && !here(to) && narrows(to)) ask();
    };
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== "_self")) return;
      hear(new URL(link.href, window.location.href));
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (form.method.toLowerCase() !== "get") return;
      // Where it goes: its address with its fields as the query, as a GET
      // form sends them.
      const to = new URL(form.action, window.location.href);
      const fields = new FormData(form, event.submitter);
      to.search = new URLSearchParams(
        [...fields].flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : []))
      ).toString();
      hear(to);
    };
    // After the page's own handlers: a form that refused to send (it marked a
    // field invalid, as the price range does) brings nothing, so let go.
    const onSent = (event: SubmitEvent) => {
      const form = event.target as HTMLFormElement;
      if (asked.has(keep) && form.matches(":invalid")) letGo();
    };
    listening.add(hear);
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("submit", onSent);
    return () => {
      clearTimeout(timer);
      listening.delete(hear);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("submit", onSent);
    };
    // The callbacks read refs; the listening follows the list's name.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keep]);
}

/** The same page with other filters: the path is the same and the query is
 *  different, other than its page number (a new page of the same list is not
 *  a narrowing: it cuts). */
export function sameListElsewhere(to: URL): boolean {
  if (to.pathname !== window.location.pathname) return false;
  const strip = (search: string) => {
    const params = new URLSearchParams(search);
    params.delete("page");
    params.sort();
    return params.toString();
  };
  return strip(to.search) !== strip(window.location.search);
}
