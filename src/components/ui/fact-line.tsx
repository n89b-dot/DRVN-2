import { cx } from "@/lib/format";

/** One fact: a figure and the words after it ("2" "sold"). */
export type LineFact = {
  /** The figure, in black. A zero, null or undefined fact is left out. */
  n: number | string | null | undefined;
  /** The words after the figure, in grey, already in the right number
   *  ("1 sold", "2 following", "1 car" / "3 cars"). */
  label: string;
};

/**
 * Facts as a line of ordinary text: each figure in black with its words in
 * grey, side by side, wrapping as a sentence would. A car's mods, parts off
 * it and photos; a member's sales, followers and cars. A fact that is zero is
 * left out rather than shown as "0", and with none left the line is not drawn.
 * Never set large: a count of parts is never a statement or a readout.
 */
export function FactLine({
  facts,
  className,
}: {
  facts: LineFact[];
  /** Spacing from what sits above it. */
  className?: string;
}) {
  const shown = facts.filter((f) => f.n !== null && f.n !== undefined && f.n !== 0 && f.n !== "0" && f.n !== "");
  if (shown.length === 0) return null;
  return (
    <p className={cx("factline", className)}>
      {shown.map((f) => (
        <span key={f.label} className="factline__fact">
          <b>{typeof f.n === "number" ? f.n.toLocaleString("en-US") : f.n}</b> {f.label}
        </span>
      ))}
    </p>
  );
}
