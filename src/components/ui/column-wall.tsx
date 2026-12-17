"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { cx } from "@/lib/format";

/**
 * A list laid in columns with no gaps under its shorter tiles (DESIGN.md,
 * "Movement"; Tuner 5.2c). Each tile goes into the shortest column, in the
 * order it is given, so the list stays one list in that order: what a screen
 * reader reads and what Tab moves through is the order the caller ranked.
 *
 * - The column count comes from the wall's own width (a container query),
 *   2, then 3 from 560px, 4 from 900px and 5 from 1280px, so a side menu
 *   opening changes it and the window does not.
 * - Before the script runs it is a grid with the same columns, each tile its
 *   own height, so the first row is already where it will stay.
 * - Placement only adds: a tile keeps its column for as long as the count
 *   holds, so tiles added later start from the columns' current feet and move
 *   nothing already placed. A tile that changes height moves only the tiles
 *   under it, in its own column.
 * - Tiles added later rise into place, and their photos fade up when they
 *   arrive; a photo already loaded (Back) shows at once. With reduced
 *   movement, both are a plain cut. Nothing is ever hidden until the script
 *   has run.
 *
 * `items` are keyed by what each tile is, so a tile drawn again (its marks
 * read afresh) keeps its place.
 *
 * Narrowed (DESIGN.md, "Movement": the list dims while the new one loads and
 * the parts that go leave with it; parts that stay glide, new ones rise): a
 * wall given a `keep` name notes where its tiles
 * stood as it goes; the next wall of that name, drawn with `glide`, moves
 * the tiles it shares from there to their new places and lets the new ones
 * rise after them. Only when the caller says the change was asked for (a
 * tap), so a Back or a fresh visit draws the wall still.
 *
 * Back (`restore`): the tiles take the columns the last wall of that name
 * gave them. A tile keeps its column as photos load and heights change, so
 * the columns depend on the order heights came in; placed afresh, with every
 * height known at once, the same tiles can fall into other columns, and a
 * part the member left would be rows away from where they left it.
 */
export function ColumnWall({
  label,
  items,
  keep,
  glide = false,
  restore = false,
  enter = false,
  className,
}: {
  /** The list's name ("Parts for sale"). */
  label: string;
  items: Array<{ key: string; content: ReactNode }>;
  /** A name the wall's places are noted under as it goes, for the next. */
  keep?: string;
  /** Glide from the last wall of this name: the member asked for this one. */
  glide?: boolean;
  /** A Back to the last wall of this name: its tiles keep the columns they had. */
  restore?: boolean;
  /** Arriving on the page (not a Back, not a tap): the tiles in view rise
   *  into place, a step apart, after the page's head has come in. */
  enter?: boolean;
  /** Layout only: margins. */
  className?: string;
}) {
  const wallRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const placed = useRef<Placed>({ cols: 0, colOf: new WeakMap(), enter, keep, restore });

  // Before paint, whenever the tiles change: new tiles are placed from the
  // columns' feet. Runs before a parent's own layout effect (Back's scroll).
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) placeWall(list, placed.current);
  });

  // Narrowed: glide from where the last wall of this name left its tiles;
  // note this wall's places as it goes.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || !keep) return;
    const before = glide ? kept.get(keep) : undefined;
    if (before) glideFrom(list, before);
    return () => {
      kept.set(keep, where(list));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once: as the wall comes and as it goes
  }, []);

  // A change of width, or of a tile's height, places them again: the count
  // holding, every tile stays in its column.
  useLayoutEffect(() => {
    const wall = wallRef.current;
    const list = listRef.current;
    if (!wall || !list || typeof ResizeObserver === "undefined") return;
    const again = () => placeWall(list, placed.current);
    const observer = new ResizeObserver(again);
    observer.observe(wall);
    const watch = () => Array.from(list.children).forEach((tile) => observer.observe(tile));
    watch();
    const added = new MutationObserver(watch);
    added.observe(list, { childList: true });
    return () => {
      observer.disconnect();
      added.disconnect();
    };
  }, []);

  return (
    <div ref={wallRef} className={cx("colwall", className)}>
      <ul ref={listRef} className="colwall__list" aria-label={label}>
        {items.map((item) => (
          <li key={item.key} className="colwall__item" data-key={item.key}>
            {item.content}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Where the last wall of each name left its tiles, on the page. */
const kept = new Map<string, Map<string, Spot>>();
export type Spot = { x: number; y: number };

/** Where each tile (`data-key`) stands on the page. */
export function where(list: HTMLElement): Map<string, Spot> {
  const spots = new Map<string, Spot>();
  for (const kid of Array.from(list.children) as HTMLElement[]) {
    const key = kid.dataset.key;
    if (!key) continue;
    const box = kid.getBoundingClientRect();
    spots.set(key, { x: box.left + window.scrollX, y: box.top + window.scrollY });
  }
  return spots;
}

/**
 * Narrowed: which tiles glide, by how far (from their old place to the new),
 * and which rise because they are new. A tile within a pixel of its old
 * place stays still.
 */
export function planGlide(before: Map<string, Spot>, after: Map<string, Spot>) {
  const glide: Array<{ key: string; dx: number; dy: number }> = [];
  const rise: string[] = [];
  for (const [key, now] of after) {
    const then = before.get(key);
    if (!then) rise.push(key);
    else if (Math.abs(then.x - now.x) > 1 || Math.abs(then.y - now.y) > 1) glide.push({ key, dx: then.x - now.x, dy: then.y - now.y });
  }
  return { glide, rise };
}

/** Tiles that stay glide from where they stood; new ones rise after them. */
export function glideFrom(list: HTMLElement, before: Map<string, Spot>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { glide, rise } = planGlide(before, where(list));
  const byKey = new Map((Array.from(list.children) as HTMLElement[]).map((kid) => [kid.dataset.key, kid]));
  const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease-settle").trim() || "ease-out";
  for (const { key, dx, dy } of glide) {
    byKey.get(key)?.animate?.([{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], { duration: 580, easing });
  }
  // What arrives comes after what moves.
  arrive(
    rise.map((key) => byKey.get(key)).filter((kid): kid is HTMLElement => Boolean(kid)),
    160
  );
}

/**
 * Where each tile goes: `known[i]` is the column a tile already has (kept),
 * or undefined for one still to place, which takes the shortest column so
 * far (the first of equals). Tiles are stacked in order within a column.
 */
export function placeColumns(heights: number[], known: Array<number | undefined>, cols: number, gap: number) {
  const feet = Array.from({ length: cols }, () => 0);
  const tiles = heights.map((height, i) => {
    let col = known[i];
    if (col === undefined || col >= cols) {
      col = 0;
      for (let c = 1; c < cols; c += 1) if (feet[c] < feet[col] - 0.5) col = c;
    }
    const y = feet[col];
    feet[col] = y + height + gap;
    return { col, y };
  });
  const height = Math.max(0, ...feet.map((foot) => foot - gap));
  return { tiles, height };
}

type Placed = { cols: number; colOf: WeakMap<Element, number>; enter: boolean; last?: string; keep?: string; restore?: boolean };

/** The column each tile of the last wall of each name stood in, by its key. */
const columnsKept = new Map<string, { cols: number; colOf: Map<string, number> }>();

function placeWall(list: HTMLUListElement, state: Placed) {
  const style = getComputedStyle(list);
  const cols = Math.max(1, Number.parseInt(style.getPropertyValue("--cols"), 10) || 1);
  // The stylesheet's two gaps: across between columns, down between tiles.
  const gap = Number.parseFloat(style.columnGap) || 0;
  const down = Number.parseFloat(style.rowGap) || 0;
  const width = list.clientWidth;
  if (!width) return;
  const kids = Array.from(list.children) as HTMLElement[];
  const first = !list.hasAttribute("data-placed");
  const recount = cols !== state.cols;
  const tw = (width - gap * (cols - 1)) / cols;
  // Written only when it changes: the same width written again would set off
  // the tiles' resize watcher once more.
  if (list.style.getPropertyValue("--tw") !== `${tw}px`) list.style.setProperty("--tw", `${tw}px`);
  const heights = kids.map((kid) => kid.offsetHeight);
  // A wall of several hundred parts is placed again on every render and on
  // every resize notice. When the same tiles, at the same heights, in the
  // same width, are already placed, there is nothing to do (round 9).
  const same = `${width}|${cols}|${gap}|${down}|${kids.map((kid, i) => `${kid.dataset.key}:${heights[i]}`).join(",")}`;
  if (!first && same === state.last) return;
  state.last = same;
  state.cols = cols;
  list.setAttribute("data-placed", "");
  const arriving = first || recount ? [] : kids.filter((kid) => !state.colOf.has(kid));
  // A Back: the columns the tiles had when the member left.
  const before = first && state.restore && state.keep ? columnsKept.get(state.keep) : undefined;
  state.restore = false;
  const { tiles, height } = placeColumns(
    heights,
    kids.map((kid) =>
      before && before.cols === cols ? before.colOf.get(kid.dataset.key ?? "") : recount ? undefined : state.colOf.get(kid)
    ),
    cols,
    down
  );
  if (state.keep) columnsKept.set(state.keep, { cols, colOf: new Map(kids.map((kid, i) => [kid.dataset.key ?? "", tiles[i].col])) });
  kids.forEach((kid, i) => {
    state.colOf.set(kid, tiles[i].col);
    kid.style.setProperty("--x", `${tiles[i].col * (tw + gap)}px`);
    kid.style.setProperty("--y", `${tiles[i].y}px`);
  });
  list.style.setProperty("height", `${height}px`);
  if (arriving.length) arrive(arriving);
  // The first arrival on the page: the tiles in view rise, once.
  if (first && state.enter) {
    state.enter = false;
    const fold = window.innerHeight;
    arrive(
      kids.filter((kid) => kid.getBoundingClientRect().top < fold),
      200
    );
  }
}

/** Tiles added later rise into place, a step apart; their photos fade up
 *  once loaded. Never with reduced movement. */
function arrive(tiles: HTMLElement[], after = 0) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const root = getComputedStyle(document.documentElement);
  const easing = root.getPropertyValue("--ease-settle").trim() || "ease-out";
  tiles.forEach((tile, i) => {
    tile.animate?.([{ opacity: 0, translate: "0 24px" }, { opacity: 1, translate: "0 0" }], {
      duration: 580,
      delay: after + Math.min(i, 8) * 40,
      easing,
      fill: "backwards",
    });
    tile.querySelectorAll("img").forEach((img) => {
      if (img.complete) return;
      img.setAttribute("data-arriving", "");
      const shown = () => img.removeAttribute("data-arriving");
      img.addEventListener("load", shown, { once: true });
      img.addEventListener("error", shown, { once: true });
    });
  });
}
