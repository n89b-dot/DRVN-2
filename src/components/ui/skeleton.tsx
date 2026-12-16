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

/** Ghost of a market card — image plate plus title/price bars. */
function SkeletonCard() {
  return (
    <Block aria-hidden="true">
      <span className="gbox mb-3 block !h-auto !w-full aspect-[3/2] !rounded-ctl" />
      <span className="gbar !w-[70%]" />
      <span className="gbar mt-2 !w-[40%]" />
      <span className="gbar gbar--sm mt-2 !w-[55%]" />
    </Block>
  );
}

/** Card-grid placeholder matching the `.mkt` 3→2→1 layout, so the page
 *  resolves without a layout jolt (the old list-row skeleton stood in for
 *  five differently-shaped routes). */
export function SkeletonCardGrid({ label = "Loading", cards = 6 }: { label?: string; cards?: number }) {
  return (
    <div className="wrap">
      <p role="status" aria-live="polite" className="sr-only">
        {label}…
      </p>
      <header className="pagehead is-loading" aria-hidden="true">
        <SectionLabel>{label}…</SectionLabel>
        <span className="gbar mt-3 !h-8 !w-[60%]" />
        <span className="gbar gbar--sm mt-3 !w-[40%]" />
      </header>
      <div className="mkt is-loading" aria-hidden="true">
        {Array.from({ length: cards }, (_, i) => (
          <SkeletonCard key={i} />
        ))}
      </div>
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
