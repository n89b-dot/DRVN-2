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
  className,
}: {
  label: ReactNode;
  /** What the label names: the section (default, a heading label), or the
   *  one thing the box is about (a part's name, in a row title's type). */
  names?: "section" | "item";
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
        <SectionLabel variant="heading">{named}</SectionLabel>
      )}
      {end}
    </div>
  );
}
