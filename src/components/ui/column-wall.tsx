"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

import { cx } from "@/lib/format";
import { distances, durations, wallGlideMs, wallRiseMost } from "@/lib/motion";
import { lessMovement } from "@/lib/motion/less-movement";
import { createMovement, playLoose, type Movement } from "@/lib/motion/movement";

import { curve, leaveFrom, measure, planNarrow, type NarrowSpot } from "./narrow";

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
 * Narrowed (DESIGN.md, "Movement", Narrow; the drawing's home.js): a wall
 * given a `keep` name notes, as it goes, where its tiles stood, a copy of
 * each one in view and how tall it was. The next wall of that name, drawn
 * with `glide`, then moves as the drawing does, in the frame it is drawn:
 * the tiles that went leave from where they stood (they shrink to 94% and
 * fade, `narrow.ts`), the tiles it shares glide to their new places in a
 * short wave down the screen, the new ones in view rise after them, top row
 * first, and the wall's height eases from the old to the new. With `fresh`
 * (the page was cut to the top from far down) nothing glides: every tile in
 * view rises. Only when the caller says the change was asked for (a tap),
 * so a Back or a fresh visit draws the wall still; with reduce motion it is
 * a cut.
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
  fresh = false,
  restore = false,
  enter = false,
  className,
}: {
  /** The list's name ("Parts for sale"). */
  label: string;
  items: Array<{ key: string; content: ReactNode }>;
  /** A name the wall's places are noted under as it goes, for the next. */
  keep?: string;
  /** Move from the last wall of this name: the member asked for this one. */
  glide?: boolean;
  /** With `glide`: the page was cut to the top, so every tile in view rises. */
  fresh?: boolean;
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
  const moving = useRef<Movement | null>(null);

  // Before paint, whenever the tiles change: new tiles are placed from the
  // columns' feet. Runs before a parent's own layout effect (Back's scroll).
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list) placeWall(list, placed.current);
  });

  // Narrowed: move from where the last wall of this name left its tiles;
  // note this wall's places, and copies of what is in view, as it goes.
  useLayoutEffect(() => {
    const list = listRef.current;
    const wall = wallRef.current;
    if (!list || !wall || !keep) return;
    const before = glide ? kept.get(keep) : undefined;
    kept.delete(keep);
    if (before) moving.current = narrowWall(list, wall, before, fresh);
    return () => {
      // Where its tiles stand now (mid-move, if it is), then its movement
      // ends: the next wall moves from what was seen.
      kept.set(keep, { spots: measure(Array.from(list.children) as HTMLElement[], true), height: list.offsetHeight });
      moving.current?.stop();
      moving.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once: as the wall comes and as it goes
  }, []);

  // A change of width, or of a tile's height, places them again, once a
  // frame: the count holding, every tile stays in its column. The wall's
  // own height is what placing sets (and what a narrowing eases), never a
  // reason to place again (finding 16; the drawing checks width first).
  useLayoutEffect(() => {
    const wall = wallRef.current;
    const list = listRef.current;
    if (!wall || !list || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const again = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        placeWall(list, placed.current);
      });
    };
    let width = wall.clientWidth;
    const wide = new ResizeObserver(() => {
      if (wall.clientWidth === width) return;
      width = wall.clientWidth;
      again();
    });
    wide.observe(wall);
    const tall = new ResizeObserver(again);
    const watched = new Set<Element>();
    const watch = () => {
      const now = new Set(Array.from(list.children));
      for (const tile of now) if (!watched.has(tile)) tall.observe(tile);
      for (const tile of watched) if (!now.has(tile)) tall.unobserve(tile);
      watched.clear();
      for (const tile of now) watched.add(tile);
    };
    watch();
    const added = new MutationObserver(watch);
    added.observe(list, { childList: true });
    return () => {
      cancelAnimationFrame(frame);
      wide.disconnect();
      tall.disconnect();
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

/** Where the last wall of each name left its tiles, on the page (with a
 *  copy of each one in view, to leave with), and how tall it was. */
const kept = new Map<string, { spots: Map<string, NarrowSpot>; height: number }>();

/**
 * The page drew its answer: a wall of this name that has not taken the
 * last wall's places (an answer with no parts draws no wall) lets them go,
 * so a later wall never moves from tiles that went one answer before
 * (finding 20). Called after every answer, once it is drawn.
 */
export function forgetNarrowing(keep: string): void {
  kept.delete(keep);
}

/** Whether a place on the page, as `measure` notes it, is on the screen now. */
function onScreen(spot: NarrowSpot | undefined): boolean {
  if (!spot || spot.w <= 0 || spot.h <= 0) return false;
  const left = spot.x - window.scrollX;
  const top = spot.y - window.scrollY;
  return left < window.innerWidth && left + spot.w > 0 && top < window.innerHeight && top + spot.h > 0;
}

/** Of what changes, only this many move: what is on screen, top first. */
const GLIDE_MOST = 24;

/**
 * The drawing's narrowing (home.js `lay`), from the last wall's tiles to
 * this one's, in the frame this one is drawn:
 *
 * - What went leaves from where it stood (`leaveFrom`): it shrinks to 94%
 *   and fades.
 * - What stays glides (`--t-wall`, `--t-wall-wide` from 901px), each tile
 *   in view a little after the one above it: up to `--t-wave`, by how far
 *   down the screen it now stands. Below the screen, at once.
 * - What is new rises `--rise-xl` into place and fades in (`--t-rise-fade`),
 *   from `--t-rise-start`, `--t-rise-step` apart, top row first then left to
 *   right; every new tile in view rises, the steps stopping after
 *   `wallRiseMost` (the drawing's `Math.min(rank, 11) * 30`).
 * - The wall's height eases from the old to the new over the glide, so what
 *   follows it slides rather than jumps.
 */
function narrowWall(list: HTMLElement, ghostIn: HTMLElement, before: { spots: Map<string, NarrowSpot>; height: number }, fresh: boolean): Movement | null {
  if (lessMovement()) return null;
  const movement = createMovement();
  const tiles = Array.from(list.children) as HTMLElement[];
  const after = measure(tiles);
  const { glide, rise, gone } = planNarrow(before.spots, after);
  const byKey = new Map(tiles.map((tile) => [tile.dataset.key ?? "", tile]));
  const settle = curve("--ease-settle", "ease-out");
  const glideMs = wallGlideMs();
  // While it moves the wall says so, so what moves around it (the head's
  // slide, wall.tsx) leaves its tiles to it: they start where they were seen.
  ghostIn.setAttribute("data-narrowing", "");
  const marked = setTimeout(() => ghostIn.removeAttribute("data-narrowing"), glideMs + (durations.riseStart + durations.riseStep * wallRiseMost) * 1000);
  movement.own(() => {
    clearTimeout(marked);
    ghostIn.removeAttribute("data-narrowing");
  });
  // How far down the screen a place stands, 0 at its top to 1 at its foot.
  const down = (spot: NarrowSpot) => Math.max(0, Math.min(1, (spot.y - window.scrollY) / window.innerHeight));

  // What went leaves first, from where it stood (copies were taken only of
  // what was on screen).
  leaveFrom(gone, before.spots, ghostIn, LEAVE_MOST, movement);

  // What stays glides, in a short wave down the screen: only what was or is
  // on screen, at most GLIDE_MOST, top first. Cut to the top from far down,
  // nothing glides: it all arrives afresh.
  if (!fresh) {
    glide
      .filter(({ key }) => onScreen(after.get(key)) || onScreen(before.spots.get(key)))
      .sort((a, b) => after.get(a.key)!.y - after.get(b.key)!.y)
      .slice(0, GLIDE_MOST)
      .forEach(({ key, dx, dy }) => {
        const tile = byKey.get(key);
        if (!tile) return;
        movement.play(tile, [{ translate: `${dx}px ${dy}px` }, { translate: "0 0" }], {
          duration: glideMs,
          delay: Math.round(down(after.get(key)!) * durations.wave * 1000),
          easing: settle,
          // Held at the old place while it waits its turn in the wave.
          fill: "backwards",
        });
      });
  }

  // What is new rises after what leaves has gone, top row first, then left
  // to right: every new tile on screen, as the drawing (home.js), the steps
  // stopping after `wallRiseMost` so a tall window's later rows rise with
  // the twelfth. Below the screen it is simply there: being on screen is
  // what bounds the work (finding 17).
  (fresh ? [...after.keys()] : rise)
    .filter((key) => onScreen(after.get(key)))
    .sort((a, b) => after.get(a)!.y - after.get(b)!.y || after.get(a)!.x - after.get(b)!.x)
    .forEach((key, rank) => {
      const tile = byKey.get(key);
      if (!tile) return;
      const delay = (durations.riseStart + durations.riseStep * Math.min(rank, wallRiseMost - 1)) * 1000;
      movement.play(tile, [{ translate: `0 ${distances.xlarge}px` }, { translate: "0 0" }], { duration: glideMs, delay, easing: settle, fill: "backwards" });
      movement.play(tile, [{ opacity: 0 }, { opacity: 1 }], { duration: durations.riseFade * 1000, delay, easing: "ease", fill: "backwards" });
      photosFadeUp(tile, movement);
    });

  // The wall's height eases from the old to the new.
  const height = list.offsetHeight;
  if (Math.abs(height - before.height) > 1) {
    movement.play(list, [{ height: `${before.height}px` }, { height: `${height}px` }], { duration: glideMs, easing: settle });
  }
  return movement;
}

/** At most this many tiles leave from where they stood: what a screen holds. */
const LEAVE_MOST = 24;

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
  // Only what is on screen rises: below it, a tile is simply there.
  const seen = (kid: HTMLElement) => {
    const box = kid.getBoundingClientRect();
    return box.top < window.innerHeight && box.bottom >= 0;
  };
  if (arriving.length) arrive(arriving.filter(seen));
  // The first arrival on the page: the tiles in view rise, once.
  if (first && state.enter) {
    state.enter = false;
    arrive(kids.filter(seen), 200);
  }
}

/** Tiles added later rise into place, a step apart; their photos fade up
 *  once loaded. Never with reduced movement. */
function arrive(tiles: HTMLElement[], after = 0) {
  if (lessMovement()) return;
  const root = getComputedStyle(document.documentElement);
  const easing = root.getPropertyValue("--ease-settle").trim() || "ease-out";
  tiles.forEach((tile, i) => {
    playLoose(tile, [{ opacity: 0, translate: "0 24px" }, { opacity: 1, translate: "0 0" }], {
      duration: 580,
      delay: after + Math.min(i, 8) * 40,
      easing,
      fill: "backwards",
    });
    photosFadeUp(tile);
  });
}

/** A tile's photos that have not loaded yet fade up once they have. Owned
 *  by a movement, they show at once if it stops first. */
function photosFadeUp(tile: HTMLElement, movement?: Movement) {
  tile.querySelectorAll("img").forEach((img) => {
    if (img.complete) return;
    img.setAttribute("data-arriving", "");
    const stop = () => {
      img.removeAttribute("data-arriving");
      img.removeEventListener("load", shown);
      img.removeEventListener("error", shown);
    };
    const release = movement?.own(stop);
    const shown = () => (release ? release() : stop());
    img.addEventListener("load", shown, { once: true });
    img.addEventListener("error", shown, { once: true });
  });
}
