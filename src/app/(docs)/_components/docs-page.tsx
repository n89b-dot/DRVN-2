import Link from "next/link";

/**
 * Shared furniture for docs pages. Every page head carries a link to its
 * markdown twin so the agent-readable version is always one click away.
 */
export function DocsPagehead({
  index,
  liveWord,
  titleRest,
  mdSlug,
  sub,
}: {
  index: string;
  /** The first word or words of the h1. */
  liveWord: string;
  /** The rest of the h1 after them. */
  titleRest?: string;
  mdSlug?: string;
  sub: string;
}) {
  return (
    <div className="pagehead">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <span className="microlabel">Sheet {index} — DRVN docs</span>
        {mdSlug ? (
          <Link className="jumplink" href={`/docs/md/${mdSlug}`}>
            View as markdown ↗
          </Link>
        ) : null}
      </div>
      <h1>
        {liveWord}
        {titleRest ? <> {titleRest}</> : null}
      </h1>
      <p className="sub">{sub}</p>
    </div>
  );
}

/**
 * A drawn-in horizontal dimension line. `.dimline-h` scales from 0 until an
 * ancestor carries `.is-in` (normally added by the reveal observer); docs
 * pages render settled, so the wrapper supplies it.
 */
export function Rule({ className = "" }: { className?: string }) {
  return (
    <div className={`is-in ${className}`} aria-hidden="true">
      <div className="dimline-h" />
    </div>
  );
}

/** Anchor row for long pages — the jumprow idiom, not tabs. */
export function DocsJumprow({ items }: { items: { href: string; label: string }[] }) {
  return (
    <nav className="jumprow" aria-label="On this sheet">
      <span className="microlabel">On this sheet</span>
      {items.map((item) => (
        <a key={item.href} className="jumplink" href={item.href}>
          {item.label}
        </a>
      ))}
    </nav>
  );
}
