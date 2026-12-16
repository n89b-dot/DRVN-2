import { SectionLabel } from "./section-label";
import { Block } from "./block";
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
          <span className="stack">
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
export function SkeletonCardGrid({ label = "Loading", cards = 6, head = false }: { label?: string; cards?: number; head?: boolean }) {
  const grid = (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        {label}…
      </p>
      <div className="partgrid is-loading" aria-hidden="true">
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
export function SkeletonPdp() {
  return (
    <div className="wrap">
      <p role="status" aria-live="polite" className="sr-only">
        Loading the part…
      </p>
      <div className="is-loading" aria-hidden="true">
        <span className="gbar gbar--sm mb-4 !w-[40%] max-w-[240px]" />
        <div className="grid grid-cols-1 gap-6 min-[901px]:grid-cols-[minmax(0,1fr)_clamp(320px,36vw,400px)] min-[901px]:gap-x-8 min-[1181px]:gap-x-12">
          <div>
            <span className="gbox block aspect-[4/3] !h-auto !w-full !rounded-[var(--radius-stage)]" />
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

/** Console placeholder — microlabel plus ledger-shaped ghost rows. */
export function SkeletonLedger({ rows = 6 }: { rows?: number }) {
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">
        Loading…
      </p>
      <header className="pagehead is-loading" aria-hidden="true">
        <SectionLabel>Loading…</SectionLabel>
        <span className="gbar mt-3 !h-8 !w-[35%]" />
      </header>
      <SkeletonRows rows={rows} />
    </>
  );
}

/** Page-level placeholder: a heading block plus rows. */
export function SkeletonPage({
  label = "Loading",
  rows = 5,
}: {
  label?: string;
  rows?: number;
}) {
  return (
    <div className="wrap">
      {/* One polite announcement rather than a stream of skeleton noise. */}
      <p role="status" aria-live="polite" className="sr-only">
        {label}…
      </p>
      <header className="pagehead is-loading" aria-hidden="true">
        <SectionLabel>{label}…</SectionLabel>
        <span className="gbar mt-3 !h-8 !w-[60%]" />
        <span className="gbar gbar--sm mt-3 !w-[40%]" />
      </header>
      <SkeletonRows rows={rows} />
    </div>
  );
}
