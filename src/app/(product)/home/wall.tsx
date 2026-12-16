"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type RefObject,
} from "react";

import { CarBand, PartCard, PartGrid, type CarBandChoice } from "@/components/commerce";
import {
  Alert,
  Button,
  CategoryShape,
  FilterButton,
  FilterGroup,
  Icon,
  Media,
  Menu,
  Panel,
  Statement,
  type ListingCardData,
} from "@/components/ui";
import type { VehicleSummary } from "@/components/ui/vehicle-card";
import { historyMode, unseen, wallHref, type SaidPiece, type WallState, type Whose, type Wider } from "@/lib/home/rules";
import { CATEGORIES, getCategory } from "@/lib/marketplace/taxonomy";
import { carTitle } from "@/lib/vehicles/label";

import { loadMoreWall } from "./actions";

/**
 * Home's wall in the browser (PRD H-15 to H-20). What is chosen lives in the
 * address: a choice changes it (deeper or wider adds a history entry,
 * sideways replaces one, H-18) and the server draws the narrowed wall, so a
 * reload, a shared link and Back all work. While it loads, the wall dims
 * and says it is busy; the next tap wins. The wall then reads on as the
 * member scrolls.
 */

type Wall = {
  state: WallState;
  pending: boolean;
  /** Choose: `toWall` also puts the member at the top of the wall, under the top bar. */
  go: (next: WallState, options?: { toWall?: boolean }) => void;
  band: RefObject<HTMLDivElement | null>;
  wallTop: RefObject<HTMLDivElement | null>;
};

const WallContext = createContext<Wall | null>(null);

function useWall(): Wall {
  const wall = useContext(WallContext);
  if (!wall) throw new Error("A piece of Home's wall is outside its WallProvider");
  return wall;
}

export function WallProvider({ state, children }: { state: WallState; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const band = useRef<HTMLDivElement>(null);
  const wallTop = useRef<HTMLDivElement>(null);
  const go = useCallback(
    (next: WallState, options?: { toWall?: boolean }) => {
      const href = wallHref(next);
      const mode = historyMode(state, next);
      startTransition(() => (mode === "push" ? router.push(href, { scroll: false }) : router.replace(href, { scroll: false })));
      // Chosen from far down the wall: the new wall starts where the member is looking.
      if (options?.toWall) wallTop.current?.scrollIntoView({ block: "start" });
    },
    [router, state]
  );
  return <WallContext.Provider value={{ state, pending, go, band, wallTop }}>{children}</WallContext.Provider>;
}

/** The sentence: grey, with the words that carry it in black (H-17). */
export function WallSentence({ said }: { said: SaidPiece[] }) {
  return (
    <Statement as="h1" className="wallhead__said">
      {said.map((piece, index) => (piece.strong ? <strong key={index}>{piece.text}</strong> : <span key={index}>{piece.text}</span>))}
    </Statement>
  );
}

/** H-15's first step: whose parts. */
export function WallBand({ cars }: { cars: VehicleSummary[] }) {
  const { state, go, band } = useWall();
  return (
    <div ref={band}>
      <CarBand cars={cars} chosen={state.whose as CarBandChoice} onChoose={(whose) => go({ ...state, whose: whose as Whose })} />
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
  const photo = cars.find((c) => `car:${c.slug}` === whose)?.cover_image_url;
  return photo ? <Media src={photo} alt="" sizes="48px" /> : <Icon name="garage" className="h-5 w-5" />;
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
    const watch = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting && entry.boundingClientRect.top < 64), { rootMargin: "-64px 0px 0px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [band]);
  if (!away) return null;
  const choices: Whose[] = ["all", ...cars.map((car) => `car:${car.slug}` as Whose), "following"];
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
        onSelect: () => go({ ...state, whose }, { toWall: true }),
      }))}
    />
  );
}

/** H-15's second and third steps: what kind, then which exactly. It stays at the top as the wall scrolls. */
export function WallBar({ cars }: { cars: VehicleSummary[] }) {
  const { state, go, wallTop } = useWall();
  const category = state.cat ? getCategory(state.cat) : null;
  return (
    <div className="wallbar">
      <div ref={wallTop} className="wallbar__top" />
      <FilterGroup ariaLabel="What kind of part" sticky scroll lead={<WhoseButton cars={cars} />}>
        <FilterButton pressed={!state.cat} onClick={() => go({ ...state, cat: null, sub: null })}>
          All kinds
        </FilterButton>
        {CATEGORIES.map((c) => (
          <FilterButton key={c.slug} pressed={state.cat === c.slug} onClick={() => go({ ...state, cat: c.slug, sub: null })}>
            <CategoryShape category={c.slug} className="wallbar__shape" />
            {c.label}
          </FilterButton>
        ))}
      </FilterGroup>
      {category && (
        <FilterGroup ariaLabel={`Which ${category.label} part`} sub scroll>
          <FilterButton pressed={!state.sub} onClick={() => go({ ...state, sub: null })}>
            All of {category.label}
          </FilterButton>
          {category.subcategories.map((s) => (
            <FilterButton key={s.slug} pressed={state.sub === s.slug} onClick={() => go({ ...state, sub: s.slug })}>
              {s.label}
            </FilterButton>
          ))}
        </FilterGroup>
      )}
    </div>
  );
}

/** A page can come back with nothing new on it (every part already shown).
 *  The wall then reads on, this many times, before it waits to be asked. */
const EMPTY_PAGE_TRIES = 3;

/**
 * The parts: the server's first page, then a page more each time the end
 * comes into view (or "Show more" is pressed, the same read). Never a part
 * twice. At the end it says that is everything and offers to widen (H-20),
 * unless a tier could not be read.
 */
export function WallParts({
  initialCards,
  initialCursor,
  initialIncomplete,
  end,
}: {
  initialCards: ListingCardData[];
  initialCursor: string | null;
  initialIncomplete: boolean;
  end: { said: SaidPiece[]; wider: Wider[] };
}) {
  const { state, pending, go } = useWall();
  const [cards, setCards] = useState(initialCards);
  const [cursor, setCursor] = useState(initialCursor);
  const [incomplete, setIncomplete] = useState(initialIncomplete);
  const [failed, setFailed] = useState(false);
  const [loading, startLoading] = useTransition();
  const shown = useRef(new Set(initialCards.map((card) => card.id)));
  const inFlight = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);

  const more = useCallback(() => {
    if (inFlight.current || !cursor) return;
    inFlight.current = true;
    setFailed(false);
    startLoading(async () => {
      try {
        let from: string | null = cursor;
        for (let tries = 0; from && tries < EMPTY_PAGE_TRIES; tries += 1) {
          const page = await loadMoreWall({ whose: state.whose, cat: state.cat ?? undefined, sub: state.sub ?? undefined }, from);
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
  }, [cursor, state]);

  // Read on as the end of the wall comes near.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || failed || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && more(), { rootMargin: "800px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [cursor, failed, more]);

  return (
    <div className="wall" aria-busy={pending || loading} data-pending={pending || undefined}>
      {cards.length > 0 && (
        <PartGrid label="Parts for sale">
          {cards.map((part, index) => (
            <PartCard key={part.id} part={part} form="home" isLoggedIn path="/home" eager={index === 0} />
          ))}
        </PartGrid>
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
          <Button variant="ghost" onClick={more} loading={loading} pendingLabel="Loading…">
            Show more
          </Button>
        </div>
      )}
      {!cursor && !incomplete && (
        <Panel>
          <Statement as="h2">
            {end.said.map((piece, index) => (piece.strong ? <strong key={index}>{piece.text}</strong> : <span key={index}>{piece.text}</span>))}
          </Statement>
          {end.wider.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {end.wider.map((way) => (
                <Button key={way.label} variant="ghost" onClick={() => go(way.state)}>
                  {way.label}
                </Button>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
