"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";

import {
  CarBand,
  PartCard,
  type CarBandChoice,
} from "@/components/commerce";
import {
  Alert,
  Button,
  ButtonLink,
  buttonClass,
  CategoryShape,
  CategoryShapeRow,
  ColumnWall,
  FilterButton,
  FilterGroup,
  Icon,
  Media,
  Menu,
  Panel,
  RollingFigure,
  Statement,
  type ListingCardData,
} from "@/components/ui";
import type { VehicleSummary } from "@/components/ui/vehicle-card";
import {
  AHEAD_FRESH_MS,
  ALL_PARTS,
  KIND_SHORT,
  historyMode,
  narrowLocally,
  previewSentence,
  unseen,
  wallHref,
  wholeWall,
  type SaidPiece,
  type WallState,
  type Whose,
  type Wider,
} from "@/lib/home/rules";
import { cx } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";
import { CATEGORIES, getCategory } from "@/lib/marketplace/taxonomy";
import { durations, wallGlideMs } from "@/lib/motion";
import { lessMovement } from "@/lib/motion/less-movement";
import { carTitle } from "@/lib/vehicles/label";

import { loadMoreWall, wallMarks, type WallMarks, type WallPartNow } from "./actions";
import { arriveHome } from "./arrival";
import { keepWall, MARKS_MOST, recallWall, wallMemoryKey, type Kept } from "./wall-memory";

/**
 * Home's wall in the browser (PRD H-15 to H-20). What is chosen lives in the
 * address: a choice changes it (deeper or wider adds a history entry,
 * sideways replaces one, H-18) and the server draws the narrowed wall, so a
 * reload, a shared link and Back all work. What the member wants shows at
 * once (the band, the kinds, the sentence) while the wall dims and says it
 * is busy; a second tap builds on the first. The wall then reads on as the
 * member scrolls.
 */

type Wall = {
  /** What the member wants: the server's state, or the taps it has not answered yet. */
  state: WallState;
  /** What the server last drew. */
  drawn: WallState;
  pending: boolean;
  /** Choose: from down the wall, it also brings the member back to the top. */
  go: (next: WallState) => void;
  band: RefObject<HTMLDivElement | null>;
  /** What a wall does as a choice is made, before the page moves: it writes
   *  down where the member was, for Back, and stops writing (WallParts). */
  holds: RefObject<Set<() => void>>;
  /** The parts Home already has for the wall wanted, shown until the server answers. */
  preview: Preview | null;
  /** The cards on screen and the wall they are known to belong to. */
  onScreenRef: RefObject<OnScreen | null>;
  /** Counts each arrival on the page (not a Back, not a tap): the sentence's
   *  count rolls up from 0 with it, as the drawing does. */
  arrival: number;
  arrive: () => void;
};

/**
 * A preview (docs/plans/2026-12-home-narrows-in-place.md): cards Home
 * already has for the wall wanted, never a count or an ending. `waiting`:
 * a later tap had none of its own, so this one stays, dimmed, until the
 * server answers. `key` changes only with new cards, so a preview kept
 * through a later tap is not drawn again.
 */
type Preview = { key: string; state: WallState; cards: ListingCardData[]; said: SaidPiece[] | null; waiting: boolean };
type OnScreen = { state: WallState; cards: ListingCardData[] };

/**
 * The wall the member last tapped for, by its address. A tap's new wall
 * glides from the last; a Back, a Forward or a fresh visit draws it still.
 * Noted by address, not as "tapped on this visit": the page is kept across a
 * tap, so a flag held for the visit made a later Back glide too. The note is
 * cleared once its wall is drawn, so Back and Forward draw still.
 */
let tappedFor: { href: string; far: boolean } | null = null;

/** The member chose `href`: the wall drawn for it moves. `far`: the page
 *  was cut to the top from far down, so the wall arrives there afresh. */
export function noteTap(href: string, far = false) {
  tappedFor = { href, far };
}

/** Whether the wall for `href` was asked for by a tap. Read once, as it is drawn. */
export function wasTapped(href: string) {
  return tappedFor?.href === href;
}

/** Whether the tap for `href` cut the page to the top from far down. */
export function tapWasFar(href: string) {
  return tappedFor?.href === href && tappedFor.far;
}

/** A preview for `href` is on screen: the wall that confirms it glides from
 *  the preview, wherever the tap was; it never arrives afresh a second time. */
export function tapShown(href: string) {
  if (tappedFor?.href === href) tappedFor = { href, far: false };
}

/** The wall for `href` has been drawn: a later Back or Forward to it draws still. */
export function tapAnswered(href: string) {
  if (tappedFor?.href === href) tappedFor = null;
}

/**
 * Narrowing from down the wall brings the member back to the top, where the
 * sentence answers (the drawing's home.js): a short way (within a screen
 * and a half) is a smooth scroll, under the wall as it moves; a long way
 * would be a blur, so it is a cut to the top and the wall arrives there
 * afresh. Says whether it was the long way. With reduce motion it is a cut.
 */
export function backToTop(head: HTMLElement | null): boolean {
  if (!head) return false;
  // The top bar's height, as the bar under it holds: it stands at its foot.
  const bar = document.querySelector<HTMLElement>(".wallbar");
  const under = bar ? Number.parseFloat(getComputedStyle(bar).top) || 0 : 0;
  const top = Math.max(0, Math.round(head.getBoundingClientRect().top + window.scrollY - under - 8));
  const far = window.scrollY - top;
  if (far <= 0) return false;
  const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (far > window.innerHeight * 1.5 && !reduce) {
    window.scrollTo({ top, behavior: "instant" });
    return true;
  }
  window.scrollTo({ top, behavior: reduce ? "instant" : "smooth" });
  return false;
}

const WallContext = createContext<Wall | null>(null);

export function useWall(): Wall {
  const wall = useContext(WallContext);
  if (!wall)
    throw new Error("A piece of Home's wall is outside its WallProvider");
  return wall;
}

/** Run `run` once the page is idle; returns the cancel. */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 1200);
  return () => window.clearTimeout(id);
}

/**
 * Home reads ahead the first cards of each wall the band offers, so a tap
 * has parts to show at once (POST /api/home/wall). Once the wall drawn is
 * usable, while the page is idle; again after each answer and when the tab
 * comes back, if what was read is over a minute old. A tap cancels it.
 */
function useReadAhead(drawnHref: string) {
  const ahead = useRef<{ at: number; walls: Map<string, ListingCardData[]> } | null>(null);
  const reading = useRef<AbortController | null>(null);
  const read = useCallback(() => {
    if (reading.current || typeof fetch !== "function") return;
    if (ahead.current && Date.now() - ahead.current.at < AHEAD_FRESH_MS) return;
    const control = new AbortController();
    reading.current = control;
    fetch("/api/home/wall", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "ahead" }),
      credentials: "same-origin",
      signal: control.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((answer: { walls?: { href: string; cards: ListingCardData[] }[] } | null) => {
        if (control.signal.aborted || !Array.isArray(answer?.walls)) return;
        ahead.current = { at: Date.now(), walls: new Map(answer.walls.map((wall) => [wall.href, wall.cards])) };
      })
      // No preview then: every tap waits for the server, as it would have.
      .catch(() => {})
      .finally(() => {
        if (reading.current === control) reading.current = null;
      });
  }, []);
  const cancel = useCallback(() => {
    reading.current?.abort();
    reading.current = null;
  }, []);
  useEffect(() => whenIdle(read), [read, drawnHref]);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      cancel();
    };
  }, [read, cancel]);
  /** What was read, while it is under a minute old. */
  const fresh = useCallback(() => (ahead.current && Date.now() - ahead.current.at < AHEAD_FRESH_MS ? ahead.current.walls : null), []);
  return { fresh, cancel };
}

export function WallProvider({
  state,
  hasCars = false,
  children,
}: {
  state: WallState;
  /** The member has a car: the sentence says so (a preview's words too). */
  hasCars?: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Held until the server has drawn it: the navigation keeps the transition open.
  const [wanted, want] = useOptimistic(state);
  const band = useRef<HTMLDivElement>(null);
  const holds = useRef(new Set<() => void>());
  const onScreenRef = useRef<OnScreen | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const ahead = useReadAhead(wallHref(state));
  const [arrival, setArrival] = useState(0);
  const arrive = useCallback(() => setArrival((n) => n + 1), []);
  const go = useCallback(
    (next: WallState) => {
      const href = wallHref(next);
      // The choice already wanted (the chosen car or part type pressed
      // again): nothing to ask, so nothing moves, as the drawing returns.
      if (href === wallHref(wanted)) return;
      // The wall showing writes its place down first: going back to the top
      // below must not become where Back returns to.
      for (const hold of holds.current) hold();
      // At once, in the frame of the tap: the page goes back to the top
      // while the new wall is asked for.
      noteTap(href, backToTop(band.current?.closest("header") ?? null));
      // In the same frame, the parts Home already has for it: what is on
      // screen, then what was read ahead. Reading ahead stops for the tap.
      ahead.cancel();
      const whole = wholeWall(next);
      const read = ahead.fresh()?.get(wallHref(whole));
      const cards = narrowLocally(next, [...(onScreenRef.current ? [onScreenRef.current] : []), ...(read ? [{ state: whole, cards: read }] : [])]);
      const showing = wallHref(wanted) !== wallHref(state);
      setPreview((current) =>
        cards
          ? { key: href, state: next, cards, said: previewSentence(next, hasCars), waiting: false }
          : // None of its own: a preview already showing stays, dimmed; else the wall dims as before.
            current && showing && wallHref(current.state) === wallHref(wanted)
            ? { ...current, state: next, said: null, waiting: true }
            : null,
      );
      const mode = historyMode(wanted, next);
      startTransition(() => {
        want(next);
        if (mode === "push") router.push(href, { scroll: false });
        else router.replace(href, { scroll: false });
      });
    },
    [router, wanted, want, state, ahead, hasCars],
  );
  return (
    <WallContext.Provider
      value={{ state: wanted, drawn: state, pending, go, band, holds, preview, onScreenRef, arrival, arrive }}
    >
      {children}
    </WallContext.Provider>
  );
}

/**
 * The sentence: grey, with the words that carry it in black (H-17). It is
 * the server's, for what it drew: a tap changes it once, when the server has
 * answered, from the old words to the new in place: the old fade out
 * (--t-say-leave) as the new fade up from 8px (--t-say), each with its own
 * life, so the old leaving never cuts the new arriving short. A plain swap
 * with reduce motion. Until then the chosen button and the dimmed wall say
 * the tap was taken, and several quick taps end in one change, to the last.
 */
export function WallSentence({ said }: { said: SaidPiece[] }) {
  const { state, drawn, go, preview, arrival } = useWall();
  // The words that were showing, kept for the moment they fade out over the
  // new ones (derived from the change, during render, so both draw at once).
  const words = said.map((part) => part.text).join("");
  const reduce = useReducedMotion();
  const [shown, setShown] = useState<{ words: string; said: SaidPiece[]; arriving: boolean; rollFrom: number | null }>({
    words,
    said,
    arriving: false,
    rollFrom: null,
  });
  const [leaving, setLeaving] = useState<{ words: string; said: SaidPiece[] } | null>(null);
  // Only the answer to the last tap changes the words: an earlier tap's
  // answer that arrives while a later one is still out is passed over, so
  // quick taps end in one change, to the last.
  // A preview's words change it at the tap, when they are all known (no
  // figure): the same words the server then draws, so it changes once.
  const answered = wallHref(state) === wallHref(drawn);
  const target = answered ? said : preview && wallHref(preview.state) === wallHref(state) ? preview.said : null;
  const targetWords = target?.map((part) => part.text).join("") ?? null;
  if (target && targetWords !== null && shown.words !== targetWords) {
    const was = figureOf(shown.said);
    const now = figureOf(target);
    if (reduce) {
      setLeaving(null);
      setShown({ words: targetWords, said: target, arriving: false, rollFrom: null });
    } else if (was !== undefined && now !== undefined) {
      // A count to a count (the drawing): the figure rolls from the old to
      // the new, and the words around it change with no fade.
      setLeaving(null);
      setShown({ words: targetWords, said: target, arriving: false, rollFrom: was });
    } else {
      // A count that first appears rolls up from 0 as its words fade up.
      setLeaving({ words: shown.words, said: shown.said });
      setShown({ words: targetWords, said: target, arriving: true, rollFrom: now !== undefined ? 0 : null });
    }
  }
  // Arriving on the page (Neil, 18 Dec: as the drawing), the count rolls up
  // from 0 with the head. Never after a Back or a tap; a cut with reduce motion.
  const [arrived, setArrived] = useState(arrival);
  if (arrived !== arrival) {
    setArrived(arrival);
    if (!reduce && figureOf(shown.said) !== undefined) setShown({ ...shown, rollFrom: 0 });
  }
  // Less movement asked for mid-change: the change is a cut.
  if (reduce && (leaving || shown.arriving || shown.rollFrom !== null)) {
    setLeaving(null);
    setShown({ ...shown, arriving: false, rollFrom: null });
  }
  const ref = useRef<HTMLHeadingElement>(null);
  useSlideBelow(ref);
  // The sentence is one size and wraps as it needs to; the head keeps the
  // height of its usual lines, so the band below rarely moves (Tuner's
  // Home). Clear follows the last word, in the same flow, beside the heading
  // and not in it, so the page's title is only its words. It always keeps
  // its room, shown or not, so its coming and going never re-wraps the words.
  const narrowed = wallHref(state) !== wallHref(ALL_PARTS);
  return (
    <Statement as="div" size="lead" className="wallhead__said">
      <h1
        ref={ref}
        key={shown.words}
        className={cx("wallhead__h1", shown.arriving && "is-arriving")}
        onAnimationEnd={(event) => {
          if (event.target !== event.currentTarget || event.animationName !== "wallhead-arrive") return;
          const arrived = shown.words;
          setShown((current) => (current.words === arrived ? { ...current, arriving: false } : current));
        }}
      >
        <Pieces said={shown.said} rollFrom={shown.rollFrom} />
      </h1>{" "}
      <ClearButton narrowed={narrowed} onClear={() => go(ALL_PARTS)} />
      {leaving && (
        // The old words, over the new as they fade out. Never read out: the
        // heading is the one sentence a screen reader hears.
        <div
          key={leaving.words}
          className="wallhead__h1 wallhead__leaving"
          aria-hidden="true"
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && event.animationName === "wallhead-leave") setLeaving(null);
          }}
        >
          <Pieces said={leaving.said} />{" "}
          {/* Clear's room, as it was beside these words, so they fade where
              they stood. Only its room: the one Clear is the page's. */}
          <span className={buttonClass("default", "wallhead__clear is-off", "s")}>Clear</span>
        </div>
      )}
    </Statement>
  );
}

/** The sentence's pieces: the words that carry it in black, and a line
 *  ended where a piece says so (the opening sentence's two lines). The
 *  count is a word that rolls, from `rollFrom` when it is given. */
function Pieces({ said, rollFrom = null }: { said: SaidPiece[]; rollFrom?: number | null }) {
  return (
    <>
      {said.map((part, index) => {
        // Keyed by where it rolls from, so a roll asked for afresh starts afresh.
        const words =
          part.figure === undefined ? part.text : <RollingFigure key={rollFrom ?? "still"} value={part.figure} text={part.text} from={rollFrom} />;
        return (
          <Fragment key={index}>
            {part.strong ? <strong>{words}</strong> : <span>{words}</span>}
            {part.breakAfter && <br />}
          </Fragment>
        );
      })}
    </>
  );
}

/** The count in a sentence, if it has one. */
function figureOf(said: SaidPiece[]): number | undefined {
  return said.find((part) => part.figure !== undefined)?.figure;
}

/** Clear: back to all parts. It keeps its room with nothing chosen: there,
 *  hidden, out of the tab order and inert. */
function ClearButton({ narrowed, onClear }: { narrowed: boolean; onClear: () => void }) {
  return (
    <Button
      size="s"
      className={cx("wallhead__clear", !narrowed && "is-off")}
      onClick={onClear}
      aria-hidden={narrowed ? undefined : true}
      tabIndex={narrowed ? undefined : -1}
      inert={!narrowed}
    >
      Clear
    </Button>
  );
}

/**
 * When the sentence's height changes after all (a name long enough to need
 * more lines than the head keeps), what is below it
 * slides from where it was to its new place, at the wall's own glide, rather
 * than jumping. Never with reduce motion.
 */
function useSlideBelow(heading: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const said = heading.current?.parentElement;
    if (!said || typeof ResizeObserver === "undefined") return;
    let height = said.getBoundingClientRect().height;
    const observer = new ResizeObserver(() => {
      const now = said.getBoundingClientRect().height;
      const moved = now - height;
      height = now;
      if (Math.abs(moved) < 1 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
      const easing = getComputedStyle(document.documentElement).getPropertyValue("--ease-settle").trim() || "ease-out";
      // Everything after the sentence: the rest of the head, then the bar
      // and the wall after it.
      const below: Element[] = [];
      for (let next = said.nextElementSibling; next; next = next.nextElementSibling) below.push(next);
      for (let next = said.closest("header")?.nextElementSibling ?? null; next; next = next.nextElementSibling) below.push(next);
      for (const el of below) {
        // A wall that is narrowing places its own tiles from where they were seen.
        if (el.querySelector("[data-narrowing]")) continue;
        (el as HTMLElement).animate?.([{ translate: `0 ${-moved}px` }, { translate: "0 0" }], { duration: wallGlideMs(), easing });
      }
    });
    observer.observe(said);
    return () => observer.disconnect();
  }, [heading]);
}

/** H-15's first step: whose parts. */
export function WallBand({ cars }: { cars: VehicleSummary[] }) {
  const { state, go, band } = useWall();
  return (
    <div ref={band}>
      <CarBand
        cars={cars}
        chosen={state.whose as CarBandChoice}
        onChoose={(whose) => go({ ...state, whose: whose as Whose })}
      />
    </div>
  );
}

/** What a whose choice is called. */
function whoseName(whose: Whose, cars: VehicleSummary[]): string {
  if (whose === "following") return "Following";
  const car = cars.find((c) => `car:${c.slug}` === whose);
  return car ? carTitle(car) : "All parts";
}

/** A whose choice's picture: the car's own photo, or a mark. */
function whosePicture(whose: Whose, cars: VehicleSummary[]): ReactNode {
  if (whose === "all") return <Icon name="grid" className="h-5 w-5" />;
  if (whose === "following") return <Icon name="people" className="h-5 w-5" />;
  const car = cars.find((c) => `car:${c.slug}` === whose);
  return <Media src={car?.cover_image_url ?? undefined} alt="" sizes="48px" fallback="car" focal={car?.cover_focal} className="h-full w-full" />;
}

/**
 * Whose, made small: once the band has scrolled away it stands at the start
 * of the category bar, so the first step is still one tap away (ruling 5).
 * While the band is in view it is not drawn, so it is never a hidden stop
 * for the keyboard. Choosing from it is choosing in the band, through the
 * same address, and puts the member at the top of the new wall.
 */
function WhoseButton({ cars }: { cars: VehicleSummary[] }) {
  const { state, go, band } = useWall();
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = band.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // The top bar covers the first 64px: the band is gone once it is under it.
    const watch = new IntersectionObserver(
      ([entry]) =>
        setAway(!entry.isIntersecting && entry.boundingClientRect.top < 64),
      { rootMargin: "-64px 0px 0px 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [band]);
  if (!away) return null;
  const choices: Whose[] = [
    "all",
    ...cars.map((car) => `car:${car.slug}` as Whose),
    "following",
  ];
  return (
    <Menu
      label={`Showing ${whoseName(state.whose, cars)}. Change whose parts`}
      picture={whosePicture(state.whose, cars)}
      chevron
      openerClassName="wallwhose"
      form="choice"
      chosen={state.whose}
      items={choices.map((whose) => ({
        key: whose,
        label: whoseName(whose, cars),
        picture: whosePicture(whose, cars),
        onSelect: () => go({ ...state, whose }),
      }))}
    />
  );
}

/**
 * H-15's second and third steps: what kind, then which exactly. One bar that
 * holds at the top as the wall scrolls: whose (once the band has gone), the
 * six kinds in one row, and a chosen kind's own row under it. A chosen kind
 * is black with a ×; pressing it again clears it. Each row scrolls sideways
 * when it has to, never wraps.
 */
export function WallBar({ cars }: { cars: VehicleSummary[] }) {
  const { state, go } = useWall();
  const category = state.cat ? getCategory(state.cat) : null;
  // The kind that opened the row below, for its pills to be dealt from.
  const rows = useRef<HTMLDivElement>(null);
  const dealFrom = () => {
    const kind = rows.current?.querySelector<HTMLElement>(':scope > .filters:first-child > .fbtn[aria-pressed="true"]');
    if (!kind) return null;
    const box = kind.getBoundingClientRect();
    return box.left + box.width / 2;
  };
  return (
    <>
      <div className="wallbar__top" />
      <div className="wallbar">
        <WhoseButton cars={cars} />
        <div ref={rows} className="wallbar__rows">
          <FilterGroup ariaLabel="What kind of part" scroll>
            {CATEGORIES.map((c) => {
              const chosen = state.cat === c.slug;
              return (
                <FilterButton
                  key={c.slug}
                  pressed={chosen}
                  onClick={() => go({ ...state, cat: chosen ? null : c.slug, sub: null })}
                >
                  <CategoryShape category={c.slug} className="wallbar__shape" />
                  <span className="wallbar__short">{KIND_SHORT[c.slug] ?? c.label}</span>
                  <span className="wallbar__full">{c.label}</span>
                  {chosen && <Icon name="close" className="wallbar__x" />}
                </FilterButton>
              );
            })}
          </FilterGroup>
          {category && (
            // Unfold (DESIGN.md): the row opens when a kind is first chosen,
            // and its pills are dealt out again for each kind.
            <div className="wallbar__fold">
              <div className="wallbar__clip">
                <FilterGroup key={category.slug} ariaLabel={`Which ${category.label} part`} sub scroll deal dealFrom={dealFrom}>
                  <span className="wallbar__step" aria-hidden="true">
                    <Icon name="turn" className="h-5 w-5" />
                  </span>
                  <FilterButton pressed={!state.sub} onClick={() => go({ ...state, sub: null })}>
                    All {KIND_SHORT[category.slug] ?? category.label}
                  </FilterButton>
                  {category.subcategories.map((s) => (
                    <FilterButton key={s.slug} pressed={state.sub === s.slug} onClick={() => go({ ...state, sub: s.slug })}>
                      {/* One word on a phone, as the kinds are ("Turbos"). */}
                      <span className="wallbar__short">{s.short ?? s.label}</span>
                      <span className="wallbar__full">{s.label}</span>
                    </FilterButton>
                  ))}
                </FilterGroup>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

/**
 * Whether a tap on the wall takes the member away from it: a plain click
 * (or Enter) on a link to another page of this site, opened here. Save,
 * Like, a click with a key held (a new tab) and a link opened elsewhere stay.
 */
export function leavesTheWall(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement)) return false;
  if (link.hasAttribute("download") || (link.target && link.target !== "_self")) return false;
  return link.origin === window.location.origin;
}

/** A page can come back with nothing new on it (every part already shown).
 *  The wall then reads on, this many times, before it waits to be asked. */
const EMPTY_PAGE_TRIES = 3;
/** The member's own hand on the page: a scroll after one of these is theirs. */
const HANDS = ["pointerdown", "wheel", "touchstart", "keydown"] as const;
/** How long after a Back the wall holds its place against the browser's own restore. */
const HOLD_MS = 1500;
/** How long a choice holds the wall's place for Back while its new wall comes. */
const CHOICE_HOLD_MS = 10_000;

/**
 * The tile the member is looking at: the one a third of the way down the
 * window, and how far from the top of the window it is. None where no tile
 * is there (a gap, the header) or the browser can't say.
 */
function tileInView(wall: HTMLElement | null): Kept["anchor"] {
  if (!wall || typeof document.elementFromPoint !== "function") return null;
  const y = window.innerHeight / 3;
  for (const x of [0.5, 0.25, 0.75]) {
    const hit = document.elementFromPoint(window.innerWidth * x, y);
    const tile = hit instanceof Element ? hit.closest<HTMLElement>("[data-key]") : null;
    if (tile?.dataset.key && wall.contains(tile)) return { id: tile.dataset.key, top: tile.getBoundingClientRect().top };
  }
  return null;
}

type KeptRead = {
  asked: Set<string>;
  saved: Set<string>;
  liked: Set<string>;
  now: Map<string, WallPartNow>;
  /** Parts whose state couldn't be read. */
  missed: string[];
};

/** Save, Like and state for every kept part, a read of MARKS_MOST at a time. */
async function readKept(ids: string[]): Promise<KeptRead> {
  const read: KeptRead = { asked: new Set(), saved: new Set(), liked: new Set(), now: new Map(), missed: [] };
  for (let at = 0; at < ids.length; at += MARKS_MOST) {
    const batch = ids.slice(at, at + MARKS_MOST);
    let marks: WallMarks;
    try {
      marks = await wallMarks(batch);
    } catch {
      marks = { ok: false };
    }
    if (!marks.ok) {
      read.missed.push(...batch);
      continue;
    }
    if (!marks.parts) read.missed.push(...batch);
    for (const id of batch) read.asked.add(id);
    for (const id of marks.saved) read.saved.add(id);
    for (const id of marks.liked) read.liked.add(id);
    for (const part of marks.parts ?? []) read.now.set(part.id, part);
  }
  return read;
}

/** Where the page goes so the tile kept in view is where it was. */
function placeOf(wall: HTMLElement | null, kept: Pick<Kept, "anchor" | "scrollY">): number {
  const tile = kept.anchor
    ? Array.from(wall?.querySelectorAll<HTMLElement>("[data-key]") ?? []).find((el) => el.dataset.key === kept.anchor?.id)
    : null;
  if (!tile || !kept.anchor) return kept.scrollY;
  return Math.max(0, Math.round(tile.getBoundingClientRect().top + window.scrollY - kept.anchor.top));
}

/**
 * The parts: the server's first page, then a page more each time the end
 * comes into view (or "Show more" is pressed, the same read). Never a part
 * twice. At the end it says that is everything and offers to widen (H-20);
 * where a tier could not be read it says so instead, with Try again.
 *
 * Back to the wall puts the member where they were (see `wall-memory`): the
 * parts loaded, the position and the scroll. The server's fresh first page
 * wins over what was kept, and Save and Like are read again for the rest.
 */
/** The wall's cards, as ColumnWall draws them. */
function wallItems(cards: ListingCardData[], carNamed: boolean, unchecked?: Set<string>) {
  // Keyed by the part, so a card drawn again keeps its place in its column.
  return cards.map((part, index) => ({
    key: part.id,
    content: (
      // Keyed by the marks too: Save and Like read again after Back draw afresh.
      <PartCard
        key={`${part.viewer_saved ? 1 : 0}${part.viewer_liked ? 1 : 0}`}
        part={part}
        form="home"
        share
        isLoggedIn
        path="/home"
        eager={index === 0}
        unchecked={unchecked?.has(part.id)}
        carNamed={carNamed}
      />
    ),
  }));
}

/**
 * The wall, or at a tap the parts Home already has for the new one, until
 * the server answers (docs/plans/2026-12-home-narrows-in-place.md): they
 * move in the frame of the tap, as the drawing does, and the server's wall
 * then glides from them. With none, the wall the server drew stays, dimmed,
 * as before.
 */
export function WallAnswer({ children }: { children: ReactNode }) {
  const { state, drawn, preview } = useWall();
  const href = wallHref(state);
  if (preview && wallHref(preview.state) === href && href !== wallHref(drawn)) {
    return <WallPreview key={preview.key} preview={preview} />;
  }
  return children;
}

/**
 * A preview: no count, no ending and no reading on, which only the server's
 * whole answer may give. Busy until it answers; dimmed only when a later
 * tap had nothing of its own to show.
 */
function WallPreview({ preview }: { preview: Preview }) {
  const { onScreenRef } = useWall();
  const href = wallHref(preview.state);
  const [glide] = useState(() => wasTapped(href));
  const [fresh] = useState(() => tapWasFar(href));
  useEffect(() => tapShown(href), [href]);
  // A later tap narrows these in turn, but only while they are this wall's.
  useEffect(() => {
    if (preview.waiting) return;
    const mine = { state: preview.state, cards: preview.cards };
    onScreenRef.current = mine;
    return () => {
      if (onScreenRef.current === mine) onScreenRef.current = null;
    };
  }, [preview, onScreenRef]);
  return (
    <div className="wall" aria-busy="true" data-pending={preview.waiting || undefined} data-preview="">
      <ColumnWall
        label="Parts for sale"
        keep="home-wall"
        glide={glide}
        fresh={fresh}
        items={wallItems(preview.cards, preview.state.whose.startsWith("car:"))}
      />
    </div>
  );
}

export function WallParts({
  viewer,
  initialCards,
  initialCursor,
  initialIncomplete,
  end,
  carNamed = false,
}: {
  /** The signed-in member: the wall's memory is theirs alone. */
  viewer: string;
  initialCards: ListingCardData[];
  initialCursor: string | null;
  initialIncomplete: boolean;
  end: { said: SaidPiece[]; wider: Wider[] };
  /** Narrowed to one car, which the sentence names: a card's fit says only "Fits". */
  carNamed?: boolean;
}) {
  const router = useRouter();
  const { drawn, pending, go, holds, onScreenRef, arrive } = useWall();
  // Drawn after a tap: the parts move from the last wall's (ColumnWall).
  // Cut to the top from far down, the wall arrives there afresh.
  const [glide] = useState(() => wasTapped(wallHref(drawn)));
  const [fresh] = useState(() => tapWasFar(wallHref(drawn)));
  useEffect(() => tapAnswered(wallHref(drawn)), [drawn]);
  // Back or Forward to this wall: what was loaded, as it was kept. Read as
  // the wall is first drawn: after a Back the history entry is already the
  // wall's own. The server's fresh first page leads, parts listed since
  // included, then what was kept, never a part twice (round 9, finding 16);
  // the member's place is held by the tile they were looking at. Reading on
  // goes from the fresh first page's place, not the old wall's, skipping
  // what is already shown (round 9, 12): parts listed since, and pages the
  // old wall had run out of, are still reached.
  const [start] = useState(() => {
    const kept = recallWall(wallMemoryKey(viewer, wallHref(drawn)));
    if (!kept) return null;
    const fresh = new Set(initialCards.map((card) => card.id));
    const rest = kept.cards.filter((card) => !fresh.has(card.id));
    return {
      ...kept,
      cards: [...initialCards, ...rest],
      cursor: initialCursor,
      // Every page after the first is read again, and says again if a tier
      // couldn't be read.
      incomplete: initialIncomplete,
      stale: rest.map((card) => card.id),
    };
  });
  // Arriving on the page, not a Back and not a tap: the head comes in, then
  // the wall rises, once (the drawing; round 9, 25).
  const [entering] = useState(() => !start && !glide);
  useEffect(() => {
    if (entering) arriveHome();
  }, [entering]);
  // Before the first paint, so the count never shows still and then rolls.
  useLayoutEffect(() => {
    if (entering) arrive();
  }, [entering, arrive]);
  const [cards, setCards] = useState(start?.cards ?? initialCards);
  const [cursor, setCursor] = useState(start ? start.cursor : initialCursor);
  const [incomplete, setIncomplete] = useState(
    start ? start.incomplete : initialIncomplete,
  );
  const [failed, setFailed] = useState(false);
  const [loading, startLoading] = useTransition();
  const shown = useRef(
    new Set((start?.cards ?? initialCards).map((card) => card.id)),
  );
  const inFlight = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const memory = useRef<string | null>(null);
  const scrollY = useRef(start?.scrollY ?? 0);
  const anchor = useRef<Kept["anchor"]>(start?.anchor ?? null);
  const wallEl = useRef<HTMLDivElement>(null);
  // After a tap, the end's words fade up once what leaves has gone (the
  // drawing); the wall's height brings the panel to its new place.
  useLayoutEffect(() => {
    if (!glide || lessMovement()) return;
    wallEl.current?.querySelector<HTMLElement>(".wallend__say")?.animate?.([{ opacity: 0 }, { opacity: 1 }], {
      duration: durations.say * 1000,
      delay: durations.sayLeave * 1000,
      easing: getComputedStyle(document.documentElement).getPropertyValue("--ease-fade").trim() || "ease-out",
      fill: "backwards",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the wall appears
  }, []);
  // Kept parts whose Save, Like and state couldn't be read again: the wall
  // says so, with Try again, rather than showing them as if they were.
  const [unchecked, setUnchecked] = useState<string[]>([]);
  // Each of them shows no price, Like, Save or cart until it is checked
  // (round 9, 13).
  const uncheckedIds = useMemo(() => new Set(unchecked), [unchecked]);
  // What a tap can narrow at once: the parts on screen, known to be this
  // wall's. Not one that couldn't be checked.
  useEffect(() => {
    const mine = { state: drawn, cards: cards.filter((card) => !uncheckedIds.has(card.id)) };
    onScreenRef.current = mine;
    return () => {
      if (onScreenRef.current === mine) onScreenRef.current = null;
    };
  }, [drawn, cards, uncheckedIds, onScreenRef]);
  const retrying = useRef(false);

  // The key this wall is kept under, read once the page has drawn and the
  // history entry is this one; and, after a Back, the member's place.
  useLayoutEffect(() => {
    memory.current = wallMemoryKey(viewer, wallHref(drawn));
    // At once, not a glide: the page's `scroll-behavior: smooth` would
    // otherwise slide Home down from the top on every Back, and the slide
    // was cut short (left at 1630, landed at 1592). As in Messages.
    if (!start) return;
    let place = placeOf(wallEl.current, start);
    window.scrollTo({ top: place, behavior: "instant" });
    // The browser restores the history entry's own scroll too, and can do
    // it after ours: the part's page was too short to take it, so it waits
    // until the wall is tall enough. That entry holds where the page was
    // when the part's page came, which is not the tap's place if the page
    // was still gliding (left at 1606, landed at 1852). Until the member's
    // hand moves, or a moment has passed, the wall's place is put back.
    let held = true;
    const putBack = () => {
      if (!held) return;
      // Read again each time: the part kept is placed by the tiles above it,
      // whose photos may still be coming in, so where it stands on the page
      // can change during the hold.
      place = placeOf(wallEl.current, start);
      if (Math.abs(window.scrollY - place) > 1) {
        window.scrollTo({ top: place, behavior: "instant" });
      }
    };
    // The place can be deeper than the page is yet (left at its very end,
    // with the next parts still coming): the scroll stops short, and no
    // scroll follows when the page grows; and a photo above it can move it
    // with no scroll at all. So for the hold, the place is read again every
    // frame: one measure a frame, for 1.5s.
    let frame = 0;
    const everyFrame = () => {
      putBack();
      if (held) frame = requestAnimationFrame(everyFrame);
    };
    if (typeof requestAnimationFrame === "function") frame = requestAnimationFrame(everyFrame);
    const letGo = () => {
      held = false;
      if (frame) cancelAnimationFrame(frame);
    };
    const timer = setTimeout(letGo, HOLD_MS);
    window.addEventListener("scroll", putBack, { passive: true });
    for (const hand of HANDS) window.addEventListener(hand, letGo, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      letGo();
      window.removeEventListener("scroll", putBack);
      for (const hand of HANDS) window.removeEventListener(hand, letGo, { capture: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the wall appears
  }, []);

  // The parts kept from before are as they were: read their Save and Like
  // again, and whether each is still for sale, every one of them, a read at
  // a time. One sold, paused or taken down since says so on its card, in
  // place: a tile never goes from under the member's eyes. A read that
  // fails leaves its parts unchecked, and the wall says so.
  const applyKept = useCallback((read: KeptRead) => {
    setCards((current) =>
      current.map((card) => {
        if (!read.asked.has(card.id)) return card;
        const part = read.now.get(card.id);
        return {
          ...card,
          viewer_saved: read.saved.has(card.id),
          viewer_liked: read.liked.has(card.id),
          ...(part ? { status_flag: part.status_flag, price_cents: part.price_cents ?? card.price_cents } : {}),
        };
      }),
    );
    setUnchecked(read.missed);
  }, []);
  useEffect(() => {
    if (start?.stale.length) void readKept(start.stale).then(applyKept);
  }, [start, applyKept]);

  // Write the place down where the wall is kept.
  function keepPlace() {
    const kept = recallWall(memory.current);
    if (kept) keepWall(memory.current, { ...kept, scrollY: scrollY.current, anchor: anchor.current });
  }
  // A tap on the wall writes the place down at once, before the tap can
  // take the member away: a part opened straight after a scroll is left
  // from where the page was, not from where the scroll before it ended.
  // Enter on a link is a click too. A tap that leaves keeps that place: the
  // page can still move while the part's page loads, and Back returns to
  // where the member tapped, not to where the page drifted after.
  const leaving = useRef(false);
  function keepPlaceAtTap(event: ReactMouseEvent) {
    scrollY.current = window.scrollY;
    // The part tapped is the one to find again: Back puts it where it was,
    // even if parts above it have come or gone since (round 9).
    const tapped = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-key]") : null;
    anchor.current =
      tapped?.dataset.key && wallEl.current?.contains(tapped)
        ? { id: tapped.dataset.key, top: tapped.getBoundingClientRect().top }
        : tileInView(wallEl.current);
    keepPlace();
    leaving.current = leavesTheWall(event);
  }

  // Keep what is loaded, and the scroll, for a later Back.
  useEffect(() => {
    keepWall(memory.current, {
      cards,
      cursor,
      incomplete,
      scrollY: scrollY.current,
      anchor: anchor.current,
    });
  }, [cards, cursor, incomplete]);
  // The scroll is written down once a frame. Taken off as the wall leaves,
  // before the next page scrolls to its top; a scroll whose frame has not
  // run yet is still written down then, at the place the scroll saw.
  //
  // A choice (in the band, the bar, the whose menu or the end) holds the
  // place where the member was, before the page goes back to the top: that
  // scroll, and any until this wall has gone, is not theirs to return to.
  // A second quick choice keeps the first place. A choice whose wall never
  // came lets go after a while.
  useLayoutEffect(() => {
    let frame = 0;
    let chosen = false;
    let letGoTimer: ReturnType<typeof setTimeout> | undefined;
    const hold = () => {
      if (!chosen) {
        cancelAnimationFrame(frame);
        frame = 0;
        scrollY.current = window.scrollY;
        anchor.current = tileInView(wallEl.current);
        keepPlace();
      }
      chosen = true;
      clearTimeout(letGoTimer);
      letGoTimer = setTimeout(() => (chosen = false), CHOICE_HOLD_MS);
    };
    const held = holds.current;
    held.add(hold);
    const onScroll = () => {
      if (leaving.current || chosen) return;
      scrollY.current = window.scrollY;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        anchor.current = tileInView(wallEl.current);
        keepPlace();
      });
    };
    // The member's own hand again (a navigation that never came, or was
    // cancelled): their next scroll is written down as usual.
    const stays = () => {
      leaving.current = false;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    for (const hand of HANDS) window.addEventListener(hand, stays, { capture: true, passive: true });
    return () => {
      held.delete(hold);
      clearTimeout(letGoTimer);
      if (frame) {
        cancelAnimationFrame(frame);
        keepPlace();
      }
      window.removeEventListener("scroll", onScroll);
      for (const hand of HANDS) window.removeEventListener(hand, stays, { capture: true });
    };
  }, [holds]);

  // Try again after a tier failed: the server's new first screen replaces this one.
  useEffect(() => {
    if (!retrying.current) return;
    retrying.current = false;
    shown.current = new Set(initialCards.map((card) => card.id));
    setCards(initialCards);
    setCursor(initialCursor);
    setIncomplete(initialIncomplete);
  }, [initialCards, initialCursor, initialIncomplete]);

  const more = useCallback(() => {
    if (inFlight.current || !cursor) return;
    inFlight.current = true;
    setFailed(false);
    startLoading(async () => {
      try {
        let from: string | null = cursor;
        for (let tries = 0; from && tries < EMPTY_PAGE_TRIES; tries += 1) {
          const page = await loadMoreWall(
            {
              whose: drawn.whose,
              cat: drawn.cat ?? undefined,
              sub: drawn.sub ?? undefined,
            },
            from,
          );
          if (!page.ok) {
            setFailed(true);
            return;
          }
          const fresh = unseen(page.cards, shown.current);
          for (const card of fresh) shown.current.add(card.id);
          from = page.cursor;
          setCursor(from);
          if (page.incomplete) setIncomplete(true);
          if (fresh.length) {
            setCards((current) => [...current, ...fresh]);
            return;
          }
        }
      } catch {
        setFailed(true);
      } finally {
        inFlight.current = false;
      }
    });
  }, [cursor, drawn]);

  const again = () => {
    retrying.current = true;
    startLoading(() => router.refresh());
  };

  // Read on as the end of the wall comes near.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || failed || typeof IntersectionObserver === "undefined")
      return;
    const watch = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && more(),
      { rootMargin: "800px 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [cursor, failed, more]);

  const wider =
    end.wider.length > 0 ? (
      <div className="flex flex-wrap gap-2">
        {/* The first way is the next thing to press: black (in the panel,
            the panel's ink). The rest are outlined. */}
        {end.wider.map((way, index) => {
          const variant = index === 0 ? "live" : "ghost";
          const to = way.state;
          return to ? (
            <Button key={way.label} variant={variant} onClick={() => go(to)}>
              {way.label}
            </Button>
          ) : (
            <ButtonLink key={way.label} href={way.href ?? "/marketplace"} variant={variant}>
              {way.label}
            </ButtonLink>
          );
        })}
      </div>
    ) : null;

  return (
    <div
      ref={wallEl}
      className="wall"
      onClickCapture={keepPlaceAtTap}
      aria-busy={pending || loading}
      data-pending={pending || undefined}
    >
      {cards.length > 0 && (
        <ColumnWall
          label="Parts for sale"
          keep="home-wall"
          glide={glide}
          fresh={fresh}
          restore={Boolean(start)}
          enter={entering}
          items={wallItems(cards, carNamed, uncheckedIds)}
        />
      )}
      {unchecked.length > 0 && (
        <Alert role="alert" title="Parts from your last visit couldn't be checked, so some may have sold since.">
          <Button variant="ghost" onClick={() => void readKept(unchecked).then(applyKept)}>
            Try again
          </Button>
        </Alert>
      )}
      {failed && (
        <Alert role="alert" title="These parts didn't load.">
          <Button variant="ghost" onClick={more}>
            Try again
          </Button>
        </Alert>
      )}
      {cursor && !failed && (
        <div ref={sentinel} className="wall__more">
          <Button
            variant="ghost"
            onClick={more}
            loading={loading}
            pendingLabel="Loading…"
          >
            Show more
          </Button>
        </div>
      )}
      {!cursor && incomplete && (
        <Alert
          role="alert"
          title="Some parts didn't load, so there may be more than this."
        >
          <Button
            variant="ghost"
            onClick={again}
            loading={loading}
            pendingLabel="Loading…"
          >
            Try again
          </Button>
        </Alert>
      )}
      {!cursor && !incomplete && cards.length > 0 && (
        <Panel className="wallend">
          <div className="wallend__say">
            <Statement as="h2">
              {end.said.map((piece, index) =>
                piece.strong ? (
                  <strong key={index}>{piece.text}</strong>
                ) : (
                  <span key={index}>{piece.text}</span>
                ),
              )}
            </Statement>
            {wider}
          </div>
          {/* Close (DESIGN.md): the catalogue's six shapes, the chosen kind in ink. */}
          <CategoryShapeRow chosen={drawn.cat} reveal />
        </Panel>
      )}
      {/* Nothing to show: the sentence above already says so; only the ways to widen. */}
      {!cursor && !incomplete && cards.length === 0 && wider && (
        <Panel>{wider}</Panel>
      )}
    </div>
  );
}
