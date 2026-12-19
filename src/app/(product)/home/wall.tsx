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
  forgetNarrowing,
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
  previewFrom,
  previewSentence,
  unseen,
  wallHref,
  type PreviewSource,
  type SaidPiece,
  type WallCard,
  type WallState,
  type Whose,
  type Wider,
} from "@/lib/home/rules";
import { cx } from "@/lib/format";
import { useReducedMotion } from "@/lib/hooks/useReducedMotion";
import { CATEGORIES, getCategory } from "@/lib/marketplace/taxonomy";
import { durations, wallGlideMs } from "@/lib/motion";
import { lessMovement } from "@/lib/motion/less-movement";
import { createMovement, playLoose, type Movement } from "@/lib/motion/movement";
import { sessionMark } from "@/lib/supabase/session-mark";
import { carTitle } from "@/lib/vehicles/label";

import { keptCards, loadMoreWall, type KeptCards } from "./actions";
import { arriveHome } from "./arrival";
import { cameByHistory, forgetWall, keepEntryName, keepWall, MARKS_MOST, recallWall, wallMemoryKey, type Kept } from "./wall-memory";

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
  /** The wall on screen writes down where the member is, for Back
   *  (WallParts); a choice freezes it at the place it was made from. */
  record: (recorder: Recorder) => () => void;
  /** Why the wall for `href` is drawn: a tap (the member chose it; `far`
   *  when the page was cut to the top from far down) or not (a Back, a
   *  Forward, a refresh, a fresh visit), which draws still. Read as it is
   *  drawn: the note goes once the tap is answered. */
  tapFor: (href: string) => { far: boolean } | null;
  /** The movement a tap has earned for what is below the heading, or null:
   *  only for the words that tap drew, only as they are drawn, and never
   *  after a Back, a Forward, a refresh or a later choice. One at a time. */
  slide: () => Movement | null;
  /** Counts each arrival on the page (not a Back, not a tap): the sentence's
   *  count rolls up from 0 with it, as the drawing does. */
  arrival: number;
  arrive: () => void;
  /** At a tap, the cards on screen that belong to the wall wanted, shown
   *  until the server answers (design C). */
  preview: Preview | null;
  /** The wall on screen offers its cards for a preview, as they are now. */
  offer: (source: () => PreviewSource<WallCard> | null) => () => void;
  /** A preview was drawn for `href`: the answer glides from it, never
   *  arriving afresh a second time. */
  calm: (href: string) => void;
  /** The wall is not the member's now and is being drawn again: what was
   *  read ahead with it goes too. */
  dropAhead: () => void;
};

/**
 * A preview (docs/plans/2026-12-home-narrows-in-place.md, design C): cards
 * on screen, or read ahead, for the wall wanted, never a count or an ending. `displayed` is
 * the wall they belong to and `said` its words, with no figure. A later tap
 * with none of its own keeps them, dimmed (`waiting`), under their own
 * words: they never become the cards of a wall they were not read for.
 * `key` changes only with new cards, so cards kept are not drawn again.
 */
type Preview = { key: string; requested: WallState; displayed: WallState; cards: WallCard[]; said: SaidPiece[]; waiting: boolean };

/** The preview drawn now, if any: the one for the wall wanted, until the server answers it. */
function previewShown(preview: Preview | null, state: WallState, drawn: WallState): Preview | null {
  const href = wallHref(state);
  return preview && wallHref(preview.requested) === href && href !== wallHref(drawn) ? preview : null;
}

/**
 * Where the member is on the wall, written down for Back as they scroll.
 * A choice freezes it before the page goes back to the top: the place it
 * was made from is the one Back returns to, whatever happens on the page
 * until the choice is answered or comes to nothing. Nothing else lets go
 * of it: a slow answer is not a failed one.
 */
export type Recorder = { freeze: () => void; release: () => void };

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

/** A choice made and not yet answered: the wall it froze (the first one's,
 *  carried through later taps), and whether a Back or Forward has gone past
 *  it since, so what is drawn next is that and not its answer. */
type Choice = { id: number; to: WallState; froze: Recorder | null; passed: boolean };

/** Leave for what is below the heading to move: which choice earned it, the
 *  wall the server had drawn then, and when it ends at the latest. */
type Leave = { id: number; state: WallState; until: number };

/** Run `run` once the page is idle; returns the cancel. */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 1200);
  return () => window.clearTimeout(id);
}

/** The phone asks to save data, or the connection is 2G: nothing is read ahead. */
function sparing(): boolean {
  const connection = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(connection?.saveData || connection?.effectiveType?.endsWith("2g"));
}

const wholeOf = (state: WallState): WallState => ({ whose: state.whose, cat: null, sub: null });

/**
 * The first cards of each wall the band offers, read ahead so a tap on a car
 * has parts to show at once (POST /api/home/wall). Once the wall drawn is
 * usable, while the page is idle; again after each answer and when the tab
 * comes back, if what was read is over a minute old. A tap gives up a read
 * still out, and none starts until it is over (`pending`), so it never waits
 * behind one. The wall the member leaves is
 * kept beside them, for the way back. All of it is in this tab's memory, for
 * one member and the cars the page was drawn with (`garage`), and is let go
 * on a Back or Forward: a wall restored checks every card again, and an
 * older read must not say what it may no longer (second review, 18). It is
 * the member's who was signed in here when it was read, too: should this
 * browser's session change, in this tab or another, none of it is shown
 * again (`theirs`, asked at each tap and as the tab is shown), and an answer
 * still out is not taken. Off (`garage` null), nothing is asked for, kept,
 * waited for or listened to.
 */
function useReadAhead(garage: string | null, drawn: WallState, pending: boolean) {
  const walls = useRef(new Map<string, PreviewSource<WallCard>>());
  const readAt = useRef(Number.NEGATIVE_INFINITY);
  const reading = useRef<AbortController | null>(null);
  // The session what is kept was read in.
  const session = useRef<string | null>(null);
  const cancel = useCallback(() => {
    reading.current?.abort();
    reading.current = null;
  }, []);
  const forget = useCallback(() => {
    cancel();
    walls.current.clear();
    readAt.current = Number.NEGATIVE_INFINITY;
    session.current = null;
  }, [cancel]);
  /** What is kept is still this browser's member's; if not, it goes. */
  const theirs = useCallback(() => {
    if (session.current !== null && session.current === sessionMark()) return true;
    forget();
    return false;
  }, [forget]);
  const drawnWhose = drawn.cat ? undefined : drawn.whose;
  const read = useCallback(() => {
    if (!garage || pending || reading.current || document.visibilityState === "hidden" || sparing()) return;
    if (theirs() && Date.now() - readAt.current < AHEAD_FRESH_MS) return;
    const asking = sessionMark();
    if (!asking) return;
    const control = new AbortController();
    reading.current = control;
    void (async () => {
      try {
        const response = await fetch("/api/home/wall", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode: "ahead", drawn: drawnWhose }),
          credentials: "same-origin",
          signal: control.signal,
        });
        const answer = (response.ok ? await response.json() : null) as { garage?: string; walls?: { href: string; cards: WallCard[]; complete: boolean }[] } | null;
        if (control.signal.aborted || answer?.garage !== garage || !Array.isArray(answer.walls)) return;
        // `garage` names the member: the answer was theirs, and they are still here.
        if (asking !== sessionMark()) return;
        session.current = asking;
        readAt.current = Date.now();
        for (const wall of answer.walls) {
          const params = new URLSearchParams(String(wall.href).split("?")[1] ?? "");
          if (!Array.isArray(wall.cards)) continue;
          const state = { ...ALL_PARTS, whose: (params.get("whose") ?? "all") as Whose };
          walls.current.set(wallHref(state), { state, cards: arrived(wall.cards), complete: wall.complete === true });
        }
      } catch {
        // No preview then: every tap waits for the server, as it would have.
      } finally {
        if (reading.current === control) reading.current = null;
      }
    })();
  }, [garage, drawnWhose, pending, theirs]);
  // Other cars, or another member: nothing read for the last is kept.
  useEffect(() => forget, [forget, garage]);
  useEffect(() => (garage ? whenIdle(read) : undefined), [garage, read, drawn]);
  useEffect(() => {
    if (!garage) return;
    const shown = () => read();
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [garage, read]);
  /** At a tap, what the wall on screen knows now: its Save and Like, the
   *  parts it can't vouch for, and itself, if it is all of its whose. */
  const leaving = useCallback(
    (source: PreviewSource<WallCard> | null) => {
      cancel();
      if (!garage || !theirs() || !source) return;
      const now = new Map(source.cards.map((card) => [card.id, card]));
      const out = ({ id }: WallCard) => source.doubted?.has(id) || Boolean(now.get(id)?.status_flag || now.get(id)?.strayed);
      for (const [href, wall] of walls.current) {
        const cards = wall.cards
          .filter((card) => !out(card))
          .map((card) => {
            const seen = now.get(card.id);
            return seen ? { ...card, viewer_saved: seen.viewer_saved, viewer_liked: seen.viewer_liked } : card;
          });
        walls.current.set(href, { ...wall, cards });
      }
      if (source.complete && !source.state.cat) walls.current.set(wallHref(source.state), source);
    },
    [garage, cancel, theirs],
  );
  const wall = useCallback((state: WallState) => (garage && theirs() ? (walls.current.get(wallHref(wholeOf(state))) ?? null) : null), [garage, theirs]);
  return useMemo(() => ({ leaving, wall, forget }), [leaving, wall, forget]);
}

/**
 * Home's choices (H-18), as one small machine. While no choice is out, the
 * wall writes down where the member is. A choice freezes that place, puts
 * the member at the top and asks for the new wall; a second choice before
 * the first is answered keeps the first place, and is a push or a replace
 * by the entry that is really there (the first choice's push may not have
 * happened yet). The choice ends when its wall is drawn, or when the
 * navigation ends without it. Either way, if the wall it froze is still the
 * one on the page (the choice was cleared before it was answered, or came to
 * nothing), that wall writes again. Never by time: a slow answer is not a
 * failed one.
 */
export function WallProvider({
  state,
  cars = [],
  ahead = null,
  children,
}: {
  state: WallState;
  /** The member's cars, for a preview's words. */
  cars?: readonly { slug: string; year: number | null; make: string | null; model: string | null }[];
  /** Reading ahead is on: what the member's cars are (`wallIdentity` of All
   *  parts), so an answer for any others is not used. */
  ahead?: { garage: string } | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Held until the server has drawn it: the navigation keeps the transition open.
  const [wanted, want] = useOptimistic(state);
  // Which choice the last finished navigation was for: set inside it, so it
  // lands when that navigation does, answered or not.
  const [settled, setSettled] = useState(0);
  const band = useRef<HTMLDivElement>(null);
  const recorder = useRef<Recorder | null>(null);
  const choice = useRef<Choice | null>(null);
  const sequence = useRef(0);
  // The wall last drawn by the server: what Back would leave from.
  const committed = useRef(state);
  const tap = useRef<{ href: string; far: boolean } | null>(null);
  const leave = useRef<Leave | null>(null);
  const sliding = useRef<Movement | null>(null);
  const slide = useCallback(() => {
    if (!leave.current || performance.now() >= leave.current.until) return null;
    sliding.current?.stop();
    return (sliding.current = createMovement());
  }, []);
  /** Nothing below the heading moves now, until another tap earns it. */
  const still = useCallback(() => {
    leave.current = null;
    sliding.current?.stop();
    sliding.current = null;
  }, []);
  const { leaving, wall: wallAhead, forget: dropAhead } = useReadAhead(ahead?.garage ?? null, state, pending);
  // A Back or a Forward draws still, whatever was tapped just before it, and
  // lets go of what was read ahead before it.
  useEffect(() => {
    const traversed = () => {
      still();
      dropAhead();
      tap.current = null;
      if (choice.current) choice.current.passed = true;
    };
    window.addEventListener("popstate", traversed);
    return () => {
      window.removeEventListener("popstate", traversed);
      still();
    };
  }, [still, dropAhead]);
  const [arrival, setArrival] = useState(0);
  const arrive = useCallback(() => setArrival((n) => n + 1), []);
  const [preview, setPreview] = useState<Preview | null>(null);
  const screen = useRef<(() => PreviewSource<WallCard> | null) | null>(null);
  const offer = useCallback((source: () => PreviewSource<WallCard> | null) => {
    screen.current = source;
    return () => {
      if (screen.current === source) screen.current = null;
    };
  }, []);
  const calm = useCallback((href: string) => {
    if (tap.current?.href === href) tap.current = { href, far: false };
  }, []);
  const go = useCallback(
    (next: WallState) => {
      const href = wallHref(next);
      const out = choice.current;
      // The choice already wanted (the chosen car or part type pressed
      // again): nothing to ask, so nothing moves, as the drawing returns.
      if (href === wallHref(out?.to ?? committed.current)) return;
      // The wall showing freezes its place first: going back to the top
      // below must not become where Back returns to. One already frozen by
      // a choice still out keeps the place that choice was made from.
      recorder.current?.freeze();
      still();
      // At once, in the frame of the tap: the page goes back to the top
      // while the new wall is asked for.
      const far = backToTop(band.current?.closest("header") ?? null);
      tap.current = { href, far: far || Boolean(out && tap.current?.far) };
      const id = (sequence.current += 1);
      choice.current = { id, to: next, froze: recorder.current ?? out?.froze ?? null, passed: false };
      // In the same frame, the cards on screen for it, under words that say
      // what they are (design C). A tap with none keeps a preview showing,
      // dimmed under its own words; else the wall dims as before. Back to the
      // wall still drawn, that wall shows, and the preview is over.
      // What is on screen comes first, then what was read ahead.
      const drawnNow = href === wallHref(committed.current);
      const source = screen.current?.() ?? null;
      leaving(source);
      const now = Date.now();
      const cards = previewFrom(next, source, { now }) ?? (drawnNow ? null : previewFrom(next, wallAhead(next), { now, fresh: AHEAD_FRESH_MS }));
      const said = cards ? previewSentence(next, cars) : null;
      if (cards && said) leave.current = { id, state: committed.current, until: performance.now() + wallGlideMs() + 100 };
      setPreview((current) =>
        cards && said
          ? { key: String(id), requested: next, displayed: next, cards, said, waiting: false }
          : current && out && !drawnNow && wallHref(current.requested) === wallHref(out.to)
            ? { ...current, requested: next, waiting: true }
            : null,
      );
      // Push or replace by the entry that is there now, not the choice still
      // out: its push has not happened, and a replace would take the wall
      // the member left out of Back.
      const mode = historyMode(committed.current, next);
      startTransition(() => {
        want(next);
        setSettled(id);
        if (mode === "push") router.push(href, { scroll: false });
        else router.replace(href, { scroll: false });
      });
    },
    [router, want, cars, still, leaving, wallAhead],
  );
  // Before paint, as each wall is drawn: what is drawn is now what Back
  // would leave from; the choice out ends, answered or not.
  useLayoutEffect(() => {
    committed.current = state;
    const out = choice.current;
    if (!out) {
      tap.current = null;
      // Drawn again by something else (a refresh): the leave was not for it.
      if (leave.current && leave.current.state !== state) still();
      return;
    }
    if (wallHref(state) === wallHref(out.to)) {
      // Answered: the frozen wall has gone with its place, and the new one
      // writes; or it is the very wall that was frozen (a filter cleared
      // before its wall came), which writes again.
      if (out.froze && out.froze === recorder.current) out.froze.release();
      choice.current = null;
      tap.current = null;
      if (out.passed) still();
      else leave.current = { id: out.id, state, until: performance.now() + wallGlideMs() + 100 };
      setPreview(null);
    } else if (!pending && settled === out.id) {
      // The navigation is over and its wall never came: the wall on screen
      // writes down where the member is again.
      choice.current = null;
      tap.current = null;
      recorder.current?.release();
      still();
      setPreview(null);
    }
  }, [state, pending, settled, still]);
  const record = useCallback((mine: Recorder) => {
    recorder.current = mine;
    return () => {
      if (recorder.current === mine) recorder.current = null;
    };
  }, []);
  // Every wall drawn, whatever it was (no parts, a car the catalogue does
  // not know, sellers to follow): the last wall's places are let go, so a
  // later wall never moves from tiles that went before (finding 20). After
  // the walls' own effects, so a wall drawn now has taken them first.
  useLayoutEffect(() => forgetNarrowing(HOME_WALL), [state]);
  const tapFor = useCallback((href: string) => (tap.current?.href === href ? { far: tap.current.far } : null), []);
  return (
    <WallContext.Provider
      value={{ state: wanted, drawn: state, pending, go, band, record, tapFor, slide, arrival, arrive, preview, offer, calm, dropAhead }}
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
  const { state, drawn, go, arrival, tapFor, preview } = useWall();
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
  // A preview's words change it at the tap (design C): they say what the
  // cards under them are, with no figure. A tap with no preview leaves the
  // words as they were, over the dimmed wall, until the server answers.
  const answered = wallHref(state) === wallHref(drawn);
  const showing = answered ? null : previewShown(preview, state, drawn);
  const target = answered ? said : (showing?.said ?? null);
  const targetWords = target?.map((part) => part.text).join("") ?? null;
  if (target && targetWords !== null && shown.words !== targetWords) {
    const was = figureOf(shown.said);
    const now = figureOf(target);
    // Only a tap and its answer move: Back, Forward and a refresh draw the
    // sentence still, whatever it said before (finding 12).
    if (reduce || !tapFor(wallHref(answered ? drawn : state))) {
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
  const { slide } = useWall();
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
      // Only as a tap's own words are drawn: a Back draws still.
      const movement = slide();
      if (!movement) return;
      for (const el of below) {
        // A wall that is narrowing places its own tiles from where they were seen.
        if (el.querySelector("[data-narrowing]")) continue;
        movement.play(el as HTMLElement, [{ translate: `0 ${-moved}px` }, { translate: "0 0" }], { duration: wallGlideMs(), easing });
      }
    });
    observer.observe(said);
    return () => observer.disconnect();
  }, [heading, slide]);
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

/** The name Home's wall keeps its places under, for the next wall to move from. */
const HOME_WALL = "home-wall";

/** A page can come back with nothing new on it (every part already shown).
 *  The wall then reads on, this many times, before it waits to be asked. */
const EMPTY_PAGE_TRIES = 3;
/** The member's own hand on the page: a scroll after one of these is theirs. */
const HANDS = ["pointerdown", "wheel", "touchstart", "keydown"] as const;
/** How long after a Back the wall holds its place against the browser's own restore. */
const HOLD_MS = 1500;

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
  /** The wall is no longer the one the member has: it is drawn again. */
  reset: boolean;
  /** Each part read afresh, for this wall. */
  now: Map<string, WallCard>;
  /** Parts no longer readable. */
  gone: Set<string>;
  /** Parts that couldn't be read. */
  missed: string[];
};

/** What a kept card said about fit, and what it came off: none of it is kept
 *  (night review, finding 7). It says it again once read afresh. */
export function withoutFit<T extends ListingCardData>(card: T): T {
  return { ...card, fit: null, shown_because: null, source_car_name: null, source_car_slug: null };
}

/** Every kept part as it is now, for this wall, a read of MARKS_MOST at a time. */
async function readKept(wall: WallState, identity: string, ids: string[]): Promise<KeptRead> {
  const read: KeptRead = { reset: false, now: new Map(), gone: new Set(), missed: [] };
  const params = { whose: wall.whose, cat: wall.cat ?? undefined, sub: wall.sub ?? undefined };
  for (let at = 0; at < ids.length; at += MARKS_MOST) {
    const batch = ids.slice(at, at + MARKS_MOST);
    let kept: KeptCards;
    try {
      kept = await keptCards(params, identity, batch);
    } catch {
      kept = { ok: false };
    }
    if (!kept.ok) {
      read.missed.push(...batch);
      continue;
    }
    if (kept.reset) return { ...read, reset: true };
    for (const card of kept.cards) read.now.set(card.id, card);
    for (const id of kept.gone) read.gone.add(id);
  }
  return read;
}

/**
 * When each read of the server's first reached this tab, on the browser's
 * own clock: a preview is timed from that, never by comparing the server's
 * clock with this one. Keyed by the read (`read_at`), so a page drawn again
 * from the router's cache on Back keeps the time it first came.
 */
const reached = new Map<number, number>();
const REACHED_MOST = 64;

/** The cards, each with when its read reached this browser (`seen_at`). */
function arrived<T extends WallCard>(cards: readonly T[]): T[] {
  const now = Date.now();
  return cards.map((card) => {
    if (card.seen_at !== undefined || typeof card.read_at !== "number") return card;
    let at = reached.get(card.read_at);
    if (at === undefined) {
      at = now;
      reached.set(card.read_at, at);
      if (reached.size > REACHED_MOST) reached.delete(reached.keys().next().value as number);
    }
    return { ...card, seen_at: at };
  });
}

/** Save and Like as the member has left them on screen since the wall was
 *  drawn: a preview draws each part as it is now, not as it was read. */
type Marks = Map<string, { saved?: boolean; liked?: boolean }>;

function withMarks(card: WallCard, marks: Marks): WallCard {
  const mark = marks.get(card.id);
  return mark ? { ...card, viewer_saved: mark.saved ?? card.viewer_saved, viewer_liked: mark.liked ?? card.viewer_liked } : card;
}

/** Writes down each Save and Like the member makes on the wall. */
function useMarks() {
  const marks = useRef<Marks>(new Map());
  const onMark = useCallback((id: string, mark: "saved" | "liked", value: boolean) => {
    marks.current.set(id, { ...marks.current.get(id), [mark]: value });
  }, []);
  return { marks, onMark };
}

/** The wall's cards, as ColumnWall draws them. */
function wallItems(
  cards: WallCard[],
  {
    carNamed,
    unchecked,
    held,
    onMark,
  }: {
    carNamed: boolean;
    unchecked?: ReadonlySet<string>;
    /** A part whose fit line is being read again: its room kept, nothing seen in it. */
    held?: (id: string) => boolean;
    onMark: (id: string, mark: "saved" | "liked", value: boolean) => void;
  },
) {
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
        holdLine={held?.(part.id)}
        carNamed={carNamed}
        onMark={onMark}
      />
    ),
  }));
}

/**
 * The wall, or at a tap the cards on screen for the new one, until the
 * server answers (design C). With none, the wall the server drew stays,
 * dimmed, as before.
 */
export function WallAnswer({ children }: { children: ReactNode }) {
  const { state, drawn, preview } = useWall();
  const showing = previewShown(preview, state, drawn);
  return showing ? <WallPreview key={showing.key} preview={showing} /> : children;
}

/**
 * A preview: no count, no ending and no reading on, which only the server's
 * whole answer may give. Busy until it answers; dimmed and not to be
 * pressed when a later tap had nothing of its own to show.
 */
function WallPreview({ preview }: { preview: Preview }) {
  const { tapFor, calm, offer } = useWall();
  const href = wallHref(preview.requested);
  const [tapped] = useState(() => tapFor(href));
  useEffect(() => calm(href), [calm, href]);
  const { marks, onMark } = useMarks();
  // A later tap narrows these in turn, only while they are this wall's.
  useEffect(() => {
    if (preview.waiting) return;
    return offer(() => ({ state: preview.displayed, cards: preview.cards.map((card) => withMarks(card, marks.current)), complete: true }));
  }, [preview, offer, marks]);
  return (
    <div className="wall" aria-busy="true" data-pending={preview.waiting || undefined} data-preview="" inert={preview.waiting}>
      <ColumnWall
        label="Parts for sale"
        keep={HOME_WALL}
        glide={tapped !== null}
        fresh={Boolean(tapped?.far)}
        items={wallItems(preview.cards, { carNamed: preview.displayed.whose.startsWith("car:"), onMark })}
      />
    </div>
  );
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
 * parts loaded, the position and the scroll. The first page leads what was
 * kept, and every part is read again, the first page's too: on a Back it can
 * be the page Next kept, as old as the rest (second review, 18).
 */
export function WallParts({
  viewer,
  identity,
  initialCards,
  initialCursor,
  initialIncomplete,
  end,
  carNamed = false,
}: {
  /** The signed-in member: the wall's memory is theirs alone. */
  viewer: string;
  /** What the wall is (the server's `wallIdentity`): pages read on, and
   *  cards kept for Back, are for this wall alone. */
  identity: string;
  initialCards: WallCard[];
  initialCursor: string | null;
  initialIncomplete: boolean;
  end: { said: SaidPiece[]; wider: Wider[] };
  /** Narrowed to one car, which the sentence names: a card's fit says only "Fits". */
  carNamed?: boolean;
}) {
  const router = useRouter();
  const { drawn, pending, go, record, tapFor, arrive, offer, dropAhead } = useWall();
  // Drawn after a tap: the parts move from the last wall's (ColumnWall).
  // Cut to the top from far down, the wall arrives there afresh.
  const [tapped] = useState(() => tapFor(wallHref(drawn)));
  const glide = tapped !== null;
  const fresh = Boolean(tapped?.far);
  // Back or Forward to the wall, read once as it is drawn.
  const [traversed] = useState(cameByHistory);
  // Back or Forward to this wall: what was loaded, as it was kept. Read as
  // the wall is first drawn: after a Back the history entry is already the
  // wall's own. The server's fresh first page leads, parts listed since
  // included, then what was kept, never a part twice (round 9, finding 16);
  // the member's place is held by the tile they were looking at. Reading on
  // goes from the fresh first page's place, not the old wall's, skipping
  // what is already shown (round 9, 12): parts listed since, and pages the
  // old wall had run out of, are still reached.
  const firstCards = useMemo(() => arrived(initialCards), [initialCards]);
  const [start] = useState(() => {
    const kept = recallWall(wallMemoryKey(viewer, identity, wallHref(drawn)));
    if (!kept) return null;
    const fresh = new Set(initialCards.map((card) => card.id));
    const rest = kept.cards.filter((card) => !fresh.has(card.id));
    return {
      ...kept,
      cards: [...firstCards, ...rest],
      cursor: initialCursor,
      // Every page after the first is read again, and says again if a tier
      // couldn't be read.
      incomplete: initialIncomplete,
    };
  });
  // The parts to read again before they say anything about fit (night
  // review, 7; second review, 18): all of them, whenever the wall is drawn
  // from something kept: by this tab (`start`) or, on a Back or Forward, by
  // Next's history cache. Their lines' room is kept meanwhile (`holding`), so
  // nothing moves. A fresh visit's parts were read just now.
  const [stale] = useState(() => (start ? start.cards : traversed ? firstCards : []).map((card) => card.id));
  // Arriving on the page, not a Back and not a tap: the head comes in, then
  // the wall rises, once (the drawing; round 9, 25).
  const [entering] = useState(() => !start && !glide && !traversed);
  useEffect(() => {
    if (entering) arriveHome();
  }, [entering]);
  // Before the first paint, so the count never shows still and then rolls.
  useLayoutEffect(() => {
    if (entering) arrive();
  }, [entering, arrive]);
  const [cards, setCards] = useState(start?.cards ?? firstCards);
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
    const say = wallEl.current?.querySelector<HTMLElement>(".wallend__say");
    if (say) playLoose(say, [{ opacity: 0 }, { opacity: 1 }], {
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
  // Kept parts whose line is being read again: nothing seen in it, its room
  // kept. A part still unchecked holds its line too.
  const [holding, setHolding] = useState<ReadonlySet<string>>(() => new Set(stale));
  // The wall is no longer the member's and is being drawn again: no card on
  // it says anything about fit until it is.
  const [redrawing, setRedrawing] = useState(false);
  // Each of them shows no price, Like, Save or cart until it is checked
  // (round 9, 13).
  const uncheckedIds = useMemo(() => new Set(unchecked), [unchecked]);
  const { marks, onMark } = useMarks();
  // What a tap can narrow at once: the cards on screen, this wall's, as the
  // member has left their Save and Like, and whether all of it was read.
  // Never a kept part not yet checked again after a Back (`holding`, finding
  // 5), and nothing from a wall being drawn again.
  useEffect(
    () =>
      offer(() => ({
        state: drawn,
        cards: cards.filter((card) => !uncheckedIds.has(card.id) && !holding.has(card.id)).map((card) => withMarks(card, marks.current)),
        complete: !incomplete && !redrawing,
        doubted: new Set([...uncheckedIds, ...holding]),
      })),
    [offer, drawn, cards, uncheckedIds, holding, incomplete, redrawing, marks],
  );
  // The server's next first page replaces what is on screen (Try again, or a
  // wall started over).
  const renewing = useRef(false);

  // The key this wall is kept under, read once the page has drawn and the
  // history entry is this one; and, after a Back, the member's place.
  useLayoutEffect(() => {
    memory.current = wallMemoryKey(viewer, identity, wallHref(drawn), true);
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
  //
  // Which check is the wall's own: a later one, a wall started over or a wall
  // that has gone leaves an earlier one's answer unheard.
  const turn = useRef(0);
  // Which wall is on screen: one started over, or tried again, leaves a page
  // the last one was still reading on for unheard.
  const era = useRef(0);
  // A car removed or matched afresh since: this wall is not the member's now.
  // It is drawn again, with nothing kept, and it keeps nothing more: what is
  // still on screen is never written down for a Back. The wall that comes is
  // drawn as another, or, if the car is as it was again by then, is this very
  // one: its first page is then taken here, as after Try again.
  const startOver = useCallback(() => {
    turn.current += 1;
    era.current += 1;
    renewing.current = true;
    forgetWall(memory.current);
    memory.current = null;
    dropAhead();
    setCursor(null);
    setRedrawing(true);
    router.refresh();
  }, [router, dropAhead]);
  const applyKept = useCallback(
    (read: KeptRead) => {
      if (read.reset) return startOver();
      setHolding((current) => new Set([...current].filter((id) => !read.now.has(id) && !read.gone.has(id))));
      setCards((current) =>
        current.map((card) => {
          const now = read.now.get(card.id);
          // Read again: its price, state, marks and fit are now's; where it
          // stands on the wall, and when it reached the page, are the read's
          // it came in (a preview narrows it in that place). One that stands
          // there no longer stays where it is, and is in no preview.
          if (now)
            return {
              ...now,
              tier: card.tier,
              seller_run: card.seller_run,
              listed_at: card.listed_at,
              read_at: card.read_at,
              seen_at: card.seen_at,
              strayed: now.tier !== card.tier,
            };
          // No longer readable: unavailable, in place, saying nothing about fit.
          if (read.gone.has(card.id)) return { ...withoutFit(card), status_flag: "unavailable" };
          return card;
        }),
      );
      setUnchecked(read.missed);
    },
    [startOver],
  );
  const check = useCallback(
    async (ids: string[]) => {
      const mine = (turn.current += 1);
      const read = await readKept(drawn, identity, ids);
      if (mine === turn.current) applyKept(read);
    },
    [drawn, identity, applyKept],
  );
  useEffect(() => {
    if (stale.length) void check(stale);
    return () => {
      turn.current += 1;
    };
    // Once, for the parts kept when the wall was drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);

  // Write the place down where the wall is kept. Never while a choice is
  // out (the place it was made from is the one Back returns to), nor once
  // a tap has taken the member away.
  const frozen = useRef(false);
  function keepPlace() {
    keepEntryName(memory.current, wallHref(drawn));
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
    // The dimmed wall while a choice is out: nothing on it moves the place
    // the choice was made from (finding 10).
    if (frozen.current || leaving.current) return;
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
  // A choice (in the band, the bar, the whose menu or the end) freezes the
  // place where the member was, before the page goes back to the top: that
  // scroll, and any until this wall has gone, is not theirs to return to. It
  // is let go only if the choice comes to nothing (WallProvider).
  useLayoutEffect(() => {
    let frame = 0;
    function freeze() {
      if (frozen.current) return;
      cancelAnimationFrame(frame);
      frame = 0;
      if (!leaving.current) {
        scrollY.current = window.scrollY;
        anchor.current = tileInView(wallEl.current);
        keepPlace();
      }
      frozen.current = true;
    }
    const unrecord = record({ freeze, release: () => (frozen.current = false) });
    const onScroll = () => {
      if (leaving.current || frozen.current) return;
      scrollY.current = window.scrollY;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (frozen.current) return;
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
      unrecord();
      if (frame) {
        cancelAnimationFrame(frame);
        if (!frozen.current) keepPlace();
      }
      window.removeEventListener("scroll", onScroll);
      for (const hand of HANDS) window.removeEventListener(hand, stays, { capture: true });
    };
    // keepPlace reads only refs: the listening lasts as long as the wall.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record]);

  // Try again after a tier failed, or a wall started over that is the same
  // one after all: the server's new first screen replaces this one, and the
  // wall claims, reads on and keeps its place again.
  useEffect(() => {
    if (!renewing.current) return;
    renewing.current = false;
    // Read just now, every one of them: nothing is left to check.
    turn.current += 1;
    era.current += 1;
    memory.current = wallMemoryKey(viewer, identity, wallHref(drawn), true);
    setRedrawing(false);
    setFailed(false);
    setUnchecked([]);
    setHolding(new Set());
    shown.current = new Set(firstCards.map((card) => card.id));
    setCards(firstCards);
    setCursor(initialCursor);
    setIncomplete(initialIncomplete);
  }, [firstCards, initialCursor, initialIncomplete, viewer, identity, drawn]);

  const more = useCallback(() => {
    // The dimmed wall reads no further: it is being replaced.
    if (inFlight.current || !cursor || pending) return;
    inFlight.current = true;
    setFailed(false);
    const mine = era.current;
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
            identity,
          );
          if (mine !== era.current) return;
          if (!page.ok) {
            setFailed(true);
            return;
          }
          // A car removed or matched afresh since: nothing more is read on
          // under this heading; the wall is drawn again (night review, 6).
          if (page.reset) {
            startOver();
            return;
          }
          const fresh = unseen(arrived(page.cards), shown.current);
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
        if (mine === era.current) setFailed(true);
      } finally {
        inFlight.current = false;
      }
    });
  }, [cursor, drawn, identity, pending, startOver]);

  const again = () => {
    renewing.current = true;
    startLoading(() => router.refresh());
  };

  // Read on as the end of the wall comes near.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || failed || pending || typeof IntersectionObserver === "undefined")
      return;
    const watch = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && more(),
      { rootMargin: "800px 0px" },
    );
    watch.observe(el);
    return () => watch.disconnect();
  }, [cursor, failed, pending, more]);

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
      // Dimmed while it is being replaced: nothing on it can be pressed.
      inert={pending}
    >
      {cards.length > 0 && (
        <ColumnWall
          label="Parts for sale"
          keep={HOME_WALL}
          glide={glide}
          fresh={fresh}
          restore={Boolean(start)}
          enter={entering}
          items={wallItems(cards, { carNamed, unchecked: uncheckedIds, held: (id) => redrawing || holding.has(id), onMark })}
        />
      )}
      {unchecked.length > 0 && (
        <Alert role="alert" title="Parts from your last visit couldn't be checked, so some may have sold since.">
          <Button variant="ghost" onClick={() => void check(unchecked)}>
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
      {/* Never over a wall being drawn again: that is not its end. */}
      {!cursor && !incomplete && !redrawing && cards.length > 0 && (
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
          <CategoryShapeRow chosen={drawn.cat} reveal={!start && !traversed} />
        </Panel>
      )}
      {/* Nothing to show: the sentence above already says so; only the ways to widen. */}
      {!cursor && !incomplete && cards.length === 0 && wider && (
        <Panel>{wider}</Panel>
      )}
    </div>
  );
}
