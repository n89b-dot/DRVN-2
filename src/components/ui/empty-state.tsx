import type { ReactNode } from "react";

import { Rv } from "@/components/livesheet";
import { cx } from "@/lib/format";

import { SectionLabel } from "./section-label";

/**
 * The `.undrawn` empty-plate recipe — dashed mark badge, drawn-but-empty
 * voice — previously hand-rolled at ~24 sites. Every empty state in the
 * product speaks through this one component so the grammar can't fork.
 *
 * `mark` is the single glyph in the dashed badge ("—", "?", "⏱", an icon);
 * `null` leaves the badge out. `action` renders after the body — a
 * `ButtonLink`, a `TextLink`, or a short form. `reveal` brings it in with the
 * page's entrance movement.
 */
export function EmptyState({
  mark = "—",
  title,
  children,
  action,
  reveal = false,
  hero = false,
  className,
}: {
  mark?: ReactNode | null;
  title: ReactNode;
  /** The page's whole content is this empty state: drawn taller, to hold the page. */
  hero?: boolean;
  /** Body copy — rendered inside the `<p>`. */
  children?: ReactNode;
  action?: ReactNode;
  reveal?: boolean;
  className?: string;
}) {
  const body = (
    <>
      {mark !== null && (
        <span className="undrawn__mark" aria-hidden="true">
          {mark}
        </span>
      )}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </>
  );
  const cls = cx("undrawn", hero && "undrawn--hero", className);
  if (reveal) return <Rv className={cls}>{body}</Rv>;
  return <div className={cls}>{body}</div>;
}

/**
 * The panel that holds one action that cannot be undone (delete a car):
 * set apart on the dashed plate, its warning label first, then what it
 * removes, then the action. Keep the action itself a destructive button
 * behind a confirm step.
 */
export function DangerPanel({
  label,
  children,
  action,
  className,
}: {
  /** "Delete this car — irreversible". */
  label: ReactNode;
  /** What the action removes, in a sentence or two. */
  children: ReactNode;
  action: ReactNode;
  className?: string;
}) {
  return (
    <section className={cx("undrawn !place-items-start text-left", className)}>
      <SectionLabel variant="attention">{label}</SectionLabel>
      <p className="!m-0 max-w-[62ch]">{children}</p>
      {action}
    </section>
  );
}
