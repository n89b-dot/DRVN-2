import { cx } from "@/lib/format";

import { Block } from "./block";
import { SharedPhoto } from "./shared-photo";
/**
 * Loading skeletons using the `.ghostrow` / `.gbar` / `.gbox` language that
 * shipped in the Livesheet stylesheet and had no call site — every route
 * previously blocked on 3–8 sequential queries with no feedback at all.
 */
export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="is-loading" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="ghostrow">
          <span className="gbox" />
          <span className="stack" data-testid="ghost-lines">
            <span className="gbar" />
            <span className="gbar gbar--sm" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** Ghost of a part card (PartCard): the raised block, the 4:3 photo at the
 *  photo radius, then the title, price and seller lines. */
function SkeletonCard() {
  return (
    <span className="partcard" aria-hidden="true">
      <span className="gbox block aspect-[4/3] !h-auto !w-full !rounded-[var(--radius-photo)]" />
      <span className="mx-2 mt-3 grid gap-2">
        <span className="gbar !w-[70%]" />
        <span className="gbar !h-6 !w-[40%]" />
        <span className="gbar gbar--sm !w-[55%]" />
      </span>
    </span>
  );
}

/** The part cards' placeholder, in PartGrid's own arrangement (two across
 *  on a phone, as many as fit wider), so the page resolves without a jolt.
 *  `head` adds the page's title lines and wrapper, for a route's whole-page
 *  `loading.tsx`; inside a page (a Suspense around the results) it is the
 *  grid alone. */
export function SkeletonCardGrid({ label = "Loading", cards = 6, head = false, dense = false }: { label?: string; cards?: number; head?: boolean; /** As PartGrid `dense`: the Marketplace's results. */ dense?: boolean }) {
  const grid = (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {label}…
      </p>
      <div className={cx("partgrid is-loading", dense && "partgrid--dense")} aria-hidden="true">
        <span className="partgrid__list">
          {Array.from({ length: cards }, (_, i) => (
            <SkeletonCard key={i} />
          ))}
        </span>
      </div>
    </>
  );
  if (!head) return grid;
  return (
    <div className="wrap">
      <div className="is-loading pb-6 pt-4" aria-hidden="true">
        <span className="gbar !h-10 !w-[60%] max-w-[400px]" />
        <span className="gbar gbar--sm mt-3 !w-[40%]" />
      </div>
      {grid}
    </div>
  );
}

/** The part page's placeholder, in its own columns: the way back, then the
 *  photos; beside them from 901px (below them on a phone) the title, the
 *  car it came off and the price block with its three buttons. */
/**
 * `share`: the name the part's photo travels under (`partPhotoName`). The
 * frame where the photo will be carries it, so the card's photo grows into
 * the frame as the part's page starts loading, and the photo fills it when it
 * comes (SharedPhoto).
 */
export function SkeletonPdp({ share }: { share?: string } = {}) {
  const frame = <span className="gbox block aspect-[4/3] !h-auto !w-full !rounded-[var(--radius-stage)]" />;
  return (
    <div className="wrap">
      <p role="status" aria-live="polite" className="sr-only">
        Loading the part…
      </p>
      <div className="is-loading" aria-hidden="true">
        <span className="gbar gbar--sm mb-4 !w-[40%] max-w-[240px]" />
        <div className="grid grid-cols-1 gap-6 min-[901px]:grid-cols-[minmax(0,1fr)_clamp(320px,36vw,400px)] min-[901px]:gap-x-8 min-[1181px]:gap-x-12">
          <div>
            {share ? <SharedPhoto name={share}>{frame}</SharedPhoto> : frame}
            <div className="mt-2 flex gap-2">
              <span className="gbox !h-16 !w-16 !rounded-[var(--radius-field)]" />
              <span className="gbox !h-16 !w-16 !rounded-[var(--radius-field)]" />
              <span className="gbox !h-16 !w-16 !rounded-[var(--radius-field)]" />
            </div>
          </div>
          <div className="flex flex-col gap-4">
            <span className="gbar !h-8 !w-[85%]" />
            <span className="gbox block !h-[88px] !w-full !rounded-[var(--radius-block)]" />
            <Block>
              <span className="gbar gbar--sm !w-[30%]" />
              <span className="gbar mt-3 !h-10 !w-[55%]" />
              <span className="gbar gbar--sm mt-3 !w-[65%]" />
              <span className="gbar mt-5 !h-10 !w-full !rounded-[var(--radius-pill)]" />
              <span className="gbar mt-2 !h-10 !w-full !rounded-[var(--radius-pill)]" />
            </Block>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A bar: `w` its width, `h` a taller one, `pill` a button's shape. */
function Bar({ w, h, pill = false, quiet = false, className }: { w: string; h?: string; pill?: boolean; quiet?: boolean; className?: string }) {
  return <span className={`gbar block ${quiet ? "gbar--sm" : ""} ${h ?? ""} ${pill ? "!rounded-[var(--radius-pill)]" : ""} ${className ?? ""}`} style={{ width: w }} />;
}

/** The page's head while it loads: its small label, the statement in one or
 *  two lines, as tall as the page's own. */
function HeadGhost({ lines = 2 }: { lines?: 1 | 2 }) {
  return (
    <div className="mb-6 grid gap-3">
      <Bar w="min(180px, 40%)" quiet />
      <Bar w="min(560px, 85%)" h="!h-8" />
      {lines === 2 ? <Bar w="min(380px, 60%)" h="!h-8" /> : null}
    </div>
  );
}

/** One polite announcement naming what is coming, rather than skeleton noise. */
function Announce({ label }: { label: string }) {
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {label}…
    </p>
  );
}

/** The console's tables while they load: the head, then ghost rows. No wrap:
 *  the console frame gives it. */
export function SkeletonTable({ label = "Loading", rows = 6 }: { label?: string; rows?: number }) {
  return (
    <>
      <Announce label={label} />
      <div className="is-loading" aria-hidden="true">
        <HeadGhost lines={1} />
      </div>
      <SkeletonRows rows={rows} />
    </>
  );
}

/** What a loading page is shaped like (Tuner 7.3f): rows (a list), an
 *  order (the top block with its buttons, then two columns of blocks), cards
 *  (the garage's cars, three across), a profile (a round photo and name, the
 *  tabs, the cards) and a form (labelled fields in a block, then pills). */
export type SkeletonShape = "rows" | "order" | "cards" | "profile" | "form";

function OrderGhost() {
  return (
    <>
      <HeadGhost />
      <Block className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="flex items-start justify-between gap-6">
          <div className="grid flex-1 gap-3">
            <Bar w="72px" quiet />
            <Bar w="min(520px, 90%)" h="!h-10" />
            <Bar w="min(360px, 70%)" h="!h-10" />
          </div>
          <div className="hidden gap-2 min-[768px]:grid">
            <span className="gbox block !h-16 !w-[120px]" />
            <Bar w="160px" quiet />
          </div>
        </div>
        {/* The two buttons' places: each at most the block's width, and the
            second goes under the first when they don't fit side by side. */}
        <div className="flex flex-wrap gap-2">
          <Bar w="min(200px, 100%)" h="!h-10" pill />
          <Bar w="min(168px, 100%)" h="!h-10" pill quiet />
        </div>
        <Bar w="100%" h="!h-[2px]" quiet />
      </Block>
      <div className="grid gap-4 min-[901px]:grid-cols-[minmax(0,1fr)_minmax(0,384px)]">
        <div className="grid content-start gap-4">
          <Block className="grid gap-4">
            <Bar w="96px" quiet />
            <div className="flex items-center gap-4">
              <span className="gbox block !h-[72px] !w-24" />
              <div className="grid flex-1 gap-3">
                <Bar w="80%" />
                <Bar w="50%" quiet />
              </div>
            </div>
          </Block>
          <Block className="grid gap-3">
            <Bar w="120px" quiet />
            <Bar w="85%" />
            <Bar w="70%" quiet />
          </Block>
        </div>
        <div className="grid content-start gap-4">
          <Block className="grid gap-3">
            <Bar w="80px" quiet />
            <Bar w="160px" h="!h-10" />
            <Bar w="100%" />
            <Bar w="100%" />
            <Bar w="70%" quiet />
          </Block>
          <Block className="grid gap-3">
            <Bar w="64px" quiet />
            <Bar w="60%" quiet />
          </Block>
        </div>
      </div>
    </>
  );
}

/** Cards with a 4:3 photo and two lines under it, `across` wide from 768px. */
function CardsGhost({ count, across }: { count: number; across: 3 | 4 }) {
  return (
    <div className={`grid grid-cols-1 gap-5 min-[560px]:grid-cols-2 ${across === 3 ? "min-[1024px]:grid-cols-3" : "min-[1024px]:grid-cols-4"}`}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`grid gap-3 ${i >= 2 ? "max-[559px]:hidden" : ""}`}>
          <span className="gbox block aspect-[4/3] !h-auto !w-full !rounded-[var(--radius-photo)]" />
          <Bar w="80%" />
          <Bar w="50%" quiet />
        </div>
      ))}
    </div>
  );
}

function ProfileGhost() {
  return (
    <>
      <div className="mb-6 flex items-center gap-5">
        <span className="gbox block !h-20 !w-20 shrink-0 !rounded-full min-[768px]:!h-[88px] min-[768px]:!w-[88px]" />
        <div className="grid flex-1 gap-3">
          <Bar w="min(320px, 80%)" h="!h-8" />
          <Bar w="min(220px, 55%)" quiet />
        </div>
      </div>
      <div className="mb-6 flex gap-2">
        <Bar w="96px" h="!h-10" pill />
        <Bar w="120px" h="!h-10" pill quiet />
      </div>
      <CardsGhost count={4} across={4} />
    </>
  );
}

function FormGhost() {
  return (
    // One column that can't grow past its block (an unset grid column takes
    // the pills' row width), and the pills wrap on a narrow screen.
    <div className="grid max-w-[720px] grid-cols-[minmax(0,1fr)] gap-4">
      <div className="mb-2 grid gap-3">
        <Bar w="min(420px, 80%)" h="!h-8" />
        <Bar w="min(300px, 60%)" quiet />
      </div>
      <Block className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <Bar w="140px" quiet />
        {[0, 1, 2].map((i) => (
          <div key={i} className="grid gap-3">
            <Bar w="120px" quiet />
            <span className="gbox block !h-12 !w-full" />
          </div>
        ))}
      </Block>
      <Block className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <Bar w="110px" quiet />
        <div className="flex flex-wrap gap-2">
          <Bar w="88px" h="!h-10" pill />
          <Bar w="88px" h="!h-10" pill />
          <Bar w="88px" h="!h-10" pill />
        </div>
      </Block>
    </div>
  );
}

/** A page while it loads, in its own shape, so it resolves without a jolt.
 *  `label` names what is coming ("Loading your order"); it is read out, not
 *  shown. */
export function SkeletonPage({
  label = "Loading",
  shape = "rows",
  rows = 5,
}: {
  label?: string;
  shape?: SkeletonShape;
  rows?: number;
}) {
  return (
    <div className="wrap">
      <Announce label={label} />
      <div className="is-loading" aria-hidden="true">
        {shape === "order" ? (
          <OrderGhost />
        ) : shape === "cards" ? (
          <>
            <HeadGhost lines={1} />
            <CardsGhost count={3} across={3} />
          </>
        ) : shape === "profile" ? (
          <ProfileGhost />
        ) : shape === "form" ? (
          <FormGhost />
        ) : (
          <HeadGhost />
        )}
      </div>
      {shape === "rows" ? <SkeletonRows rows={rows} /> : null}
    </div>
  );
}
