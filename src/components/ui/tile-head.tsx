import type { ReactNode } from "react";

import { cx } from "@/lib/format";

import { RowTitle } from "./object-row";
import { SectionLabel } from "./section-label";

/**
 * The `.tile__head` rule line — ink microlabel on the left, optional trailing
 * slot (a chip, a `jumplink`) on the right. This exact pair was hand-typed at
 * 60+ call sites; the tile itself stays plain `.tile` markup because a
 * wrapper div adds no contract.
 */
export function TileHead({
  label,
  end,
  optional,
  names = "section",
  look = "heading",
  as,
  className,
}: {
  /** A section head a screen reader moves between: the label is drawn as
   *  this heading, looking the same. Give the level under the page's own
   *  headings (`h2` under the page's h1). Left off, it is a plain label. */
  as?: "h2" | "h3";
  label: ReactNode;
  /** What the label names: the section (default, a heading label), or the
   *  one thing the box is about (a part's name, in a row title's type). */
  names?: "section" | "item";
  /** A section's label drawn as a heading (default), or as the short grey
   *  label above what it names (DESIGN.md), for a head that only says what
   *  the row under it is ("Main car"). */
  look?: "heading" | "label";
  /** Trailing slot — a count chip, a "View all →" jumplink. */
  end?: ReactNode;
  /** Adds the quiet "optional" after the label, as a field's label has it. */
  optional?: boolean;
  className?: string;
}) {
  const named = optional ? <>{label}<span className="field__opt">{" optional"}</span></> : label;
  return (
    <div className={cx("tile__head", className)}>
      {names === "item" ? (
        <RowTitle as="span">{named}</RowTitle>
      ) : (
        <SectionLabel as={as} variant={look === "label" ? "label" : "heading"}>{named}</SectionLabel>
      )}
      {end}
    </div>
  );
}
