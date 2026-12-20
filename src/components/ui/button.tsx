import Link from "next/link";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cx } from "@/lib/format";

import { Icon } from "./icons";

/**
 * The canonical action component — the `.btn` recipe as a semantic contract.
 *
 * Tuner (DESIGN.md, "Shape" and "Colour"): anything you press is a pill,
 * 44px tall, in the control type, in sentence case as authored. One black
 * button to a view, the next thing to press; every other button is grey. A
 * press gives to 96% and springs back. Loading is a defined state rather than
 * a per-page improvisation.
 *
 * Variant semantics (DRVN decides when):
 * - `default` — a grey pill; the workhorse.
 * - `live`    — THE action in a view, black. One to a view, never two.
 * - `ghost`   — an outlined pill, beside a filled one or inside the panel.
 * - `destructive` — a grey pill whose words say what ends. Red is never a
 *   button (DESIGN.md: deep red is an error, in words), so it looks like
 *   `default`; the variant keeps the meaning for the code and the docs.
 * - `quiet`   — a pill with no fill until hovered (`.relbtn`), for row-level
 *   release and remove actions inside ledgers and lists.
 * - `quiet-destructive` — the same, for a row-level action that ends or
 *   removes something (delete a draft, withdraw).
 *
 * Sizes: `m` (default) is the 44px control. `l` is the 56px pill for a
 * page's one main action (Buy now, an offer's Accept), its words a step up.
 * `s` is a 32px pill in the small
 * type, for an action that sits beside larger words and must not outweigh
 * them (Clear beside Home's sentence). Its reach is still 40px tall: an
 * invisible edge round it takes the tap (DESIGN.md, touch minimum). Only the
 * pill variants have it: the quiet ones are a different recipe that is not
 * positioned (`!static`), so an invisible edge would spread over its
 * neighbours. The types refuse `quiet` with `s` or `l`, and the class
 * resolver leaves them off.
 */
export type ButtonVariant = "default" | "live" | "ghost" | "destructive" | "quiet" | "quiet-destructive";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: "btn",
  live: "btn btn--live",
  ghost: "btn btn--ghost",
  destructive: "btn btn--destructive",
  // `!static` because .relbtn positions itself for build-sheet rows; as a
  // standalone action it flows inline.
  quiet: "relbtn !static",
  "quiet-destructive": "relbtn relbtn--danger !static",
};

export type ButtonSize = "m" | "s" | "l";

/** The variants that have the small and large sizes: the pills (`.btn`). */
export type SmallButtonVariant = Exclude<ButtonVariant, "quiet" | "quiet-destructive">;

/** Pure class resolver — exported so the contract is unit-testable. A quiet
 *  variant never takes the small or large recipe, whatever it is asked for. */
export function buttonClass(variant: ButtonVariant = "default", className?: string, size: ButtonSize = "m") {
  const pill = variant !== "quiet" && variant !== "quiet-destructive";
  return cx(VARIANT_CLASS[variant], pill && size === "s" && "btn--s", pill && size === "l" && "btn--l", className);
}

/** A variant, and the size only where the variant has it. */
type ButtonAppearance =
  /** `m` (default), the 44px control. */
  | { variant?: ButtonVariant; size?: "m" }
  /** `s`, the 32px pill with a 40px reach; `l`, the 56px pill for a page's
   *  one main action: pills only. */
  | { variant?: SmallButtonVariant; size: "s" | "l" };

type ButtonOwnProps = ButtonAppearance & {
  /** Defined loading state: disables the control, sets aria-busy, and swaps
   *  the label to `pendingLabel` so async work is always narrated. */
  loading?: boolean;
  /** Tick (DESIGN.md, Movement): what it did has just been done ("Saved").
   *  A tick draws itself before the words, in place. Set it when the work
   *  finishes in front of the person, not on a page that opens done. */
  done?: boolean;
  /** Label shown while `loading` — "Saving…", "Sending…". Falls back to the
   *  children so a caller can't render a busy button with no explanation. */
  pendingLabel?: ReactNode;
  /** Layout-only escape hatch (widths, margins). Visual identity stays in the
   *  variant — never pass color/radius/typography utilities here. */
  className?: string;
};

export function Button({
  variant = "default",
  size = "m",
  loading = false,
  done = false,
  pendingLabel,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonOwnProps & ComponentPropsWithoutRef<"button">) {
  return (
    <button
      type={type}
      className={buttonClass(variant, className, size)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {done && !loading && <Icon name="check" className="tick" />}
      {loading ? pendingLabel ?? children : children}
    </button>
  );
}

/** The same action contract rendered as a navigation, for CTAs that are
 *  really links (checkout, browse, release). Keeps `<a>` semantics —
 *  middle-click and new-tab keep working. */
export function ButtonLink({
  variant = "default",
  size = "m",
  className,
  children,
  ...rest
}: ButtonAppearance & { className?: string } & ComponentPropsWithoutRef<typeof Link>) {
  return (
    <Link className={buttonClass(variant, className, size)} {...rest}>
      {children}
    </Link>
  );
}
